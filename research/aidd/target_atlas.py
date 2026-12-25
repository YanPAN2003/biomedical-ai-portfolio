"""ATLAS: six published co-crystals, 3D pharmacophores, known-molecule descriptors."""
import pathlib, json, hashlib, gzip
import numpy as np
from rdkit import Chem, RDConfig
from rdkit.Chem import AllChem, Descriptors, rdMolDescriptors, ChemicalFeatures, Draw, QED
from rdkit.Chem.Scaffolds import MurckoScaffold
from rdkit.Chem import rdFingerprintGenerator
from rdkit import DataStructs
BASE=pathlib.Path(__file__).resolve().parent; DATA=BASE/'atlas-data';OUT=BASE/'output'
CASES=[
 ('3HS4','AZM','Acetazolamide','乙酰唑胺','CA2','Carbonic anhydrase II','碳酸酐酶 II','Homo sapiens','Human','A','ion-dependent enzyme'),
 ('1IEP','STI','Imatinib','伊马替尼','ABL1','ABL1 tyrosine kinase','ABL1 酪氨酸激酶','Mus musculus','Mouse ABL kinase domain','A','protein kinase'),
 ('1X70','715','Sitagliptin','西格列汀','DPP4','Dipeptidyl peptidase IV','二肽基肽酶 IV','Homo sapiens','Human','A','protease'),
 ('1HWK','117','Atorvastatin','阿托伐他汀','HMGCR','HMG-CoA reductase','HMG-CoA 还原酶','Homo sapiens','Human','A','oxidoreductase'),
 ('1U72','MTX','Methotrexate','甲氨蝶呤','DHFR','Dihydrofolate reductase','二氢叶酸还原酶','Homo sapiens','Human','A','oxidoreductase'),
 ('3LN1','CEL','Celecoxib','塞来昔布','PTGS2','Cyclooxygenase-2','环氧合酶-2','Mus musculus','Mouse','A','oxidoreductase')
]
def source_bytes(pdb):
    p=DATA/f'{pdb}.pdb.gz'
    return gzip.decompress(p.read_bytes()) if p.exists() else (DATA/f'{pdb}.pdb').read_bytes()
def atom(line):
    return {'serial':int(line[6:11]),'name':line[12:16].strip(),'res':line[17:20].strip()+line[22:26].strip()+line[26].strip(),'chain':line[21],'e':line[76:78].strip().upper() or line[12:16].strip()[0],'x':float(line[30:38]),'y':float(line[38:46]),'z':float(line[46:54])}
def pos(a):return np.array([a['x'],a['y'],a['z']])
def round_a(a):
    return {k:round(v,3) if isinstance(v,float) else v for k,v in a.items() if k!='serial'}
