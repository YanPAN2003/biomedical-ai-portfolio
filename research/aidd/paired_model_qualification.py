"""Paired scaffold-cluster uncertainty for RDKit vs ChemFM live property heads."""
import json,numpy as np
from benchmark import OUT,SEED,scaff,load_dataset
from rdkit import Chem,RDLogger
RDLogger.DisableLog('rdApp.*')
def main():
 a=json.loads((OUT/'browser-adme-ref-excluded.json').read_text());b=json.loads((OUT/'chemfm-nine-heads.json').read_text());inputs=json.loads((OUT/'browser-adme-input.json').read_text());desc=np.array(json.loads((OUT/'browser-adme-features.json').read_text())['rows']);refs=json.loads((OUT/'atlas-expanded.json').read_text(encoding='utf8'))['cases'];G={scaff(Chem.MolFromSmiles(c['canonical']))for c in refs};results={}
 for name,m in a['models'].items():
  deep=b['heads'][name];raw=inputs['assays'][name];v=load_dataset(name)[0];X=desc[np.array(raw['feature_indices'])];Z=np.load(OUT/(name+'-chemfm.npy')).astype(np.float64);y=v.y.to_numpy();g=np.array([scaff(Chem.MolFromSmiles(x))for x in v.smiles]);pool=np.flatnonzero(~np.isin(g,list(G)));rg=np.random.default_rng(SEED);uniq=np.unique(g[pool]);chunks=[pool[g[pool]==z]for z in uniq];rg.shuffle(chunks);chunks.sort(key=len,reverse=True);targets=np.array([.64,.16,.20])*len(pool);counts=np.zeros(3);bins=[[],[],[]]
  for chunk in chunks:
   i=int(np.argmax(targets-counts));bins[i].extend(chunk);counts[i]+=len(chunk)
  _,_,e=[np.array(sorted(x),dtype=int)for x in bins];assert len(e)==m['test']==deep['holdout_n'];p=X[e]@np.array(m['weights'])+m['bias'];q=Z[e]@np.array(deep['weights'])+deep['bias'];er=abs(p-y[e]);ec=abs(q-y[e]);delta=ec-er;assert abs(er.mean()-m['mae'])<1e-6;assert abs(ec.mean()-deep['mae'])<1e-4
  gg=np.unique(g[e]);row_n=[];row_delta=[];row_cov_delta=[];cov0=er<=m['q90'];cov1=ec<=deep['q90'];de=(cov1.astype(float)-cov0.astype(float));
  for k in gg:
   ids=np.flatnonzero(g[e]==k);row_n.append(len(ids));row_delta.append(delta[ids].sum());row_cov_delta.append(de[ids].sum())
  row_n=np.array(row_n);row_delta=np.array(row_delta);row_cov_delta=np.array(row_cov_delta);rng=np.random.default_rng(SEED+11);vbs=[];cbs=[]
  for i in range(2000):
   draw=rng.integers(0,len(gg),len(gg));den=row_n[draw].sum();vbs.append(row_delta[draw].sum()/den);cbs.append(row_cov_delta[draw].sum()/den)
  ci=np.quantile(vbs,[.025,.975]).tolist();cci=np.quantile(cbs,[.025,.975]).tolist()
  results[name]={'unit':m['unit'],'n':len(e),'scaffold_groups':len(gg),'largest_scaffold_group':int(row_n.max()),'rdkit_mae':float(er.mean()),'chemfm_mae':float(ec.mean()),'paired_mae_delta_chemfm_minus_rdkit':float(delta.mean()),'mae_delta_cluster_bootstrap_ci95':ci,'rdkit_coverage':float(cov0.mean()),'chemfm_coverage':float(cov1.mean()),'coverage_delta':float(de.mean()),'coverage_delta_cluster_bootstrap_ci95':cci,'rdkit_interval_half_width':m['q90'],'chemfm_interval_half_width':deep['q90'],'source_sha256':m['source_sha256'],'conclusion':'ChemFM lower' if ci[1]<0 else 'RDKit lower' if ci[0]>0 else 'Unresolved direction'}
  print(name,len(e),len(gg),round(delta.mean(),4),[round(z,4)for z in ci],results[name]['conclusion'],flush=True)
 (OUT/'paired-model-qualification.json').write_text(json.dumps({'scope':'Held-out rows from shared reference-scaffold-excluded train/cal/test partitions; paired absolute error difference ChemFM minus RDKit. 2000 whole-scaffold cluster bootstrap resamples, no test selection/tuning. Intervals conditional on these public benchmark populations.','assays':results},separators=(',',':')),encoding='utf8')
if __name__=='__main__':main()
