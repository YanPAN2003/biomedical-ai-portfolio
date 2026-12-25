"""Short, reproducible physics-based protein trajectory on the 1UBQ public model."""
import pathlib,gzip,io,json,hashlib,random,time
import numpy as np
import openmm
from openmm import app,unit
B=pathlib.Path(__file__).parent;OUT=B/'output';p=B/'atlas-data'/'1UBQ.pdb.gz'
def fit(P,Q):
 p=P-P.mean(0);q=Q-Q.mean(0);U,S,V=np.linalg.svd(p.T@q);C=np.eye(3);C[-1,-1]=np.sign(np.linalg.det(U@V));R=U@C@V
 return p@R+Q.mean(0)
def main():
 random.seed(20261225);raw=gzip.decompress(p.read_bytes()); pdb=app.PDBFile(io.StringIO(raw.decode('ascii')))
 ff=app.ForceField('amber14-all.xml','implicit/obc2.xml');model=app.Modeller(pdb.topology,pdb.positions)
 model.deleteWater();model.addHydrogens(ff,pH=7.0)
 sys=ff.createSystem(model.topology,nonbondedMethod=app.NoCutoff,constraints=app.HBonds)
 integrator=openmm.LangevinMiddleIntegrator(300*unit.kelvin,1/unit.picosecond,.002*unit.picoseconds);integrator.setRandomNumberSeed(20261225)
 plat=openmm.Platform.getPlatformByName('CPU');sim=app.Simulation(model.topology,sys,integrator,plat,{'Threads':'4'})
 sim.context.setPositions(model.positions);sim.minimizeEnergy(maxIterations=200);sim.context.setVelocitiesToTemperature(300*unit.kelvin,20261225)
 ca=[a.index for a in model.topology.atoms()if a.name=='CA'];assert len(ca)==76
 res=[a.residue.name+str(a.residue.id)for a in model.topology.atoms()if a.name=='CA'];frames=[];start=None;begin=time.time()
 for idx in range(41):
  if idx:sim.step(25)
  s=sim.context.getState(getPositions=True,getEnergy=True); xyz=np.asarray(s.getPositions(asNumpy=True).value_in_unit(unit.angstrom))[ca]
  if start is None:start=xyz.copy()
  aligned=fit(xyz,start);rmsd=float(np.sqrt(np.mean(np.sum((aligned-start)**2,axis=1))));rg=float(np.sqrt(np.mean(np.sum((xyz-xyz.mean(0))**2,axis=1))))
  pe=float(s.getPotentialEnergy().value_in_unit(unit.kilojoule_per_mole));ke=float(s.getKineticEnergy().value_in_unit(unit.kilojoule_per_mole))
  frames.append({'step':idx*25,'time_ps':round(idx*25*.002,3),'rmsd':round(rmsd,5),'radius_gyration':round(rg,5),'potential_kj_mol':round(pe,4),'kinetic_kj_mol':round(ke,4),'ca':np.round(aligned,4).tolist()})
  if idx%10==0:print(idx,'RMSD',rmsd,'PE',pe,flush=True)
 assert all(np.isfinite(v['potential_kj_mol']) for v in frames)
 result={'pdb':'1UBQ','source':'https://www.rcsb.org/structure/1UBQ','source_sha256':hashlib.sha256(raw).hexdigest(),'organism':'Homo sapiens','model':'Ubiquitin / 76 residues','force_field':'Amber14 all-atom + OBC2 implicit solvent, NoCutoff, HBonds constraints','integrator':'LangevinMiddleIntegrator 300 K / 1 ps^-1 / 2 fs','steps':1000,'duration_ps':2.0,'frame_stride':25,'seed':20261225,'atom_count':model.topology.getNumAtoms(),'residues':res,'frames':frames,'scope':'Short molecular-dynamics engineering demonstration; C-alpha aligned to minimized frame for geometric playback, not convergence or binding free energy.','openmm':openmm.__version__,'elapsed_seconds':round(time.time()-begin,3)}
 (OUT/'md_trajectory.json').write_text(json.dumps(result,separators=(',',':')),encoding='utf8')
if __name__=='__main__':main()
