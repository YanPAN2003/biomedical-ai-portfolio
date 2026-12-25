from benchmark import OUT,load_dataset,scaff,split_groups,MODELS
from rdkit import Chem
import json
rows={}; unique={}
for name in MODELS:
 try:
  d,_,unit,sha=load_dataset(name);g=[scaff(Chem.MolFromSmiles(s))for s in d.smiles];t,c,e=split_groups(g,'scaffold');idx=[]
  for s in d.smiles:
   if s not in unique:unique[s]=len(unique)
   idx.append(unique[s])
  rows[name]={'unit':unit,'source_sha256':sha,'feature_indices':idx,'y':d.y.tolist(),'train':t.tolist(),'calibration':c.tolist(),'test':e.tolist()};print(name,len(d),len(t),len(c),len(e),flush=True)
 except Exception as ex:print('FAILED',name,str(ex),flush=True)
(OUT/'browser-adme-input.json').write_text(json.dumps({'smiles':list(unique),'assays':rows},separators=(',',':')),encoding='utf8');print('unique',len(unique))
