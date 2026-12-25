"""Reference-drug property dossiers. Evaluate predeclared known drugs independent of their scaffolds."""
import pathlib,json,math
import numpy as np
from rdkit import Chem
from sklearn.model_selection import GroupShuffleSplit
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import Ridge
from sklearn.ensemble import ExtraTreesRegressor
from benchmark import BASE,OUT,DATA,MODELS,load_dataset,desc,scaff,fpb,chemfm,SEED
def main():
    atlas=json.loads((OUT/'atlas-expanded.json').read_text(encoding='utf8'));cases=atlas['cases'];sm=[a['canonical']for a in cases];m=[Chem.MolFromSmiles(s)for s in sm];G={scaff(x)for x in m}
    EF=chemfm(sm,'reference-drugs-expanded');FD=np.array([desc(x)for x in m]);FF=np.stack([fpb.GetFingerprintAsNumPy(x)for x in m]);TF=np.column_stack([FF,FD])
    dossier={c['id']:{'drug':c['drug'],'assays':{}}for c in cases};audit={}
    for name in MODELS:
      filename=OUT/(name+'-chemfm.npy')
      if not filename.exists():continue
      d,_,unit,hs=load_dataset(name);ys=d.y.to_numpy();ms=[Chem.MolFromSmiles(s)for s in d.smiles];groups=np.array([scaff(v)for v in ms]);F=np.stack([fpb.GetFingerprintAsNumPy(v)for v in ms]);E=np.load(filename)
      D=np.array([desc(v)for v in ms]); X=np.column_stack([F,D]);ref=np.isin(groups,list(G));pool=np.flatnonzero(~ref);assert len(pool)>25
      # Allocate whole scaffold groups to balance record counts. No labels are used.
      rg=np.random.default_rng(SEED); uniq=np.unique(groups[pool]); chunks=[pool[groups[pool]==g] for g in uniq]; rg.shuffle(chunks); chunks.sort(key=len,reverse=True)
      targets=np.array([.64,.16,.20])*len(pool); counts=np.zeros(3); bins=[[],[],[]]
      for chunk in chunks:
        idx=int(np.argmax(targets-counts)); bins[idx].extend(chunk); counts[idx]+=len(chunk)
      train,cal,test=[np.asarray(sorted(v),dtype=int) for v in bins]
      assert not set(groups[train])&G and not set(groups[cal])&G and not set(groups[test])&G
      assert not set(groups[train])&set(groups[cal]) and not set(groups[cal])&set(groups[test]) and not set(groups[train])&set(groups[test])
      model_reports={}
      for label,dat,case_X,model in [('Morgan ExtraTrees',X,TF,ExtraTreesRegressor(n_estimators=128,min_samples_leaf=2,max_features=.5,n_jobs=4,random_state=SEED)),('ChemFMv2 ridge',E,EF,make_pipeline(StandardScaler(),Ridge(alpha=30)))]:
        model.fit(dat[train],ys[train]);yp=model.predict(case_X);cp=model.predict(dat[cal]);te=model.predict(dat[test]);q=float(np.sort(abs(ys[cal]-cp))[min(len(cal)-1,math.ceil(.9*(len(cal)+1))-1)])
        metrics={'mae':float(np.mean(abs(ys[test]-te))),'coverage':float(np.mean(abs(ys[test]-te)<=q)),'q90':q}
        model_reports[label]=metrics
        for i,c in enumerate(cases):
          o=dossier[c['id']]['assays'].setdefault(name,{'unit':unit,'observed':None,'models':{},'max_train_similarity':None})
          if o['observed'] is None:
            obs=d[d.smiles==sm[i]]
            if len(obs):o['observed']=float(obs.y.iloc[0])
            a=FF[i].astype(np.float64); fp=F[train].astype(np.float64);inter=fp@a;den=fp.sum(1)+a.sum()-inter;o['max_train_similarity']=round(float(np.max(inter/np.maximum(den,1))),4)
          o['models'][label]={'prediction':float(yp[i]),'lo':float(yp[i]-q),'hi':float(yp[i]+q),'calibration':metrics}
      audit[name]={'train':len(train),'calibration':len(cal),'test':len(test),'removed_reference_scaffold_rows':int(ref.sum()),'source_sha256':hs,'models':model_reports}
      print(name,len(train),len(cal),len(test),int(ref.sum()),flush=True)
    print('dossier',len(dossier),'predictions',sum(len(a['models'])for d in dossier.values()for a in d['assays'].values()),'observations',sum(a['observed'] is not None for d in dossier.values()for a in d['assays'].values()),flush=True)
    out={'policy':'Known reference drugs only. All reference scaffold groups removed from training, calibration and evaluation. Exact canonical SMILES joins to independently held reference observations when present. Predictions are assay estimates; intervals calibrated on remaining scaffolds.','seed':SEED,'assays':audit,'dossiers':dossier}
    (OUT/'reference_dossiers-expanded.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')),encoding='utf8')
if __name__=='__main__':main()
