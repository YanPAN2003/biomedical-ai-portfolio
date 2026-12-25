"""Reproducible public-data molecular property benchmark, pinned pretrained model."""
import os, json, hashlib, math, time, argparse, pathlib, warnings
import numpy as np, pandas as pd
from rdkit import Chem, RDLogger, rdBase
from rdkit.Chem import AllChem, Descriptors, rdMolDescriptors, Draw, rdFingerprintGenerator, QED
from rdkit.Chem.Scaffolds import MurckoScaffold
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
from sklearn.linear_model import Ridge
from sklearn.ensemble import ExtraTreesRegressor
from sklearn.model_selection import GroupShuffleSplit
from sklearn.metrics import mean_absolute_error, root_mean_squared_error, r2_score
from sklearn.decomposition import PCA
from sklearn.metrics.pairwise import cosine_similarity
from scipy.stats import spearmanr
RDLogger.DisableLog('rdApp.*')
BASE=pathlib.Path(__file__).resolve().parent
DATA=BASE/'data'; OUT=BASE/'output'; MODEL=BASE/'model'
OUT.mkdir(exist_ok=True)
SEED=20261225
MODELS={'ESOL':('esol.csv','measured log solubility in mols per litre','log mol/L'),
        'FreeSolv':('freesolv.csv','expt','kcal/mol'),
        'Lipophilicity':('lipo.csv','exp','logD'),
        'Caco2':('caco2_wang.csv','Y','log10(cm/s)'),
        'AqSolDB':('solubility_aqsoldb.csv','Y','log mol/L'),
        'PPBR':('ppbr_az.csv','Y','% bound'),
        'Microsome clearance':('clearance_microsome_az.csv','Y','µL/min/mg'),
        'Hepatocyte clearance':('clearance_hepatocyte_az.csv','Y','µL/min/10^6 cells'),
        'Half-life':('half_life_obach.csv','Y','hours')}
def sha(path): return hashlib.sha256(path.read_bytes()).hexdigest()
def load_dataset(key):
    f,y,units=MODELS[key]; p=DATA/f; raw=pd.read_csv(p); raw=raw.rename(columns={'SMILES':'smiles'})
    items=[]
    for _,r in raw.iterrows():
        m=Chem.MolFromSmiles(str(r['smiles']).strip())
        if m is not None and np.isfinite(float(r[y])): items.append((Chem.MolToSmiles(m,isomericSmiles=True),float(r[y])))
    d=pd.DataFrame(items,columns=['smiles','y']).groupby('smiles',sort=True,as_index=False).agg(y=('y','median'))
    return d,len(raw),units,sha(p)
fpb=rdFingerprintGenerator.GetMorganGenerator(radius=2,fpSize=1024)
def desc(m):
    return [Descriptors.MolWt(m),Descriptors.MolLogP(m),Descriptors.TPSA(m),rdMolDescriptors.CalcNumHBD(m),
      rdMolDescriptors.CalcNumHBA(m),rdMolDescriptors.CalcNumRotatableBonds(m),rdMolDescriptors.CalcNumRings(m),
      rdMolDescriptors.CalcFractionCSP3(m),rdMolDescriptors.CalcNumAromaticRings(m),m.GetNumHeavyAtoms(),QED.qed(m)]
def scaff(m):
    s=MurckoScaffold.MurckoScaffoldSmiles(mol=m,includeChirality=False)
    # Group all acyclic molecules together to avoid declaring distinct empty frameworks.
    return s or '[acyclic]'
def split_groups(groups,kind):
    z=np.arange(len(groups)); g=np.array(groups if kind=='scaffold' else z)
    tr,te=next(GroupShuffleSplit(n_splits=1,test_size=.18,random_state=SEED).split(z,groups=g))
    a,b=next(GroupShuffleSplit(n_splits=1,test_size=.20,random_state=SEED+1).split(tr,groups=g[tr]))
    t,c=tr[a],tr[b]
    assert not(set(g[t])&set(g[c]) or set(g[c])&set(g[te]) or set(g[t])&set(g[te]))
    return t,c,te
