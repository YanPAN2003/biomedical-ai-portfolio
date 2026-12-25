"""Reference-scaffold-excluded browser ADME models and exact measured verification."""
import json,math,numpy as np
from benchmark import OUT,SEED,scaff
from rdkit import Chem
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import Ridge
s=json.loads((OUT/'browser-adme-input.json').read_text());d=json.loads((OUT/'browser-adme-features.json').read_text());atlas=json.loads((OUT/'atlas-expanded.json').read_text(encoding='utf8'));rf=json.loads((OUT/'browser-reference-features.json').read_text());assert d['keys']==rf['keys']
from rdkit import RDLogger;RDLogger.DisableLog('rdApp.*')
allX=np.array(d['rows']);sm=s['smiles'];groups=np.array([scaff(Chem.MolFromSmiles(x))for x in sm]);refs=atlas['cases'];G={scaff(Chem.MolFromSmiles(c['canonical'])) for c in refs};ref_x=np.array([v['features']for v in rf['rows']]);assert len(ref_x)==25
out={};proof={c['id']:{'name':c['drug'],'canonical':rf['rows'][i]['canonical_rdkit'],'assays':{}}for i,c in enumerate(refs)}
for name,v in s['assays'].items():
 ind=np.array(v['feature_indices']);X=allX[ind];y=np.array(v['y']);g=groups[ind];exclude=np.isin(g,list(G));pool=np.flatnonzero(~exclude);rg=np.random.default_rng(SEED);uniq=np.unique(g[pool]);chunks=[pool[g[pool]==x]for x in uniq];rg.shuffle(chunks);chunks.sort(key=len,reverse=True);targets=np.array([.64,.16,.20])*len(pool);counts=np.zeros(3);bins=[[],[],[]]
 for chunk in chunks:
  i=int(np.argmax(targets-counts));bins[i].extend(chunk);counts[i]+=len(chunk)
 t,c,e=[np.array(sorted(v),dtype=int)for v in bins];assert not set(g[t])&G and not set(g[c])&G and not set(g[e])&G;assert not set(g[t])&set(g[c]) and not set(g[t])&set(g[e]) and not set(g[c])&set(g[e])
 q=make_pipeline(StandardScaler(),Ridge(alpha=30)).fit(X[t],y[t]);coef=q[1].coef_/q[0].scale_;bias=float(q[1].intercept_-q[0].mean_@coef);p=q.predict(X[e]);cp=q.predict(X[c]);rp=q.predict(ref_x);ae=np.sort(abs(y[c]-cp));half=float(ae[min(len(ae)-1,math.ceil(.9*(len(ae)+1))-1)]);assert np.max(abs(X[e]@coef+bias-p))<1e-8
 out[name]={'model':'RDKit.js 10-descriptor standardized ridge / '+name,'features':d['keys'],'rdkit_version':d['version'],'weights':coef.tolist(),'bias':bias,'unit':v['unit'],'source_sha256':v['source_sha256'],'train':len(t),'calibration':len(c),'test':len(e),'removed_reference_scaffold_rows':int(exclude.sum()),'mae':float(np.mean(abs(y[e]-p))),'q90':half,'coverage':float(np.mean(abs(y[e]-p)<=half)),'training_range_1_99':np.quantile(X[t],[.01,.99],axis=0).T.tolist(),'test_examples':[{'id':int(k),'descriptors':X[k].tolist(),'measured':float(y[k]),'prediction':float(pred)}for k,pred in zip(e,p)]}
 count=0
 for i,ref in enumerate(refs):
  matches=[j for j,k in enumerate(ind) if sm[k]==ref['canonical']];obs=float(y[matches[0]])if matches else None;count+=obs is not None
  proof[ref['id']]['assays'][name]={'prediction':float(rp[i]),'lo':float(rp[i]-half),'hi':float(rp[i]+half),'observed':obs,'unit':v['unit']}
 print(name,len(t),len(c),len(e),int(exclude.sum()),count,flush=True)
meta={'models':out,'rdkit_version':d['version'],'n_unique':len(sm),'policy':'All declared reference scaffolds excluded from fitting, calibration and test; deterministic whole-scaffold partitions, exact canonical SMILES observed-value joins.','ref_count':len(refs),'reference_dossiers':proof,'reference_observations':sum(v['observed'] is not None for a in proof.values() for v in a['assays'].values())};(OUT/'browser-adme-ref-excluded.json').write_text(json.dumps(meta,separators=(',',':')),encoding='utf8');print('reference matches',meta['reference_observations'])
