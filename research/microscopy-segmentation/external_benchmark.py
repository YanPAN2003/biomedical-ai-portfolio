"""Frozen synthetic models on the official BBBC039 test set."""
import argparse
from contextlib import ExitStack
import csv
import hashlib
import json
from pathlib import Path, PurePosixPath
from zipfile import ZipFile

import cv2
import numpy as np
import torch

from model import TinyUNet, tensor_image
from shift_benchmark import FrozenFeatures, PatchHead, predict
from train import otsu, write_csv


SCALES = (192, 320)
MODELS = ("opencv", "tiny_unet", "frozen_dino")
LINK = "https://bbbc.broadinstitute.org/BBBC039"


def digest(path):
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def members(archive, suffixes):
    paths = [name for name in archive.namelist()
             if PurePosixPath(name).suffix.lower() in suffixes
             and "__MACOSX" not in PurePosixPath(name).parts]
    return {PurePosixPath(name).stem: name for name in paths}


def decode(archive, name):
    value = cv2.imdecode(np.frombuffer(archive.read(name), np.uint8), cv2.IMREAD_UNCHANGED)
    if value is None:
        raise ValueError(f"Could not decode {name}")
    return value


def labels_from_mask(mask):
    """Use 8-connected components within each nonzero red channel value."""
    red = mask[:, :, 2]
    labels = np.zeros(red.shape, dtype=np.int32)
    last = 0
    for color in np.unique(red):
        if color == 0:
            continue
        n, components = cv2.connectedComponents((red == color).astype(np.uint8), connectivity=8)
        positive = components > 0
        labels[positive] = components[positive] + last
        last += n-1
    return labels


