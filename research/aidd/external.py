"""Cross-source solubility benchmark with identity and scaffold exclusion."""
import math,json, numpy as np
from rdkit import Chem
from sklearn.model_selection import GroupShuffleSplit
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import Ridge
from sklearn.ensemble import ExtraTreesRegressor
from sklearn.metrics import root_mean_squared_error,r2_score
from scipy.stats import spearmanr
from benchmark import OUT,SEED,load_dataset,desc,fpb,scaff
def prep(k):
    d,_,unit,_=load_dataset(k);m=[Chem.MolFromSmiles(s) for s in d.smiles];x=np.array([desc(a) for a in m]);f=np.stack([fpb.GetFingerprintAsNumPy(a) for a in m]);E=np.load(OUT/(k+'-chemfm.npy'));return d,np.array([scaff(a) for a in m]),{'Descriptor ridge':x,'Morgan ExtraTrees':np.column_stack([f,x]),'ChemFMv2 ridge':E,'Fusion ridge':np.column_stack([E,x])}
def main():
    result={}
    for source,target in [('ESOL','AqSolDB'),('AqSolDB','ESOL')]:
        a,ag,ax=prep(source);b,bg,bx=prep(target)
        identity=b.smiles.isin(set(a.smiles)).values;new_scaffold=~np.isin(bg,np.unique(ag));overlap=int(identity.sum())
        subsets={'identity-excluded':np.flatnonzero(~identity),'scaffold-excluded':np.flatnonzero(~identity&new_scaffold)}
        t,c=next(GroupShuffleSplit(n_splits=1,test_size=.2,random_state=SEED).split(ag,groups=ag))
        assert not set(ag[t])&set(ag[c]); ys=a.y.to_numpy();yt=b.y.to_numpy()
        out={'source':source,'target':target,'train':len(t),'cal':len(c),'external_raw':len(b),'exact_overlap':overlap,'shared_scaffold':int((~new_scaffold).sum()),'subsets':{k:{'n':len(v),'models':{}}for k,v in subsets.items()}}
        for m,x in ax.items():
            reg=ExtraTreesRegressor(n_estimators=120,min_samples_leaf=2,max_features=.5,n_jobs=4,random_state=SEED) if m=='Morgan ExtraTrees' else make_pipeline(StandardScaler(),Ridge(alpha=30))
            reg.fit(x[t],ys[t]);q=float(np.sort(abs(ys[c]-reg.predict(x[c])))[min(len(c)-1,math.ceil(.9*(len(c)+1))-1)])
            p=reg.predict(bx[m])
            for k,idx in subsets.items():
                er=abs(yt[idx]-p[idx]);out['subsets'][k]['models'][m]={'mae':float(er.mean()),'rmse':float(root_mean_squared_error(yt[idx],p[idx])),'r2':float(r2_score(yt[idx],p[idx])),'q90':q,'coverage':float((er<=q).mean())}
        result[source+'→'+target]=out;print(source,target,'identity overlap',overlap,'scaffold-disjoint n',len(subsets['scaffold-excluded']),flush=True)
    (OUT/'external.json').write_text(json.dumps(result,separators=(',',':')),encoding='utf-8')
if __name__=='__main__':main()
