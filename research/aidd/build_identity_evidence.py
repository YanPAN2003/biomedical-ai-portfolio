from pathlib import Path
import json,hashlib
from rdkit import Chem,rdBase,RDLogger
RDLogger.DisableLog('rdApp.*')
R=Path(__file__).resolve().parents[2]
D=R/'docs/works/aidd'
def read(n):return json.loads((D/n).read_text(encoding='utf8'))
def identity(s):
    m=Chem.MolFromSmiles(s)
    if m is None: return None
    return {'canonical':Chem.MolToSmiles(m,isomericSmiles=True),'inchi_key':Chem.MolToInchiKey(m)}
def compare(a,b):
    if b is None:return 'invalid'
    if a['canonical']==b['canonical']:return 'exact'
    if a['inchi_key']==b['inchi_key']:return 'normalized'
    if a['inchi_key'].split('-')[0]==b['inchi_key'].split('-')[0]:return 'layer-review'
    return 'different'
a=read('atlas.json')['cases'];d=read('reference_dossiers.json')['dossiers'];q=read('structure-publications.json')['records'];cases=[];fixtures=[]
assert len(a)==25
for i,c in enumerate(a):
    key=c['id'];m=Chem.MolFromSmiles(c['canonical']); assert m
    x=identity(c['canonical']);assert x
    ob=[{'assay':k,'source_unit':v['unit'],'observed':v['observed'],'models':{name:{f:mm[f] for f in ['prediction','lo','hi']} for name,mm in v['models'].items()}} for k,v in d[key]['assays'].items() if v['observed'] is not None]
    cases.append({'pdb':key,'drug':c['drug'],'drug_zh':c['drug_zh'],'gene':c['gene'],'canonical':x['canonical'],'inchi_key':x['inchi_key'],'pdb_source':c['source'],'ccd_id':c['ligand_id'],'pdb_sha256':c['pdb_sha256'],'sdf_sha256':c['sdf_sha256'],'publication_doi':q[key]['doi'],'observations':ob})
    trials=[('same_representation',x['canonical'])]
    for j,s in enumerate(Chem.MolToRandomSmilesVect(m,2,randomSeed=20261225+i)):trials.append(('alternate_traversal_'+str(j+1),s))
    noniso=Chem.MolToSmiles(m,isomericSmiles=False)
    if noniso!=x['canonical'] and compare(x,identity(noniso))!='exact':trials.append(('stereo_metadata_removed',noniso))
    trials.append(('different_known_reference',a[(i+1)%len(a)]['canonical']))
    trials.append(('malformed_syntax','C1CC'))
    for typ,s in trials:fixtures.append({'reference':key,'kind':typ,'input':s,'expected':compare(x,identity(s))})
out={'scope':'Independent ATLAS molecular identity and measured evidence fixtures inspired by MedChemBench structure correctness and evidence linkage; not the official benchmark, not LLM performance. Alternate strings represent the same pre-existing known molecule; other inputs are existing reference compounds or malformed syntax. No proposed compounds.','reference':'https://openai.com/index/introducing-medchembench/','reference_date':'2026-11-20','rdkit_version':rdBase.rdkitVersion,'cases':cases,'fixtures':fixtures,'source_sha256':{n:hashlib.sha256((D/n).read_bytes()).hexdigest() for n in ['atlas.json','reference_dossiers.json','structure-publications.json']}}
assert sum(len(c['observations']) for c in cases)==41
assert len(fixtures)>=125
(D/'identity-evidence.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')),encoding='utf8')
from collections import Counter
print(len(cases),'references',len(fixtures),'fixtures',Counter(x['expected'] for x in fixtures))