def coordinates(length, width):
    end = length-width
    if end < 0:
        raise ValueError("Tile exceeds field size")
    return sorted({*range(0,end+1,3*width//4),end})


def normalize(image):
    lo,hi = np.quantile(image,[.01,.998])
    if not hi > lo:
        return np.zeros(image.shape,dtype=np.uint8)
    return np.rint(255*np.clip((image.astype(np.float32)-lo)/(hi-lo),0,1)).astype(np.uint8)


def tiles(image, width):
    locations = [(y,x) for y in coordinates(image.shape[0],width) for x in coordinates(image.shape[1],width)]
    patches = np.stack([cv2.resize(image[y:y+width,x:x+width],(64,64),interpolation=cv2.INTER_AREA)
                        for y,x in locations])
    return locations,patches


def combine(locations, predicted, shape, width, threshold):
    total = np.zeros(shape, dtype=np.float32)
    support = np.zeros_like(total)
    taper = np.maximum(.1, np.hanning(width))
    weights = np.outer(taper,taper).astype(np.float32)
    for (y,x),patch in zip(locations,predicted,strict=True):
        resized = cv2.resize(patch.astype(np.float32),(width,width),interpolation=cv2.INTER_LINEAR)
        total[y:y+width,x:x+width] += weights*resized
        support[y:y+width,x:x+width] += weights
    return total >= threshold*support


def metrics(mask, truth):
    binary = truth > 0
    overlap = np.count_nonzero(mask & binary)
    positives = int(mask.sum())
    annotated = int(binary.sum())
    if not positives or not annotated:
        precision = None if not positives else 0.
        recall = None if not annotated else 0.
    else:
        precision,recall = overlap/positives,overlap/annotated
    targets = np.bincount(truth.ravel())[1:]
    covered = np.bincount(truth[mask], minlength=len(targets)+1)[1:]
    return {"dice": 2*overlap/(positives+annotated) if positives+annotated else 1.,
            "precision":precision,"recall":recall,
            "covered_nuclei":int(np.count_nonzero(covered*2>=targets)), "labelled_nuclei":len(targets),
            "predicted_pixels":positives,"labelled_pixels":annotated}


def bootstrap(diff, plates):
    """Plate-cluster bootstrap, preserving all paired fields within each drawn plate."""
    keys = sorted(set(plates))
    if len(keys) < 2:
        raise ValueError("Two or more plates needed for a cluster interval")
    arrays = [diff[np.asarray(plates)==key] for key in keys]
    by_sum = np.array([p.sum() for p in arrays])
    by_size = np.array([len(p) for p in arrays])
    draws = np.random.default_rng(29409).integers(0,len(keys),(5000,len(keys)))
    means = by_sum[draws].sum(1)/by_size[draws].sum(1)
    return [float(v) for v in np.quantile(means,[.025,.975])]


def summarize(rows):
    result = {}
    for scale in SCALES:
        subset = [r for r in rows if r["scale"]==scale]
        ref = np.array([r["dice"] for r in subset if r["method"]=="opencv"])
        result[str(scale)] = {}
        for name in MODELS:
            method = [r for r in subset if r["method"]==name]
            dice = np.array([r["dice"] for r in method])
            record = {"dice":float(dice.mean()),"median":float(np.median(dice)),
                      "under_070":int((dice<.70).sum()),
                      "zero_predictions":sum(r["predicted_pixels"]==0 for r in method),
                      "nuclei_covered":sum(r["covered_nuclei"] for r in method),
                      "nuclei_total":sum(r["labelled_nuclei"] for r in method)}
            if name!="opencv":
                delta=dice-ref
                record["delta_vs_opencv"]=float(delta.mean())
                record["plate_ci"]=bootstrap(delta,[r["plate"] for r in method])
                record["wins"]=int((delta>0).sum())
            result[str(scale)][name] = record
        dino=np.array([r["dice"] for r in subset if r["method"]=="frozen_dino"])
        unet=np.array([r["dice"] for r in subset if r["method"]=="tiny_unet"])
        result[str(scale)]["dino_minus_unet"]={"delta":float((dino-unet).mean()),
                                                "plate_ci":bootstrap(dino-unet,[r["plate"] for r in method])}
    return result


def run(data, models, checkpoint, out):
    out.mkdir(parents=True,exist_ok=True)
    torch.set_num_threads(4)
    cv2.setNumThreads(1)
    config=json.loads((models/"report.json").read_text(encoding="utf-8"))
    encoder=FrozenFeatures(checkpoint)
    unet=TinyUNet().eval()
    head=PatchHead(encoder.channels).eval()
    thresholds={"opencv":.5}
    for name,net in (("tiny_unet",unet),("frozen_dino",head)):
        saved=torch.load(models/f"{name}.pt",weights_only=True,map_location="cpu")
        if saved["threshold"] != config["models"][name]["threshold"]:
            raise ValueError(f"{name} threshold differs from the frozen report")
        net.load_state_dict(saved["weights"])
        thresholds[name]=float(saved["threshold"])
    rows=[]
    examples={}
    with ExitStack() as stack:
        images,masks,metadata=(stack.enter_context(ZipFile(data/f"{name}.zip")) for name in ("images","masks","metadata"))
        image_map=members(images,{".tif",".tiff"})
        mask_map=members(masks,{".png"})
        test=[PurePosixPath(name).stem for name in metadata.read("metadata/test.txt").decode().splitlines() if name]
        plate_map={PurePosixPath(name).stem:plate for name,plate in csv.reader(
            metadata.read("metadata/filenames_and_plates.csv").decode().splitlines())}
        if len(test)!=50 or len(set(test))!=50:
            raise ValueError("Official BBBC039 test list must have 50 unique images")
        for i,name in enumerate(sorted(test)):
            raw=decode(images,image_map[name])
            annotation=labels_from_mask(decode(masks,mask_map[name]))
            if raw.shape!=annotation.shape or raw.ndim!=2 or raw.dtype!=np.uint16:
                raise ValueError(f"Expected matching 16-bit grayscale input and mask for {name}")
            image=normalize(raw)
            for scale in SCALES:
                points,patches=tiles(image,scale)
                x=tensor_image(patches)
                predictions={"opencv":np.stack([otsu(p,**config["baseline"]) for p in patches]),
                             "tiny_unet":predict(unet,x), "frozen_dino":predict(head,encoder(x))}
                masks_at_scale={}
                for method,patch_outputs in predictions.items():
                    predicted=combine(points,patch_outputs,image.shape,scale,thresholds[method])
                    masks_at_scale[method]=predicted
                    rows.append({"field":name,"plate":plate_map[name],"scale":scale,"method":method,
                                 **metrics(predicted,annotation)})
                if scale==SCALES[0]:
                    # Pre-declared examples: worst DINO Dice and largest DINO loss versus OpenCV.
                    trio=rows[-3:]
                    for label,score in (("worst_dino",trio[2]["dice"]),("largest_dino_loss",trio[2]["dice"]-trio[0]["dice"])):
                        if label not in examples or score < examples[label][0]:
                            examples[label]=(score,name,image,annotation>0,masks_at_scale)
            if (i+1)%10==0:
                print(f"External fields evaluated: {i+1}/50",flush=True)
    plates={r["plate"] for r in rows}
    report={"dataset":LINK,"license":"CC0","n":len(test),"plates":len(plates),
            "plate_counts":{plate:sum(plate_map[name]==plate for name in test) for plate in sorted(plates)},
            "scales":list(SCALES),"thresholds":thresholds,
            "hashes":{name:digest(data/name) for name in ("images.zip","masks.zip","metadata.zip")},
            "model_hashes":{**{name:digest(models/name) for name in ("tiny_unet.pt","frozen_dino.pt")},
                            "report.json":hashlib.sha256((models/"report.json").read_bytes().replace(b"\r\n",b"\n")).hexdigest()},
            "encoder":{"revision":config["revision"],"local_files":{name:digest(checkpoint/name)
                       for name in ("config.json","model.safetensors")}},
            "torch":str(torch.__version__),"opencv":str(cv2.__version__),"numpy":str(np.__version__),
            "summary":summarize(rows),"examples":{label:entry[1] for label,entry in examples.items()}}
    write_csv(out/"field-results.csv",rows)
    (out/"report.json").write_bytes((json.dumps(report,indent=2,sort_keys=True)+"\n").encode())
    for label,(_,_,image,truth,predictions) in examples.items():
        np.savez_compressed(out/f"{label}.npz",image=image,truth=truth,**predictions)
    return report


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    for name in ("data","models","checkpoint","out"):
        parser.add_argument("--"+name,type=Path,required=True)
    args=parser.parse_args()
    run(args.data,args.models,args.checkpoint,args.out)
