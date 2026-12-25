"""Use NVIDIA's tagged KERMT v2 graph encoder on the RDKit CPU path."""
import pathlib, sys, argparse, hashlib, json, os, time, importlib, subprocess
import numpy as np, torch
from argparse import Namespace
from benchmark import BASE,OUT,MODELS,load_dataset,fpb,scaff,split_groups,tanimoto_max,SEED
from rdkit import Chem
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import Ridge
from sklearn.metrics import root_mean_squared_error,r2_score
from scipy.stats import spearmanr
from math import ceil
SOURCE=BASE/'kermt-source'; CHECK=BASE/'kermt-model'/'kermt.pt'
def prepare():
    # The official code includes a real RDKit fallback, but imports optional
    # GPU-oriented cuik module eagerly. Make imports optional, failing if called.
    for rel in ['kermt/data/molgraph.py','kermt/util/features.py','kermt/util/_cuik_compat.py']:
        p=SOURCE/rel; s=subprocess.check_output(['git','-C',str(SOURCE),'show','HEAD:'+rel]).decode('utf-8')
        if 'try:\n    import cuik_molmaker' not in s:
            s=s.replace('import cuik_molmaker\n','try:\n    import cuik_molmaker\nexcept ImportError:\n    cuik_molmaker = None\n',1)
        if rel.endswith('molgraph.py'):
            s=s.replace('from cuik_molmaker.mol_features import MoleculeFeaturizer','try:\n    from cuik_molmaker.mol_features import MoleculeFeaturizer\nexcept ImportError:\n    MoleculeFeaturizer = None')
            if 'try:\n    from descriptastorus' not in s:
                s=s.replace('from descriptastorus.descriptors import rdDescriptors, rdNormalizedDescriptors','try:\n    from descriptastorus.descriptors import rdDescriptors, rdNormalizedDescriptors\nexcept ImportError:\n    rdDescriptors = rdNormalizedDescriptors = None')
        if rel.endswith('_cuik_compat.py') and 'cuik_molmaker is None' not in s:
            s=s.replace('    fn = getattr(cuik_molmaker, new_name, None)','    if cuik_molmaker is None:\n        def missing(*args, **kwargs):\n            raise RuntimeError("cuik_molmaker accelerator is unavailable; use RDKit path")\n        return missing\n    fn = getattr(cuik_molmaker, new_name, None)',1)
        p.write_text(s,encoding='utf-8')
    sys.path.insert(0,str(SOURCE))
def load():
    from kermt.model.models import KERMTEmbedding
    from kermt.model.layers import Readout
    unsafe=torch.serialization.get_unsafe_globals_in_checkpoint(CHECK)
    print('Checkpoint non-default globals:',unsafe,flush=True)
    assert all(x=='argparse.Namespace' for x in unsafe),unsafe
    with torch.serialization.safe_globals([Namespace]):
        state=torch.load(CHECK,map_location='cpu',weights_only=True)
    args=state['args']
    if isinstance(args,dict):args=Namespace(**args)
    defaults={'hidden_size':800,'depth':6,'dropout':0.,'activation':'PReLU','bias':False,'undirected':False,'dense':False,'atom_message':False,'backbone':'gtrans','num_mt_block':1,'num_attn_head':4,'nencoders':3,'coord':15,'input_layer':'fc','no_attach_fea':False,'self_attention':False,'attn_hidden':4,'attn_out':8,'bond_drop_rate':0.,'no_cache':True}
    for k,v in defaults.items():
        if not hasattr(args,k):setattr(args,k,v)
    args.cuda=False;args.use_cuikmolmaker_featurization=False;args.embedding_output_type='both';args.no_cache=True
    net=KERMTEmbedding(args)
    state_dict={k.replace('grover','kermt').removeprefix('latent_dist.'):v for k,v in state['state_dict'].items()}
    w={k[len('kermt.'):]:v for k,v in state_dict.items() if k.startswith('kermt.')}
    assert w,'No encoder weights'
    result=net.load_state_dict(w,strict=False)
    # Only stateless readout zero buffers allowed. No missing trainable weights.
    missing_trainable=[k for k in result.missing_keys if k in dict(net.named_parameters())]
    assert not missing_trainable and not result.unexpected_keys,(missing_trainable,result.unexpected_keys)
    print('Strict trainable parameter match:',sum(p.numel() for p in net.parameters()),'keys',len(w),'buffer-only missing',result.missing_keys,flush=True)
    net.eval();readout=Readout(rtype='mean',hidden_size=args.hidden_size);readout.eval()
    return net,readout,args,{'loaded_keys':len(w),'encoder_parameters':sum(p.numel() for p in net.parameters()),'hidden_size':args.hidden_size,'buffer_only_missing':result.missing_keys}
