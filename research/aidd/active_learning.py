"""Pool-based measurement acquisition replay: measured labels revealed only after selection."""
import json, argparse, pathlib
import numpy as np
from rdkit import Chem
from sklearn.ensemble import ExtraTreesRegressor
from sklearn.metrics import mean_absolute_error
from benchmark import OUT,SEED,load_dataset,split_groups,desc,scaff,fpb
def main():
    p=argparse.ArgumentParser();p.add_argument('--repeats',type=int,default=10);p.add_argument('--rounds',type=int,default=8);a=p.parse_args()
    d,_,units,_=load_dataset('ESOL');mols=[Chem.MolFromSmiles(s) for s in d.smiles];y=d.y.to_numpy()
    f=np.stack([fpb.GetFingerprintAsNumPy(m) for m in mols]); x=np.column_stack([f,[desc(m) for m in mols]]); groups=[scaff(m) for m in mols]
    t,c,test=split_groups(groups,'scaffold');pool=np.r_[t,c].copy()
    values=[]
    for r in range(a.repeats):
        rng=np.random.default_rng(SEED+r);initial=rng.choice(pool,40,replace=False)
        for strategy in ['random','ensemble-disagreement','disagreement + diversity']:
            used=list(initial); history=[]; selected=[]
            rng2=np.random.default_rng(SEED+100+r)
            for k in range(a.rounds+1):
                reg=ExtraTreesRegressor(n_estimators=48,min_samples_leaf=2,max_features=.5,n_jobs=3,random_state=SEED+r*101+k)
                reg.fit(x[used],y[used]);score=mean_absolute_error(y[test],reg.predict(x[test]));history.append(float(score))
                if k==a.rounds:break
                eligible=np.array(sorted(set(pool)-set(used))); assert not set(eligible)&set(test)
                if strategy=='random':pick=rng2.choice(eligible,20,replace=False)
                else:
                    predictions=np.stack([z.predict(x[eligible]) for z in reg.estimators_]);u=predictions.std(0)
                    if strategy=='ensemble-disagreement':
                        pick=eligible[np.argsort(-u,kind='stable')[:20]]
                    else:
                        # Batch novelty only, not property/target optimization.
                        poolfp=f[eligible].astype(np.float32); ref=f[used].astype(np.float32);i=poolfp@ref.T
                        sim=(i/np.maximum(poolfp.sum(1)[:,None]+ref.sum(1)[None,:]-i,1)).max(1)
                        z=(u-u.mean())/(u.std()+1e-8);nov=(1-sim);nov=(nov-nov.mean())/(nov.std()+1e-8)
                        pick=eligible[np.argsort(-(z+.5*nov),kind='stable')[:20]]
                used.extend(map(int,pick));selected.append(len(pick))
                assert len(used)==len(set(used)) and not set(used)&set(test)
            values.append({'replicate':r,'strategy':strategy,'mae':history,'labels':[40+20*i for i in range(a.rounds+1)]})
    stats={}
    for s in ['random','ensemble-disagreement','disagreement + diversity']:
        v=np.array([a['mae'] for a in values if a['strategy']==s]);stats[s]={'mean':v.mean(0).tolist(),'sd':v.std(0,ddof=1).tolist(),'final_median':float(np.median(v[:,-1]))}
    (OUT/'active_learning.json').write_text(json.dumps({'task':'ESOL','unit':units,'pool':len(pool),'test':len(test),'repeats':a.repeats,'fixed_scaffold_holdout':True,'records':values,'summary':stats},separators=(',',':')),encoding='utf-8')
    print({k:v['final_median'] for k,v in stats.items()},flush=True)
if __name__=='__main__':main()