def chemfm(smiles,key):
    import torch
    from transformers import AutoConfig,AutoModel,AutoTokenizer
    cache=OUT/f'{key}-chemfm.npy'
    if cache.exists():
        arr=np.load(cache); assert len(arr)==len(smiles); return arr
    torch.set_num_threads(min(6,os.cpu_count() or 2))
    model=AutoModel.from_config(AutoConfig.from_pretrained(MODEL,local_files_only=True))
    weights=torch.load(MODEL/'pytorch_model.bin',weights_only=True,map_location='cpu')
    state={k.removeprefix('model.'):v for k,v in weights.items() if k.startswith('model.')}
    # Old Llama checkpoints store deterministic rotary frequencies per layer; modern HF recomputes them.
    for k in list(state):
        if k.endswith('.rotary_emb.inv_freq'):
            expected=1.0/(10000.0**(torch.arange(0,64,2,dtype=torch.float32)/64))
            assert torch.allclose(state[k].float(),expected,atol=1e-6,rtol=1e-5), k
            del state[k]
    result=model.load_state_dict(state,strict=False)
    if result.missing_keys or result.unexpected_keys: raise RuntimeError(str(result))
    model.eval()
    tok=AutoTokenizer.from_pretrained(MODEL,local_files_only=True)
    if tok.pad_token is None: tok.pad_token=tok.eos_token
    dev='cuda' if torch.cuda.is_available() else 'cpu'; model.to(dev)
    allv=[]
    with torch.inference_mode():
      for start in range(0,len(smiles),48):
        inputs=tok(list(smiles[start:start+48]),return_tensors='pt',padding=True,truncation=True,max_length=192).to(dev)
        h=model(**inputs).last_hidden_state
        mask=inputs.attention_mask.unsqueeze(-1)
        v=(h*mask).sum(1)/mask.sum(1).clamp(min=1)
        allv.append(v.float().cpu().numpy())
        if start%480==0: print(key,'ChemFM',start,'/',len(smiles),flush=True)
    arr=np.concatenate(allv); assert np.isfinite(arr).all(); np.save(cache,arr); return arr
