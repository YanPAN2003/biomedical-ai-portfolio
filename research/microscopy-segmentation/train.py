"""Train, pick settings on validation only, and run paired held-out comparisons."""
import argparse
import csv
import json
import platform
from pathlib import Path
from time import perf_counter

import cv2
import numpy as np
import torch

from model import TinyUNet, loss_function, probabilities, tensor_image
from synthetic import CONDITIONS, GROUPS, batch, dice


def otsu(image, trend, sigma, morphology):
    smoothed=cv2.GaussianBlur(image,(0,0),sigma)
    if trend:
        local=cv2.GaussianBlur(smoothed,(0,0),7).astype(np.float32)
        residual=smoothed.astype(np.float32)-local
        smoothed=np.clip(residual+128,0,255).astype(np.uint8)
    _,mask=cv2.threshold(smoothed,0,255,cv2.THRESH_BINARY|cv2.THRESH_OTSU)
    if morphology:
        kernel=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(3,3))
        mask=cv2.morphologyEx(mask,cv2.MORPH_OPEN,kernel)
        mask=cv2.morphologyEx(mask,cv2.MORPH_CLOSE,kernel)
    return mask>0


def fit_baseline(images,masks):
    def predictions(setting):
        return np.stack([otsu(img,**setting) for img in images])
    candidates=[{"trend":t,"sigma":s,"morphology":m}
                for t in (False,True) for s in (.8,1.5) for m in (False,True)]
    return max(candidates,key=lambda c:dice(predictions(c),masks).mean())


def best_threshold(prob,truth):
    options=(.35,.40,.45,.50,.55,.60,.65)
    values=[float(dice(prob>=t,truth).mean()) for t in options]
    i=int(np.argmax(values))
    return options[i],values[i]


def write_csv(path,rows):
    with path.open("w",encoding="utf-8",newline="") as stream:
        writer=csv.DictWriter(stream,fieldnames=list(rows[0]),lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def paired_interval(diff, seed):
    rng=np.random.default_rng(seed)
    indices=rng.integers(0,len(diff),size=(1500,len(diff)))
    return np.quantile(diff[indices].mean(1),(.025,.975)).tolist()


def measure(clock, images):
    for image in images[:12]:
        clock(image[None])
    times=[]
    for i in range(160):
        image=images[i%len(images)]
        began=perf_counter()
        clock(image[None])
        times.append((perf_counter()-began)*1000)
    return {"p50_ms":round(float(np.median(times)),4),"p95_ms":round(float(np.quantile(times,.95)),4)}


def main(out, epochs, seed, threads):
    torch.set_num_threads(threads)
    cv2.setNumThreads(1)
    torch.manual_seed(seed)
    rng=torch.Generator().manual_seed(seed+1)
    names=list(GROUPS)
    if any(set(GROUPS[a]) & set(GROUPS[b]) for i,a in enumerate(names) for b in names[i+1:]):
        raise RuntimeError("Group leakage.")
    out.mkdir(parents=True,exist_ok=True)
    train_x,train_y=batch(GROUPS["train"],"augment")
    val_x,val_y=batch(GROUPS["validation"],"clean")
    val_x2,val_y2=batch(GROUPS["validation"],"augment")
    val_x=np.concatenate((val_x,val_x2))
    val_y=np.concatenate((val_y,val_y2))
    baseline=fit_baseline(val_x,val_y)
    x,y=tensor_image(train_x),torch.from_numpy(train_y[:,None]).float()
    model=TinyUNet()
    opt=torch.optim.AdamW(model.parameters(),lr=.002,weight_decay=.0002)
    winner=(-1.,0,.5,None)
    start=perf_counter()
    logs=[]
    for epoch in range(1,epochs+1):
        model.train()
        losses=[]
        for indices in torch.randperm(len(x),generator=rng).split(20):
            opt.zero_grad(set_to_none=True)
            loss=loss_function(model(x[indices]),y[indices])
            loss.backward()
            opt.step()
            losses.append(float(loss.detach()))
        model.eval()
        threshold,score=best_threshold(probabilities(model,val_x),val_y)
        logs.append({"epoch":epoch,"training_loss":float(np.mean(losses)),
                     "validation_dice":score,"validation_threshold":threshold})
        if score>winner[0]:
            winner=(score,epoch,threshold,{key:value.detach().clone() for key,value in model.state_dict().items()})
        print(f"Epoch {epoch:02d}: loss {np.mean(losses):.4f}, validation Dice {score:.4f}",flush=True)
    elapsed=perf_counter()-start
    score,epoch,threshold,weights=winner
    model.load_state_dict(weights)
    torch.save({"weights":weights,"threshold":threshold},out/"tiny_unet.pt")
    write_csv(out/"training.csv",logs)
    cases, records, examples=[],[],{}
    for condition in CONDITIONS:
        images,masks=batch(GROUPS["test"],condition)
        a=np.stack([otsu(img,**baseline) for img in images])
        b=probabilities(model,images)>=threshold
        da,db=dice(a,masks),dice(b,masks)
        gain=db-da
        low,high=paired_interval(gain,seed)
        cases.append({"condition":condition,"n_groups":len(gain),"otsu_dice":float(da.mean()),
                      "unet_dice":float(db.mean()),"paired_delta":float(gain.mean()),"ci_low":low,"ci_high":high,
                      "unet_below_0_70":int((db<.7).sum()),"unet_under_baseline":int((db<da).sum())})
        for k,group in enumerate(GROUPS["test"]):
            records.append({"condition":condition,"group":group,"otsu_dice":float(da[k]),"unet_dice":float(db[k])})
        # The lowest U-Net score is selected by rule, not visually curated.
        k=int(np.argmin(db))
        examples[condition]={"group":list(GROUPS["test"])[k],"image":images[k],"truth":masks[k],"otsu":a[k],"unet":b[k],
                             "otsu_dice":float(da[k]),"unet_dice":float(db[k])}
    images,_=batch(GROUPS["test"],"clean")
    latencies={"otsu":measure(lambda p:otsu(p[0],**baseline),images),
               "unet":measure(lambda p:probabilities(model,p)>=threshold,images)}
    write_csv(out/"paired_test.csv",records)
    write_csv(out/"summary.csv",cases)
    result={"epochs":epochs,"seed":seed,"best_epoch":epoch,"validation_dice":score,"threshold":threshold,
            "threads":threads,"opencv_threads":1,"latency_samples":160,
            "cpu_training_s":round(elapsed,3),"parameters":sum(p.numel() for p in model.parameters()),
            "baseline":baseline,"latency":latencies,"python":platform.python_version(),"torch":str(torch.__version__),
            "opencv":cv2.__version__,"numpy":np.__version__,
            "group_ranges":{k:[v.start,v.stop-1] for k,v in GROUPS.items()}}
    (out/"run.json").write_bytes((json.dumps(result,indent=2)+"\n").encode())
    np.savez_compressed(out/"examples.npz",**{f"{condition}_{key}":value for condition,row in examples.items() for key,value in row.items()})
    return cases,result


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out",type=Path,default=Path("results"))
    parser.add_argument("--epochs",type=int,default=12)
    parser.add_argument("--seed",type=int,default=42)
    parser.add_argument("--threads",type=int,default=4)
    options=parser.parse_args()
    if options.epochs<1 or options.threads<1:
        parser.error("epochs and threads must be positive")
    main(options.out,options.epochs,options.seed,options.threads)