def process(info,factory):
    pdb,lig,name,zh,gene,protein,proteinzh,species,species_short,pref,family=info
    raw=source_bytes(pdb);lines=raw.decode('ascii',errors='replace').splitlines()
    # Verify organism from source. 1IEP is often described as murine Abl; use source organism exactly.
    species_lines=[l.strip() for l in lines if l.startswith('SOURCE') and 'ORGANISM_SCIENTIFIC:' in l]
    template=Chem.SDMolSupplier(str(DATA/f'{lig}_ideal.sdf'),removeHs=True)[0]
    assert template is not None,(pdb,lig)
    records={}
    for line in lines:
        if line.startswith('HETATM') and line[17:20].strip()==lig and line[16] in ' A' and atom(line)['e'] not in ('H','D'):
            key=(line[21],line[22:26].strip()+line[26].strip())
            records.setdefault(key,[]).append(line)
    proteinatoms=[atom(l)for l in lines if l.startswith('ATOM  ')and l[16] in ' A' and atom(l)['e'] not in ('H','D')]
    assert records and proteinatoms,pdb
    # Prefer complete known crystallographic ligand, active Zn site 3HS4 A701.
    keys=sorted(records,key=lambda k:(k!=('A','701') if pdb=='3HS4' else k[0]!=pref,k))
    best=None
    for key in keys:
        ls=records[key]
        if len(ls)!=template.GetNumHeavyAtoms():continue
        serial={atom(l)['serial'] for l in ls}
        connects=[]
        for line in lines:
            if not line.startswith('CONECT'):continue
            try:ns=[int(line[i:i+5])for i in range(6,len(line),5) if line[i:i+5].strip().isdigit()]
            except:continue
            if ns and ns[0] in serial:
                q=[x for x in ns[1:] if x in serial]
                if q:connects.append("CONECT"+f"{ns[0]:5d}"+''.join(f'{x:5d}'for x in q))
        for nearby in (False,True):
            m=Chem.MolFromPDBBlock('\n'.join(ls+connects+['END']),sanitize=False,removeHs=True,proximityBonding=nearby)
            if not m:continue
            try:
                m=AllChem.AssignBondOrdersFromTemplate(template,m)
                if m.GetNumAtoms()==template.GetNumAtoms() and m.GetNumBonds()==template.GetNumBonds() and m.HasSubstructMatch(template,useChirality=False):
                    best=(key,ls,m);break
            except Exception:pass
        if best:break
    assert best,(pdb,'ligand mapping failed')
    key,ls,m=best
    atoms=[atom(l)for l in ls];assert len(atoms)==m.GetNumAtoms()
    # Confirm atom order preserved with coordinate-wise match.
    cf=m.GetConformer(); assert all(np.linalg.norm(pos(a)-np.array(cf.GetAtomPosition(i)))<.002 for i,a in enumerate(atoms))
    L=np.array([pos(a)for a in atoms]);centre=L.mean(0);P=np.array([pos(a)for a in proteinatoms])
    dist=np.linalg.norm(P[:,None]-L[None,:,:],axis=2);md=dist.min(axis=1);js=dist.argmin(axis=1)
    pocket=[];contacts=[];res={}
    for i,a in enumerate(proteinatoms):
        if md[i]<=5.5:pocket.append(round_a(a))
        if md[i]<=4.0:
            c={'a':round_a(a),'lig':int(js[i]),'distance':round(float(md[i]),3)}
            contacts.append(c)
            k=a['chain']+':'+a['res']
            if k not in res or res[k]['distance']>c['distance']:res[k]=c
    contacts.sort(key=lambda a:a['distance'])
    residues=sorted([{'label':k,'distance':v['distance'],'atom':v['a']['name'],'lig':atoms[v['lig']]['name']}for k,v in res.items()],key=lambda v:v['distance'])
    local_chains=set(a['chain']for a in pocket)
    ca=[round_a(a) for a in proteinatoms if a['name']=='CA' and (a['chain'] in local_chains or a['chain']==key[0])]
    features=[]
    for f in factory.GetFeaturesForMol(m):
        ids=list(f.GetAtomIds());xyz=L[ids].mean(axis=0)
        features.append({'family':f.GetFamily(),'atoms':ids,'x':round(float(xyz[0]),3),'y':round(float(xyz[1]),3),'z':round(float(xyz[2]),3)})
    b=[{'a':int(v.GetBeginAtomIdx()),'b':int(v.GetEndAtomIdx()),'order':float(v.GetBondTypeAsDouble())}for v in m.GetBonds()]
    mol2=Chem.Mol(template);AllChem.Compute2DCoords(mol2);c2=mol2.GetConformer();diagram={'atoms':[{'e':a.GetSymbol(),'charge':a.GetFormalCharge(),'x':round(c2.GetAtomPosition(i).x,4),'y':round(c2.GetAtomPosition(i).y,4)}for i,a in enumerate(mol2.GetAtoms())],'bonds':[{'a':v.GetBeginAtomIdx(),'b':v.GetEndAtomIdx(),'order':v.GetBondTypeAsDouble()}for v in mol2.GetBonds()]}
    props={'MW':round(Descriptors.MolWt(template),2),'LogP':round(Descriptors.MolLogP(template),2),'TPSA':round(rdMolDescriptors.CalcTPSA(template),2),'HBD':rdMolDescriptors.CalcNumHBD(template),'HBA':rdMolDescriptors.CalcNumHBA(template),'RotB':rdMolDescriptors.CalcNumRotatableBonds(template),'Rings':rdMolDescriptors.CalcNumRings(template),'QED':round(QED.qed(template),3)}
    metals=[round_a(atom(l)) for l in lines if l.startswith('HETATM') and atom(l)['e'] in ('ZN','MG','FE','MN','CA') and np.linalg.norm(pos(atom(l))-centre)<10]
    resolution=next((l[22:30].strip()for l in lines if l.startswith('REMARK   2 RESOLUTION.')),None)
    try:resolution=float(resolution.split()[0])
    except:resolution=None
    actual_species='; '.join(species_lines)
    print(pdb,lig,key,len(atoms),len(pocket),len(residues),len(features),resolution,actual_species,flush=True)
    return {'id':pdb,'ligand_id':lig,'drug':name,'drug_zh':zh,'gene':gene,'protein':protein,'protein_zh':proteinzh,'species':species,'organism_record':actual_species,'species_short':species_short,'family':family,'chain':key[0],'site':key[1],'instances':len(records),'resolution':resolution,'center':centre.tolist(),'atoms':[round_a(a)for a in atoms],'bonds':b,'ca':ca,'pocket':pocket,'contacts':contacts,'residues':residues,'features':features,'metals':metals,'descriptors':props,'diagram':diagram,'canonical':Chem.MolToSmiles(template),'scaffold':MurckoScaffold.MurckoScaffoldSmiles(mol=template,includeChirality=False)or '[acyclic]','pdb_sha256':hashlib.sha256(raw).hexdigest(),'sdf_sha256':hashlib.sha256((DATA/f'{lig}_ideal.sdf').read_bytes()).hexdigest(),'source':'https://www.rcsb.org/structure/'+pdb}
def main():
    factory=ChemicalFeatures.BuildFeatureFactory(str(pathlib.Path(RDConfig.RDDataDir)/'BaseFeatures.fdef'))
    cases=[process(c,factory)for c in CASES]
    # Verify target identities from PDB SOURCE: record exact scientific species, not guessed label.
    for c in cases:
      actual=c['organism_record'].upper()
      if 'MUS MUSCULUS' in actual and 'HOMO SAPIENS' not in actual:c['species']='Mus musculus';c['species_short']='Mouse'
      elif 'HOMO SAPIENS' in actual and 'MUS MUSCULUS' not in actual:c['species']='Homo sapiens';c['species_short']='Human'
    fp=rdFingerprintGenerator.GetMorganGenerator(radius=2,fpSize=1024)
    fps=[fp.GetFingerprint(Chem.MolFromSmiles(c['canonical']))for c in cases]
    sim=[[round(DataStructs.TanimotoSimilarity(a,b),4)for b in fps]for a in fps]
    result={'cases':cases,'similarity':sim,'method':'PDB experimental heavy atom coordinates; CCD ideal SDF topology; RDKit atom-order verified graph mapping and BaseFeatures; geometric contacts within 4.0 Å, pocket within 5.5 Å; ECFP4 Tanimoto. No activity ranking.'}
    (OUT/'atlas.json').write_text(json.dumps(result,ensure_ascii=False,separators=(',',':')),encoding='utf8')
if __name__=='__main__':main()
