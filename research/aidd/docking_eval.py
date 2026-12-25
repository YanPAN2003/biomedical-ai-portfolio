"""Known imatinib co-crystal redocking using Vina 1.2.7 + Meeko, no novel molecule design."""
import pathlib,sys,json,subprocess,hashlib,re,math
import numpy as np
from rdkit import Chem
from rdkit.Chem import AllChem,rdMolAlign
from meeko import MoleculePreparation,PDBQTWriterLegacy,PDBQTMolecule,RDKitMolCreate
B=pathlib.Path(__file__).resolve().parent; D=B/'docking'; O=B/'output'
def hash(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def run(args):
    p=subprocess.run(args,cwd=D,capture_output=True,text=True,encoding='utf-8',errors='replace')
    if p.returncode!=0:raise RuntimeError(f'{args}\n{p.stdout}\n{p.stderr}')
    return p.stdout+'\n'+p.stderr
def atom(a):return {'e':a.GetSymbol()}
def coords(m,cid=0):
    c=m.GetConformer(cid)
    return [{'e':a.GetSymbol(),'x':float(c.GetAtomPosition(i).x),'y':float(c.GetAtomPosition(i).y),'z':float(c.GetAtomPosition(i).z)}for i,a in enumerate(m.GetAtoms())]
def main():
    tpl=Chem.SDMolSupplier(str(D/'STI_ideal.sdf'),removeHs=True)[0];assert tpl
    raw=Chem.MolFromPDBFile(str(D/'xray-imatinib.pdb'),sanitize=False,removeHs=True,proximityBonding=True)
    ref=AllChem.AssignBondOrdersFromTemplate(tpl,raw)
    assert Chem.MolToSmiles(ref)==Chem.MolToSmiles(tpl)
    # Fresh ligand is generated from chemical template independent of crystal geometry.
    mol=Chem.AddHs(Chem.Mol(tpl));mol.RemoveAllConformers();par=AllChem.ETKDGv3();par.randomSeed=20261225
    assert AllChem.EmbedMolecule(mol,par)==0
    AllChem.MMFFOptimizeMolecule(mol,mmffVariant='MMFF94s',maxIters=500)
    lig=MoleculePreparation().prepare(mol)[0];text,ok,err=PDBQTWriterLegacy.write_string(lig);assert ok,err
    (D/'ligand.pdbqt').write_text(text)
    rec=run([sys.executable,'-m','meeko.cli.mk_prepare_receptor','--read_pdb','1iep_protein.pdb','-o','rec','-p','-v','--box_enveloping','xray-imatinib.pdb','--padding','5'])
    (D/'prep.log').write_text(rec,encoding='utf-8')
    records=[]
    for seed in [20261225,20261226,20261227]:
        fn=f'pose-{seed}.pdbqt'
        log=run([str(D/'vina.exe'),'--ligand','ligand.pdbqt','--receptor','rec.pdbqt','--config','rec.box.txt','--seed',str(seed),'--cpu','4','--exhaustiveness','12','--num_modes','9','--out',fn])
        (D/f'vina-{seed}.log').write_text(log,encoding='utf-8')
        scores=[float(x)for x in re.findall(r'REMARK VINA RESULT:\s+([-\d.]+)',(D/fn).read_text())]
        pdbqt=PDBQTMolecule.from_file(str(D/fn),skip_typing=True)
        rd=RDKitMolCreate.from_pdbqt_mol(pdbqt)[0];rd=Chem.RemoveHs(rd)
        assert rd.GetNumAtoms()==ref.GetNumAtoms(),(rd.GetNumAtoms(),ref.GetNumAtoms())
        assert len(scores)==rd.GetNumConformers(),(len(scores),rd.GetNumConformers())
        for j,sc in enumerate(scores):
            # No alignment permitted: calculate symmetry-aware RMSD in receptor frame.
            rms=float(rdMolAlign.CalcRMS(rd,ref,prbId=j,refId=0))
            records.append({'seed':seed,'rank':j+1,'score':sc,'rmsd_no_alignment':round(rms,5),'atoms':coords(rd,j),'bonds':[(x.GetBeginAtomIdx(),x.GetEndAtomIdx())for x in rd.GetBonds()]})
        print(seed,'top',scores[0],records[-len(scores)]['rmsd_no_alignment'],'best',min(v['rmsd_no_alignment'] for v in records if v['seed']==seed),flush=True)
    def xyz(l):return [float(l[30:38]),float(l[38:46]),float(l[46:54])]
    protein=[]
    cc=np.array([[v['x'],v['y'],v['z']]for v in coords(ref)])
    for l in (D/'1iep_protein.pdb').read_text().splitlines():
        if l.startswith('ATOM  ') and l[16] in ' A' and l[76:78].strip() not in ('H','D'):
            v=np.array(xyz(l))
            if np.linalg.norm(cc-v,axis=1).min()<=6:
                protein.append({'res':l[17:20].strip()+l[22:26].strip(),'name':l[12:16].strip(),'e':l[76:78].strip(),'x':float(v[0]),'y':float(v[1]),'z':float(v[2])})
    out={'pdb':'1IEP','ligand':'Imatinib (STI)','method':'AutoDock Vina 1.2.7, rigid receptor; ETKDGv3 independent ligand geometry, Meeko 0.9.0; neutral RCSB template','seeds':[20261225,20261226,20261227],'exhaustiveness':12,'num_modes_requested':9,'crystal_atoms':coords(ref),'crystal_bonds':[(v.GetBeginAtomIdx(),v.GetEndAtomIdx())for v in ref.GetBonds()],'pocket_atoms':protein,'poses':records,'ligand_hash':hash(D/'STI_ideal.sdf'),'receptor_hash':hash(D/'1iep_protein.pdb'),'reference_hash':hash(D/'xray-imatinib.pdb'),'vina_hash':hash(D/'vina.exe'),'tutorial_commit':(D/'tutorial-revision.txt').read_text(encoding='utf-8-sig').strip()}
    (O/'docking.json').write_text(json.dumps(out,separators=(',',':')),encoding='utf-8')
if __name__=='__main__':main()
