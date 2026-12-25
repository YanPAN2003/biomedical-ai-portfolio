"""Parameter-efficient molecular language model adaptation on measured solubility."""
import argparse, pathlib, json, math, time, os
import numpy as np
import torch
from torch import nn
from transformers import AutoConfig, AutoTokenizer, AutoModel
from sklearn.metrics import mean_absolute_error,root_mean_squared_error,r2_score
from scipy.stats import spearmanr
from benchmark import BASE,MODEL,DATA,OUT,SEED,load_dataset,split_groups,scaff,fpb,tanimoto_max
from rdkit import Chem
class LoRA(nn.Module):
    def __init__(self,base,rank=8,alpha=16):
        super().__init__();self.base=base
        for p in self.base.parameters():p.requires_grad=False
        self.a=nn.Linear(base.in_features,rank,bias=False)
        self.b=nn.Linear(rank,base.out_features,bias=False)
        nn.init.kaiming_uniform_(self.a.weight,a=math.sqrt(5)); nn.init.zeros_(self.b.weight)
        self.scale=alpha/rank
    def forward(self,x):return self.base(x)+self.b(self.a(x))*self.scale
class Network(nn.Module):
    def __init__(self,model):
        super().__init__();self.encoder=model
        for p in model.parameters():p.requires_grad=False
        for layer in model.layers:
            for name in ('q_proj','v_proj'):
                setattr(layer.self_attn,name,LoRA(getattr(layer.self_attn,name)))
        self.head=nn.Linear(model.config.hidden_size,1)
    def forward(self,inputs):
        h=self.encoder(**inputs).last_hidden_state
        mask=inputs['attention_mask'].unsqueeze(-1)
        return self.head((h*mask).sum(1)/mask.sum(1).clamp(min=1)).squeeze(-1)
def load():
    m=AutoModel.from_config(AutoConfig.from_pretrained(MODEL,local_files_only=True))
    w=torch.load(MODEL/'pytorch_model.bin',weights_only=True,map_location='cpu')
    w={k.removeprefix('model.'):v for k,v in w.items() if k.startswith('model.')}
    for k in list(w):
        if k.endswith('.rotary_emb.inv_freq'):
            expected=1/(10000.0**(torch.arange(0,64,2,dtype=torch.float32)/64))
            assert torch.allclose(w[k].float(),expected,atol=1e-6,rtol=1e-5)
            del w[k]
    m.load_state_dict(w,strict=True)
    return m
def train_dataset(key,epochs):
    d,raw,unit,h=load_dataset(key); s=d.smiles.to_numpy(); y=d.y.to_numpy()
    mols=[Chem.MolFromSmiles(x) for x in s]; groups=[scaff(m) for m in mols]
    fp=np.stack([fpb.GetFingerprintAsNumPy(m) for m in mols]); t,c,e=split_groups(groups,'scaffold')
    sim=tanimoto_max(fp,t)
    torch.manual_seed(SEED); rng=np.random.default_rng(SEED)
    tok=AutoTokenizer.from_pretrained(MODEL,local_files_only=True);tok.pad_token=tok.pad_token or tok.eos_token
    net=Network(load());device='cuda' if torch.cuda.is_available() else 'cpu';net.to(device)
    opt=torch.optim.AdamW([p for p in net.parameters() if p.requires_grad],lr=2e-4,weight_decay=.01)
    mean=float(y[t].mean()); sd=float(y[t].std())+1e-8
    def call(ids):
        x=tok(s[ids].tolist(),padding=True,truncation=True,max_length=192,return_tensors='pt').to(device)
        return net(x)
    curve=[];net.train()
    for epoch in range(epochs):
        vals=[]
        for ids in np.array_split(rng.permutation(t),max(1,math.ceil(len(t)/24))):
            opt.zero_grad(set_to_none=True); pred=call(ids)
            yy=torch.tensor((y[ids]-mean)/sd,dtype=torch.float32,device=device)
            loss=nn.functional.smooth_l1_loss(pred,yy);loss.backward()
            nn.utils.clip_grad_norm_([p for p in net.parameters() if p.requires_grad],1.)
            opt.step();vals.append(float(loss.detach()))
        curve.append(float(np.mean(vals)));print(key,'epoch',epoch+1,'loss',curve[-1],flush=True)
    net.eval()
    def pred(ids):
        with torch.inference_mode():
            return np.concatenate([call(k).cpu().numpy() for k in np.array_split(ids,max(1,math.ceil(len(ids)/48)))])*sd+mean
    pc=pred(c);pe=pred(e)
    q=float(np.sort(abs(y[c]-pc))[min(len(c)-1,math.ceil(.9*(len(c)+1))-1)]);err=abs(y[e]-pe);low=sim[e]<.45
    ntrain=sum(p.numel() for p in net.parameters() if p.requires_grad);ntotal=sum(p.numel() for p in net.parameters())
    out={'task':key,'train':len(t),'cal':len(c),'test':len(e),'rank':8,'alpha':16,'epochs':epochs,'trainable_parameters':ntrain,'total_parameters':ntotal,'train_loss':curve,'device':device,'mae':float(err.mean()),'rmse':float(root_mean_squared_error(y[e],pe)),'r2':float(r2_score(y[e],pe)),'spearman':float(spearmanr(y[e],pe).statistic),'q90':q,'coverage':float((err<=q).mean()),'low_similarity_n':int(low.sum()),'low_similarity_mae':float(err[low].mean()) if low.any() else None,'high_similarity_mae':float(err[~low].mean()) if (~low).any() else None,'prediction':{str(int(i)):round(float(v),4) for i,v in zip(e,pe)}}
    return out
def main():
    p=argparse.ArgumentParser();p.add_argument('--epochs',type=int,default=4);p.add_argument('--datasets',nargs='+',default=['ESOL','FreeSolv']); a=p.parse_args()
    torch.set_num_threads(min(os.cpu_count() or 2,6));res={}
    for k in a.datasets:
        res[k]=train_dataset(k,a.epochs);(OUT/'lora.json').write_text(json.dumps(res,separators=(',',':')),encoding='utf-8')
if __name__=='__main__':main()
