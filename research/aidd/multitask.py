"""Global scaffold-held-out multi-task property prediction with a gated expert ensemble."""
import pathlib,json,os,math,time,argparse
import numpy as np,torch
from torch import nn
from rdkit import Chem
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
from sklearn.linear_model import Ridge
from sklearn.metrics import root_mean_squared_error,r2_score
from scipy.stats import spearmanr
from benchmark import BASE,OUT,DATA,MODELS,load_dataset,scaff,desc,SEED
def records(keys):
    items={}
    labels=[]
    for task in keys:
        d,_,unit,h=load_dataset(task);e=np.load(OUT/(task+'-chemfm.npy'));assert e.shape[0]==len(d)
        labels.append(set(d.smiles))
        for i,(s,y) in enumerate(zip(d.smiles,d.y)):
            if s not in items:items[s]=[e[i],{}]
            items[s][1][task]=float(y)
    smiles=sorted(items); E=np.stack([items[s][0] for s in smiles]);Y=np.full((len(smiles),len(keys)),np.nan,np.float32)
    X=[];G=[]
    for i,s in enumerate(smiles):
        m=Chem.MolFromSmiles(s);X.append(desc(m));G.append(scaff(m))
        for j,key in enumerate(keys):
            if key in items[s][1]:Y[i,j]=items[s][1][key]
    return np.column_stack([E,np.array(X)]).astype(np.float32),Y,np.array(G),labels
def group_split(g,Y):
    """Balance observed label availability across tasks by scaffold, never label values."""
    rng=np.random.default_rng(SEED); u=np.unique(g); by={x:np.flatnonzero(g==x) for x in u}
    mask=np.isfinite(Y); counts=np.array([mask[by[x]].sum(0) for x in u]); sizes=np.array([len(by[x]) for x in u])
    total=counts.sum(0); frac=np.array([.70,.15,.15]); target=frac[:,None]*total; target_n=frac*len(g)
    alloc=np.zeros_like(target); nn=np.zeros(3); sets=[[],[],[]]
    for i in sorted(range(len(u)),key=lambda j:(-sizes[j],rng.random())):
        c=counts[i]; qs=[]
        for b in range(3):
            old=((alloc[b]-target[b])/(target[b]+1))**2
            new=((alloc[b]+c-target[b])/(target[b]+1))**2
            delta=float((new-old).mean())+0.35*(((nn[b]+sizes[i]-target_n[b])/(target_n[b]+1))**2-((nn[b]-target_n[b])/(target_n[b]+1))**2)
            qs.append(delta)
        b=int(np.argmin(qs));sets[b].extend(by[u[i]]);alloc[b]+=c;nn[b]+=sizes[i]
    t,c,e=[np.array(sorted(v)) for v in sets]; assert len(t)+len(c)+len(e)==len(g)
    assert not(set(g[t])&set(g[c]) or set(g[c])&set(g[e]) or set(g[t])&set(g[e]))
    assert (alloc>10).all(),alloc
    return t,c,e
class MMoE(nn.Module):
    def __init__(self,d,t):
        super().__init__();self.experts=nn.ModuleList([nn.Sequential(nn.Linear(d,128),nn.LayerNorm(128),nn.GELU(),nn.Dropout(.1),nn.Linear(128,64),nn.GELU()) for _ in range(3)])
        self.gate=nn.Linear(d,t*3);self.head=nn.Parameter(torch.randn(t,64)*.05);self.bias=nn.Parameter(torch.zeros(t));self.t=t
    def forward(self,x):
        exp=torch.stack([m(x) for m in self.experts],dim=1)
        weights=self.gate(x).reshape(len(x),self.t,3).softmax(-1)
        pooled=torch.einsum('bte,bed->btd',weights,exp)
        return torch.einsum('btd,td->bt',pooled,self.head)+self.bias
def metric(y,pc,pe,cal_y):
    err=abs(y-pe); q=float(np.sort(abs(cal_y-pc))[min(len(cal_y)-1,math.ceil(.9*(len(cal_y)+1))-1)])
    return {'mae':float(err.mean()),'rmse':float(root_mean_squared_error(y,pe)),'r2':float(r2_score(y,pe)),'spearman':float(spearmanr(y,pe).statistic),'q90':q,'coverage':float((err<=q).mean())}
