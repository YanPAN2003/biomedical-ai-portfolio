import json
from benchmark import OUT,load_dataset,scaff,split_groups
from rdkit import Chem
d,_,unit,sha=load_dataset('ESOL');g=[scaff(Chem.MolFromSmiles(s))for s in d.smiles];t,c,e=split_groups(g,'scaffold')
obj={'unit':unit,'source_sha256':sha,'rows':[{'smiles':s,'y':float(y)} for s,y in zip(d.smiles,d.y)],'train':t.tolist(),'calibration':c.tolist(),'test':e.tolist()}
(OUT/'browser-esol-input.json').write_text(json.dumps(obj,separators=(',',':')),encoding='utf8')
print(len(d),len(t),len(c),len(e))
