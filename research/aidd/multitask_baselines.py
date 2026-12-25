"""Stronger independent-task baseline on the exact MMoE global scaffold partition."""
import json, numpy as np
from rdkit import Chem
from sklearn.ensemble import ExtraTreesRegressor
from benchmark import OUT,SEED,load_dataset,fpb,desc
from multitask import records,group_split,metric
def main():
    P=OUT/'multitask.json';r=json.loads(P.read_text()); keys=r['tasks'];X,Y,G,sets=records(keys);t,c,e=group_split(G,Y)
    assert [len(t),len(c),len(e)]==[r['train'],r['cal'],r['test']]
    s=sorted(set.union(*sets));m=[Chem.MolFromSmiles(x) for x in s];D=np.array([desc(a) for a in m]);F=np.stack([fpb.GetFingerprintAsNumPy(a) for a in m]);A=np.column_stack([F,D]);B=np.column_stack([X,F]);mask=np.isfinite(Y)
    for j,name in enumerate(keys):
        tt=t[mask[t,j]];cc=c[mask[c,j]];ee=e[mask[e,j]]
        for model,V in [('Separate Morgan ExtraTrees',A),('Separate fusion ExtraTrees',B)]:
            est=ExtraTreesRegressor(n_estimators=128,min_samples_leaf=2,max_features=.5,random_state=SEED,n_jobs=4).fit(V[tt],Y[tt,j])
            r['models'][name][model]=metric(Y[ee,j],est.predict(V[cc]),est.predict(V[ee]),Y[cc,j])
            print(name,model,r['models'][name][model]['mae'],flush=True)
    (OUT/'multitask-complete.json').write_text(json.dumps(r,separators=(',',':')),encoding='utf-8')
if __name__=='__main__':main()