def main():
    ap=argparse.ArgumentParser();ap.add_argument('--epochs',type=int,default=24);ap.add_argument('--seeds',type=int,default=3);a=ap.parse_args()
    keys=[k for k in MODELS if (OUT/(k+'-chemfm.npy')).exists() and (DATA/MODELS[k][0]).exists()];assert len(keys)>=5
    X,Y,G,sets=records(keys);m=np.isfinite(Y);t,c,e=group_split(G,Y);scaler=StandardScaler().fit(X[t]);X=scaler.transform(X).astype(np.float32)
    mu=np.nanmean(Y[t],axis=0);sd=np.nanstd(Y[t],axis=0)+1e-6;Yz=(Y-mu)/sd
    torch.set_num_threads(min(os.cpu_count() or 2,6));dev='cuda' if torch.cuda.is_available() else 'cpu'
    x=torch.tensor(X,device=dev); y=torch.tensor(np.nan_to_num(Yz,nan=0),device=dev,dtype=torch.float32);mask=torch.tensor(m,device=dev)
    preds=[];curves=[];gates=[]
    for seed in range(a.seeds):
      torch.manual_seed(SEED+seed);rng=np.random.default_rng(SEED+seed);net=MMoE(X.shape[1],len(keys)).to(dev);opt=torch.optim.AdamW(net.parameters(),lr=.001,weight_decay=.001);curve=[]
      for epoch in range(a.epochs):
        net.train();losses=[]
        for ids in np.array_split(rng.permutation(t),max(1,math.ceil(len(t)/384))):
          opt.zero_grad(set_to_none=True); pred=net(x[ids]);ms=mask[ids]; per=(torch.nn.functional.smooth_l1_loss(pred,y[ids],reduction='none')*ms).sum(0)/ms.sum(0).clamp(min=1)
          loss=per[ms.any(0)].mean();loss.backward();torch.nn.utils.clip_grad_norm_(net.parameters(),2.0);opt.step();losses.append(float(loss.detach()))
        curve.append(float(np.mean(losses)))
        if (epoch+1)%6==0:print('MMoE seed',seed,'epoch',epoch+1,'loss',curve[-1],flush=True)
      net.eval()
      with torch.inference_mode():
        ps=np.concatenate([net(x[i:i+512]).cpu().numpy() for i in range(0,len(x),512)])
        gw=np.concatenate([net.gate(x[i:i+512]).reshape(-1,len(keys),3).softmax(-1).cpu().numpy() for i in range(0,len(x),512)])
      preds.append(ps*sd+mu);gates.append(np.mean(gw[e],axis=0));curves.append(curve)
    mean=np.mean(preds,axis=0);ens_sd=np.std(preds,axis=0);pts=[]
    out={'tasks':keys,'unique_molecules':len(X),'measurement_count':int(m.sum()),'global_scaffolds':len(set(G)),'train':len(t),'cal':len(c),'test':len(e),'global_scaffold_overlap':0,'source_overlap':[[len(a&b) for b in sets]for a in sets],'observed_per_task':m.sum(0).tolist(),'models':{},'curves':curves,'expert_gates':np.mean(gates,axis=0).tolist(),'ensemble_seeds':a.seeds,'epochs':a.epochs,'device':dev,'trainable_parameters':sum(p.numel() for p in net.parameters())}
    for j,k in enumerate(keys):
        tt=t[m[t,j]];cc=c[m[c,j]];ee=e[m[e,j]];r=Ridge(alpha=30).fit(X[tt],Y[tt,j])
        prop=metric(Y[ee,j],mean[cc,j],mean[ee,j],Y[cc,j])
        base=metric(Y[ee,j],r.predict(X[cc]),r.predict(X[ee]),Y[cc,j])
        out['models'][k]={'train':len(tt),'cal':len(cc),'test':len(ee),'MMoE ensemble':prop,'Separate ridge':base,'average_ensemble_sd':float(ens_sd[ee,j].mean()),'disagreement_error_spearman':float(spearmanr(ens_sd[ee,j],abs(mean[ee,j]-Y[ee,j])).statistic)}
        print(k,'MMoE',prop['mae'],'ridge',base['mae'],flush=True)
    (OUT/'multitask.json').write_text(json.dumps(out,separators=(',',':')),encoding='utf-8')
if __name__=='__main__':main()
