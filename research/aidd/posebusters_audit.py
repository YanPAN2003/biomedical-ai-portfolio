"""PoseBusters physical-validity audit of the existing imatinib redocking, not new docking."""
import pathlib,json,math,numpy as np
from rdkit import Chem
from rdkit.Chem import AllChem
from meeko import PDBQTMolecule,RDKitMolCreate
from posebusters import PoseBusters,__version__
B=pathlib.Path(__file__).resolve().parent;D=B/'docking';O=B/'output'
def main():
 tpl=Chem.SDMolSupplier(str(D/'STI_ideal.sdf'),removeHs=True)[0];raw=Chem.MolFromPDBFile(str(D/'xray-imatinib.pdb'),sanitize=False,removeHs=True,proximityBonding=True);ref=AllChem.AssignBondOrdersFromTemplate(tpl,raw);assert Chem.MolToSmiles(ref)==Chem.MolToSmiles(tpl)
 b=PoseBusters(config='redock',max_workers=0);known=json.loads((O/'docking.json').read_text());lookup={(x['seed'],x['rank']):x for x in known['poses']}
 out=[]
 def evaluate(m,key,external=None):
  df=b.bust(mol_pred=m,mol_true=ref,mol_cond=D/'1iep_protein.pdb',full_report=False);assert len(df)==1
  row=df.iloc[0].to_dict();v={}
  for k,x in row.items():
   if isinstance(x,(bool,np.bool_)):v[str(k)]=bool(x)
   elif isinstance(x,(int,float,np.integer,np.floating)):v[str(k)]=float(x) if math.isfinite(float(x)) else None
   elif isinstance(x,str):v[str(k)]=x
   else:v[str(k)]=None
  bools={k:x for k,x in v.items() if isinstance(x,bool)}
  record={'id':key,'checks':bools,'metrics':{k:x for k,x in v.items()if not isinstance(x,bool)},'valid_checks':sum(bools.values()),'boolean_checks':len(bools),'all_boolean_checks_passed':all(bools.values()),'docking_record':external}
  print(key,record['valid_checks'],record['boolean_checks'],[k for k,x in bools.items() if not x],flush=True);return record
 out.append(evaluate(ref,'experimental_reference'))
 for seed in known['seeds']:
  rd=RDKitMolCreate.from_pdbqt_mol(PDBQTMolecule.from_file(str(D/f'pose-{seed}.pdbqt'),skip_typing=True))[0];rd=Chem.RemoveHs(rd)
  for j in range(rd.GetNumConformers()):
   m=Chem.Mol(rd);cf=Chem.Conformer(rd.GetConformer(j));m.RemoveAllConformers();m.AddConformer(cf,assignId=True);v=lookup[seed,j+1]
   out.append(evaluate(m,str(seed)+'-'+str(j+1),{'seed':seed,'rank':j+1,'score':v['score'],'rmsd_no_alignment_A':v['rmsd_no_alignment']}))
 (O/'posebusters-audit.json').write_text(json.dumps({'version':__version__,'configuration':'redock','scope':'Physical validity and identity checks on already calculated public imatinib redocking poses, with experimental reference as comparator. Geometric checks do not establish affinity or therapeutic activity.','source':'https://posebusters.readthedocs.io/','records':out},separators=(',',':')),encoding='utf8')
 print('audited',len(out)-1,'poses plus experimental comparator')
if __name__=='__main__':main()