def embeddings(net,readout,args,s,key):
    from kermt.data.molgraph import mol2graph
    cache=OUT/(key+'-kermt.npy')
    if cache.exists():
        E=np.load(cache);assert len(E)==len(s);return E
    arr=[]
    with torch.inference_mode():
        for i in range(0,len(s),16):
            batch=mol2graph(s[i:i+16],{},args).get_components()
            out=net(batch); a_scope,b_scope=batch[5:7]
            v=torch.stack([readout(out[ty],a_scope if ty.startswith('atom_') else b_scope) for ty in ['atom_from_atom','atom_from_bond','bond_from_atom','bond_from_bond']]).mean(0)
            arr.append(v.cpu().numpy())
            if i%160==0:print(key,'KERMT',i,'/',len(s),flush=True)
    E=np.concatenate(arr);assert E.shape==(len(s),args.hidden_size) and np.isfinite(E).all();np.save(cache,E); return E
def test_task(net,readout,args,key):
    d,_,unit,h=load_dataset(key);s=d.smiles.tolist();y=d.y.to_numpy();m=[Chem.MolFromSmiles(x) for x in s];groups=[scaff(x) for x in m];finger=np.stack([fpb.GetFingerprintAsNumPy(x) for x in m])
    E=embeddings(net,readout,args,s,key);out={}
    for kind in ['random','scaffold']:
        t,c,e=split_groups(groups,kind);sim=tanimoto_max(finger,t);reg=make_pipeline(StandardScaler(),Ridge(alpha=30));reg.fit(E[t],y[t]);pc=reg.predict(E[c]);pe=reg.predict(E[e]);err=abs(y[e]-pe);q=float(np.sort(abs(y[c]-pc))[min(len(c)-1,ceil(.9*(len(c)+1))-1)]);low=sim[e]<.45
        out[kind]={'mae':float(err.mean()),'rmse':float(root_mean_squared_error(y[e],pe)),'r2':float(r2_score(y[e],pe)),'spearman':float(spearmanr(y[e],pe).statistic),'q90':q,'coverage':float((err<=q).mean()),'low_similarity_n':int(low.sum()),'low_similarity_mae':float(err[low].mean()) if low.any() else None,'high_similarity_mae':float(err[~low].mean()) if (~low).any() else None,'prediction':{str(int(i)):round(float(v),4) for i,v in zip(e,pe)} if kind=='scaffold' else {}}
    return out
def main():
    p=argparse.ArgumentParser();p.add_argument('--datasets',nargs='+',default=['ESOL','FreeSolv','Caco2']);a=p.parse_args()
    torch.manual_seed(SEED);torch.set_num_threads(min(6,os.cpu_count() or 2));prepare();net,readout,args,meta=load()
    results={'source_commit':'e402473376ace30fa0092dad0578a88bf7f67287','model_revision':'7df5eb3179235fdea1e8124db73215da33d77dce','checkpoint_sha256':hashlib.sha256(CHECK.read_bytes()).hexdigest(),'metadata':meta,'assays':{}}
    for name in a.datasets:
        results['assays'][name]=test_task(net,readout,args,name)
        (OUT/'kermt.json').write_text(json.dumps(results,separators=(',',':')),encoding='utf-8')
        print('RESULT',name,results['assays'][name]['scaffold']['mae'],flush=True)
if __name__=='__main__':main()
