"""Assemble public evidence and audit exact held-out predictions before publishing."""
import json,pathlib,hashlib,math,sys,platform,importlib.metadata as im
import numpy as np
B=pathlib.Path(__file__).resolve().parent;O=B/'output';W=B/'site';DATA=B/'data'
def load(n):return json.loads((O/n).read_text(encoding='utf-8'))
def put(n,v): (W/n).write_text(json.dumps(v,ensure_ascii=False,allow_nan=False,separators=(',',':')),encoding='utf-8')
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def finite_json(obj):
    if isinstance(obj,dict):return {k:finite_json(v) for k,v in obj.items()}
    if isinstance(obj,list):return [finite_json(v) for v in obj]
    if isinstance(obj,float) and not math.isfinite(obj):return None
    return obj
def main():
    W.mkdir(exist_ok=True);r=load('results.json');k=load('kermt.json');l=load('lora.json');m=load('multitask-complete.json')
    r.pop('pdb',None)
    for a,split in k['assays'].items():
      for typ,ev in split.items():
        fields={x:y for x,y in ev.items() if x!='prediction'};r['assays'][a]['splits'][typ]['models']['KERMT v2 ridge']=fields
        if typ=='scaffold':
          for p in r['assays'][a]['test_points']:p['pred']['KERMT v2 ridge']=ev['prediction'][str(p['id'])]
    for a,v in l.items():
        nums={x:v[x] for x in ('mae','rmse','r2','spearman','q90','coverage','low_similarity_n','low_similarity_mae','high_similarity_mae')}
        r['assays'][a]['splits']['scaffold']['models']['ChemFMv2 LoRA']=nums
        for p in r['assays'][a]['test_points']:p['pred']['ChemFMv2 LoRA']=v['prediction'][str(p['id'])]
    assert len(r['assays'])==9
    audits=[]
    for task,info in r['assays'].items():
      split=info['splits']['scaffold'];rows=info['test_points'];assert len(rows)==split['test']
      assert len({p['id']for p in rows})==len(rows)
      assert sum(split[i]for i in ('train','cal','test'))==info['unique']
      for name,v in split['models'].items():
        preds=np.array([p['pred'][name] for p in rows]);y=np.array([p['y']for p in rows])
        err=abs(y-preds);gap=abs(err.mean()-v['mae'])
        assert gap<.001,(task,name,gap)
        audits.append({'task':task,'model':name,'n':len(rows),'mae_recompute_gap':float(gap)})
    assert m['measurement_count']==sum(a['unique']for a in r['assays'].values())
    assert m['global_scaffold_overlap']==0
    assert m['unique_molecules']<=m['measurement_count']
    gen=load('generation.json');baseline=load('generation-default-config.json');assert sum(v['samples'] for v in gen['temperatures'])==768
    assert sum(v['valid']for v in gen['temperatures'])==753 and sum(v['valid']for v in baseline['temperatures'])==0
    conf=load('conformers.json');assert len(conf['results'])==3 and all(v['count']==96 for v in conf['results'])
    dock=load('docking.json');assert len({p['seed']for p in dock['poses']})==3 and all(p['rmsd_no_alignment']<2 for p in dock['poses']if p['rank']==1)
    dep=load('deployment.json');api=load('service-tests.json');assert dep['passed'] and api['passed']==api['tests']==10
    ext=load('external.json');assert ext['ESOL→AqSolDB']['exact_overlap']==1099 and ext['AqSolDB→ESOL']['subsets']['scaffold-excluded']['n']==2
    active=load('active_learning.json');assert len(active['records'])==30 and active['repeats']==10
    put('results.json',finite_json(r));put('multitask.json',finite_json(m))
    for n in ['kermt.json','lora.json','conformers.json','scene.json','generation.json','generation-default-config.json','external.json','active_learning.json','deployment.json','service-tests.json','docking.json']:put(n,finite_json(load(n)))
    lookup={'ESOL':('esol.csv','https://raw.githubusercontent.com/deepchem/deepchem/master/datasets/delaney-processed.csv'),
      'FreeSolv':('freesolv.csv','https://deepchemdata.s3-us-west-1.amazonaws.com/datasets/SAMPL.csv'),
      'Lipophilicity':('lipo.csv','https://deepchemdata.s3-us-west-1.amazonaws.com/datasets/Lipophilicity.csv')}
    tdc={'Caco2':'caco2_wang','AqSolDB':'solubility_aqsoldb','PPBR':'ppbr_az','Microsome clearance':'clearance_microsome_az','Half-life':'half_life_obach'}
    for task,nm in tdc.items():
      h=json.loads((DATA/(nm+'-metadata.json')).read_text(encoding='utf-8'));f=next(v['rfilename']for v in h['siblings']if v['rfilename'].endswith('.csv'));lookup[task]=(nm+'.csv',f"https://huggingface.co/datasets/{h['id']}/resolve/{h['sha']}/{f}")
    lookup['Hepatocyte clearance']=('clearance_hepatocyte_az.csv','https://huggingface.co/datasets/maomlab/TDC/resolve/7d82a92813fba99932979fb293284d621764439b/single_instance_datasets/ADME/train-00000-of-00001.parquet')
    src={}
    for key,(filename,url) in lookup.items():
      info=r['assays'][key];actual=digest(DATA/filename);assert actual==info['sha256']
      src[key]={'filename':filename,'url':url,'sha256':actual,'raw_rows':info['raw'],'canonical_records':info['unique'],'units':info['unit'],'note':'Extracted Task=clearance_hepatocyte_az; original parquet hash recorded below.' if key=='Hepatocyte clearance' else 'Canonical isomeric SMILES; identical structures aggregate median label.'}
    versions={p:im.version(p) for p in ['rdkit','torch','transformers','numpy','pandas','scikit-learn','scipy','meeko','gemmi','onnx','onnxruntime','fastapi','httpx']}
    provenance={'date':'2026-12-25','python':sys.version,'platform':platform.platform(),'versions':versions,'split_seed':20261225,'datasets':src,'adme_parquet_sha256':digest(DATA/'ADME-maomlab.parquet'),'model':{'ChemFMv2':{'repo':'https://huggingface.co/ChemFM/ChemFMv2-20M','revision':r['model_revision'],'sha256':r['model_sha256']},'KERMT v2':{'repo':'https://huggingface.co/nvidia/NV-KERMT-70M-v2','revision':k['model_revision'],'sha256':k['checkpoint_sha256'],'source_commit':k['source_commit']}},'structure':{'3HS4':load('scene.json')['sha256'],'AZM_ideal':conf['template_sha256'],'1IEP':{'receptor':dock['receptor_hash'],'crystal':dock['reference_hash'],'template':dock['ligand_hash'],'Vina':dock['vina_hash'],'tutorial_commit':dock['tutorial_commit']}},'verification':{'metrics_recomputed':len(audits),'records':audits,'api_tests':api,'all_gates_passed':True},'generated_files':{}}
    for p in sorted(W.glob('*.json')):
      if p.name!='provenance.json':provenance['generated_files'][p.name]={'sha256':digest(p),'size':p.stat().st_size}
    put('provenance.json',provenance)
    print('PASS',len(audits),'scaffold model audits;',m['measurement_count'],'measured labels;',m['unique_molecules'],'global molecules;',len(dock['poses']),'docking poses')
if __name__=='__main__':main()
