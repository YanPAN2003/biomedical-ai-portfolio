"""Generate conformers of an existing drug and compare to three real PDB instances."""
import pathlib, json, math, hashlib
import numpy as np
from rdkit import Chem
from rdkit.Chem import AllChem, rdMolAlign
B=pathlib.Path(__file__).resolve().parent
D=B/'data'; O=B/'output'
def main():
    scene=json.loads((O/'scene.json').read_text())
    template=Chem.SDMolSupplier(str(D/'AZM_ideal.sdf'),removeHs=True)[0]
    assert template is not None and template.GetNumAtoms()==13
    mol=Chem.AddHs(Chem.Mol(template))
    params=AllChem.ETKDGv3()
    params.randomSeed=20261225; params.numThreads=4; params.pruneRmsThresh=-1
    ids=list(AllChem.EmbedMultipleConfs(mol,numConfs=96,params=params))
    assert len(ids)>0
    mm=AllChem.MMFFOptimizeMoleculeConfs(mol,numThreads=4,maxIters=500,mmffVariant='MMFF94s')
    mh=Chem.RemoveHs(mol); records=[]
    # Make a PDB graph from each single residue with explicit bond connectivity.
    lines=(D/'3hs4.pdb').read_text().splitlines()
    for site in scene['sites']:
        num=site['id']
        lig=[l for l in lines if l.startswith('HETATM') and l[17:20]=='AZM' and l[21]=='A' and l[22:26].strip()==num and l[16] in ' A']
        serial={int(l[6:11]) for l in lig}
        conect=[]
        for l in lines:
            if l.startswith('CONECT'):
                v=[int(l[i:i+5]) for i in range(6,len(l),5) if l[i:i+5].strip().isdigit()]
                if v and v[0] in serial:
                    q=[x for x in v[1:] if x in serial]
                    if q:conect.append("CONECT"+f"{v[0]:5d}"+''.join(f'{x:5d}' for x in q))
        p=Chem.MolFromPDBBlock("\n".join(lig+conect+["END"]),sanitize=False,removeHs=True,proximityBonding=False)
        assert p and p.GetNumAtoms()==13
        ref=AllChem.AssignBondOrdersFromTemplate(template,p)
        assert Chem.MolToSmiles(ref)==Chem.MolToSmiles(template)
        pool=[]
        for i,c in enumerate(ids):
            copy=Chem.Mol(mh)
            rms=float(rdMolAlign.GetBestRMS(copy,ref,prbId=c,refId=0))
            pool.append({'id':int(c),'rmsd':round(rms,6),'energy':round(float(mm[i][1]),5),'converged':int(mm[i][0])==0})
        best=min(pool,key=lambda x:x['rmsd']); low=min(pool,key=lambda x:x['energy'])
        def coords(rec):
            mmc=Chem.Mol(mh)
            rdMolAlign.GetBestRMS(mmc,ref,prbId=rec['id'],refId=0)
            conf=mmc.GetConformer(rec['id'])
            return [{'e':a.GetSymbol(),'x':float(conf.GetAtomPosition(i).x),'y':float(conf.GetAtomPosition(i).y),'z':float(conf.GetAtomPosition(i).z)} for i,a in enumerate(mmc.GetAtoms())]
        rec={'site':num,'count':len(pool),'best_rmsd':best,'min_energy':low,'best_coords':coords(best),'minenergy_coords':coords(low),
             'bonds':[(v.GetBeginAtomIdx(),v.GetEndAtomIdx()) for v in mh.GetBonds()],
             'pool':pool,'rmsd_under_1':sum(x['rmsd']<=1 for x in pool),'rmsd_under_2':sum(x['rmsd']<=2 for x in pool)}
        records.append(rec)
        print(num,len(pool),best,low,flush=True)
    out={'template':'RCSB AZM_ideal.sdf','template_sha256':hashlib.sha256((D/'AZM_ideal.sdf').read_bytes()).hexdigest(),'method':'RDKit ETKDGv3 + MMFF94s geometry relaxation; symmetry-aware GetBestRMS','seed':20261225,'results':records}
    (O/'conformers.json').write_text(json.dumps(out,separators=(',',':')),encoding='utf-8')
if __name__=='__main__':main()
