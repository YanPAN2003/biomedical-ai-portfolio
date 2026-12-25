"""Export all nine ChemFMv2 ridge heads with disjoint therapeutic reference scaffolds."""
import json,math,numpy as np
from benchmark import OUT,SEED,scaff,MODELS,load_dataset
from rdkit import Chem
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import Ridge
from rdkit import RDLogger
RDLogger.DisableLog('rdApp.*')
def main():
 refs=json.loads((OUT/'atlas-expanded.json').read_text(encoding='utf8'))['cases'];G={scaff(Chem.MolFromSmiles(c['canonical'])) for c in refs};F=np.load(OUT/'reference-drugs-expanded-chemfm.npy');assert F.shape==(25,640)
 out={}
 for name in MODELS:
  d,_,unit,hs=load_dataset(name);y=d.y.to_numpy();X=np.load(OUT/(name+'-chemfm.npy'));g=np.array([scaff(Chem.MolFromSmiles(x))for x in d.smiles]);exclude=np.isin(g,list(G));pool=np.flatnonzero(~exclude);rg=np.random.default_rng(SEED);uniq=np.unique(g[pool]);chunks=[pool[g[pool]==x]for x in uniq];rg.shuffle(chunks);chunks.sort(key=len,reverse=True);targets=np.array([.64,.16,.20])*len(pool);counts=np.zeros(3);bins=[[],[],[]]
  for chunk in chunks:
   i=int(np.argmax(targets-counts));bins[i].extend(chunk);counts[i]+=len(chunk)
  t,c,e=[np.array(sorted(v),dtype=int)for v in bins];assert not set(g[t])&G and not set(g[c])&G and not set(g[e])&G;assert not set(g[t])&set(g[c]) and not set(g[t])&set(g[e]) and not set(g[c])&set(g[e])
  q=make_pipeline(StandardScaler(),Ridge(alpha=30)).fit(X[t],y[t]);coef=q[1].coef_/q[0].scale_;bias=float(q[1].intercept_-q[0].mean_@coef);p=q.predict(X[e]);cp=q.predict(X[c]);rp=q.predict(F);ae=np.sort(abs(y[c]-cp));half=float(ae[min(len(ae)-1,math.ceil(.9*(len(ae)+1))-1)]);err=float(np.max(abs(X[e].astype(np.float64)@coef+bias-p)));assert err<.002,(name,err)
  indices=np.linspace(0,len(e)-1,min(12,len(e)),dtype=int);samples=[{'id':int(e[i]),'features':X[e[i]].astype(float).tolist(),'measured':float(y[e[i]]),'prediction':float(p[i])} for i in indices]
  refs_out={}
  for i,z in enumerate(refs):
   obs=d[d.smiles==z['canonical']];refs_out[z['id']]={'prediction':float(rp[i]),'observed':float(obs.y.iloc[0])if len(obs) else None}
  out[name]={'model':'ChemFMv2-20M 640-D frozen encoder / ridge head / '+name,'unit':unit,'weights':coef.astype(float).tolist(),'bias':bias,'dimension':len(coef),'training_n':len(t),'calibration_n':len(c),'holdout_n':len(e),'excluded_reference_rows':int(exclude.sum()),'source_sha256':hs,'mae':float(np.mean(abs(y[e]-p))),'q90':half,'coverage':float(np.mean(abs(y[e]-p)<=half)),'full_holdout_parity_max_abs':err,'samples':samples,'reference_results':refs_out}
  print(name,len(e),round(err,7),round(out[name]['mae'],4),round(out[name]['coverage'],4),flush=True)
 (OUT/'chemfm-nine-heads.json').write_text(json.dumps({'policy':'All 25 reference drug scaffolds excluded before fixed deterministic whole-scaffold partition. Heads use exact frozen ChemFMv2 embedding artifacts. Numerical parity measured on full holdout; browser includes 12 deterministic test samples per assay.','dimension':640,'heads':out},separators=(',',':')),encoding='utf8')
if __name__=='__main__':main()