def tanimoto_max(X,t):
    x=X.astype(np.float32); y=x[t]; out=[]
    for a in np.array_split(x,max(1,len(x)//128)):
        i=a@y.T; u=a.sum(axis=1)[:,None]+y.sum(axis=1)[None,:]-i
        out.extend(np.max(i/np.maximum(u,1),axis=1))
    return np.array(out)
def run(key,foundation):
    d,raw,unit,filehash=load_dataset(key); smiles=d.smiles.tolist(); ys=d.y.values
    mols=[Chem.MolFromSmiles(s) for s in smiles]
    X=np.array([desc(m) for m in mols]); F=np.stack([fpb.GetFingerprintAsNumPy(m) for m in mols]); groups=[scaff(m) for m in mols]
    views={'Descriptor ridge':X,'Morgan ExtraTrees':np.column_stack([F,X])}
    if foundation:
        E=chemfm(smiles,key)
        views['ChemFMv2 ridge']=E
        views['Fusion ridge']=np.column_stack([E,X])
    else: E=F
    results={}; rows=[]
    for kind in ['random','scaffold']:
        t,c,e=split_groups(groups,kind); yp={}; stats={}
        sim=tanimoto_max(F,t)
        for name,v in views.items():
            if name=='Morgan ExtraTrees': model=ExtraTreesRegressor(n_estimators=160,min_samples_leaf=2,max_features=.5,n_jobs=4,random_state=SEED)
            else: model=make_pipeline(StandardScaler(),Ridge(alpha=30))
            model.fit(v[t],ys[t]); pc=model.predict(v[c]); pe=model.predict(v[e]); yp[name]=pe
            ae=np.sort(np.abs(ys[c]-pc)); k=min(len(ae)-1,math.ceil(.9*(len(ae)+1))-1); q=float(ae[k])
            err=np.abs(ys[e]-pe); low=sim[e]<.45; high=sim[e]>=.45
            stats[name]={'mae':float(err.mean()),'rmse':float(root_mean_squared_error(ys[e],pe)),'r2':float(r2_score(ys[e],pe)),'spearman':float(spearmanr(ys[e],pe).statistic),'q90':q,'coverage':float((err<=q).mean()),'low_similarity_n':int(low.sum()),'low_similarity_mae':float(err[low].mean()) if low.any() else None,'high_similarity_mae':float(err[high].mean()) if high.any() else None}
        results[kind]={'train':len(t),'cal':len(c),'test':len(e),'train_scaffolds':len(set(np.array(groups)[t])),'test_scaffolds':len(set(np.array(groups)[e])),'models':stats}
        if kind=='scaffold':
            # Fit visual projection on training only, then project the independent test set.
            pc=PCA(n_components=2,random_state=SEED).fit(E[t]); co=pc.transform(E)
            center=co.mean(axis=0); scale=co.std(axis=0)+1e-8; co=(co-center)/scale
            for i,j in enumerate(e):
                rows.append({'id':int(j),'x':round(float(co[j,0]),4),'z':round(float(co[j,1]),4),'y':round(float(ys[j]),4),'similarity':round(float(sim[j]),4),'pred':{n:round(float(p[i]),4) for n,p in yp.items()}})
    return {'raw':raw,'unique':len(smiles),'scaffolds':len(set(groups)),'unit':unit,'sha256':filehash,'splits':results,'test_points':rows,'projection':'ChemFMv2 mean-pooled features' if foundation else 'Morgan fingerprints'}
def pdb_scene():
    lines=(DATA/'3hs4.pdb').read_text().splitlines()
    def atom(line):
        return {'name':line[12:16].strip(),'res':line[17:20].strip()+line[22:26].strip(),'chain':line[21],
          'e':line[76:78].strip(),'x':float(line[30:38]),'y':float(line[38:46]),'z':float(line[46:54])}
    ligand=[atom(l) for l in lines if l.startswith('HETATM') and l[17:20]=='AZM' and l[21]=='A' and l[16] in ' A' and l[76:78].strip() not in ('H','D')]
    protein=[atom(l) for l in lines if l.startswith('ATOM  ') and l[21]=='A' and l[16] in ' A' and l[76:78].strip() not in ('H','D')]
    zinc=[atom(l) for l in lines if l.startswith('HETATM') and l[17:20].strip()=='ZN' and l[21]=='A']
    def p(a): return [a['x'],a['y'],a['z']]
    L=np.array([p(a) for a in ligand]); contacts=[]
    for a in protein:
        ds=np.linalg.norm(L-np.array(p(a)),axis=1); j=int(np.argmin(ds))
        if ds[j]<=4.0: contacts.append({'protein':a,'ligand_index':j,'distance':round(float(ds[j]),3)})
    contacts=sorted(contacts,key=lambda v:v['distance'])
    pocket=[a for a in protein if np.min(np.linalg.norm(L-np.array(p(a)),axis=1))<=6.0]
    ca=[a for a in protein if a['name']=='CA']; bonds=[]
    # Derive ligand connectivity from PDB CONECT serial references.
    liglines=[l for l in lines if l.startswith('HETATM') and l[17:20]=='AZM' and l[21]=='A' and l[16] in ' A' and l[76:78].strip() not in ('H','D')]
    serial={int(l[6:11]):i for i,l in enumerate(liglines)}
    seen=set()
    for l in lines:
        if l.startswith('CONECT'):
            nums=[int(l[i:i+5]) for i in range(6,len(l),5) if l[i:i+5].strip().isdigit()]
            if nums and nums[0] in serial:
                for q in nums[1:]:
                    if q in serial: seen.add(tuple(sorted((serial[nums[0]],serial[q]))))
    return {'pdb':'3HS4','ligand':'Acetazolamide (AZM)','ca':ca,'ligand_atoms':ligand,'bonds':sorted(seen),'zinc':zinc,'pocket':pocket,'contacts':contacts,'sha256':sha(DATA/'3hs4.pdb')}
def main():
    ap=argparse.ArgumentParser(); ap.add_argument('--baseline-only',action='store_true'); ap.add_argument('--datasets',nargs='+',default=list(MODELS)); a=ap.parse_args()
    begin=time.time(); result={'seed':SEED,'foundation':not a.baseline_only,'model_revision':'c4010709f9626a823fca15820f6798e6ce8ad61d' if not a.baseline_only else None,'rdkit':rdBase.rdkitVersion,'assays':{},'pdb':pdb_scene()}
    if not a.baseline_only and (OUT/'results.json').exists():
        previous=json.loads((OUT/'results.json').read_text(encoding='utf-8'))
        if previous.get('foundation'): result['assays'].update(previous['assays'])
    for k in a.datasets:
        if not (DATA/MODELS[k][0]).exists(): print('DATA UNAVAILABLE',k,flush=True); continue
        print('START',k,flush=True); result['assays'][k]=run(k,not a.baseline_only)
        (OUT/'results.json').write_text(json.dumps(result,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
    result['elapsed_seconds']=round(time.time()-begin,2)
    if not a.baseline_only: result['model_sha256']=sha(MODEL/'pytorch_model.bin')
    (OUT/'results.json').write_text(json.dumps(result,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
    print('DONE',result['elapsed_seconds'],flush=True)
if __name__=='__main__': main()
