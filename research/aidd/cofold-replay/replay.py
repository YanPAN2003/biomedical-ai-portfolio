import pathlib,json,csv,gzip,hashlib,datetime,collections,math,sys
import numpy as np
from scipy.stats import wilcoxon,false_discovery_control
from scipy.spatial.distance import pdist
P=pathlib.Path(__file__).parent; D=pathlib.Path(sys.argv[2]) if len(sys.argv)>2 else P/'upstream/data'
R=pathlib.Path(sys.argv[1]); A=R/'docs/works/aidd'; PDB=pathlib.Path(sys.argv[3]) if len(sys.argv)>3 else P.parent/'atlas-data'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def read(n):return list(csv.DictReader(gzip.open(D/n,'rt') if n.endswith('.gz') else open(D/n,encoding='utf8')))
def metric(s,c):
    a,b=np.asarray(s,float),np.asarray(c,float); diff=b-a; rng=np.random.default_rng(20261225)
    ci=np.percentile(diff[rng.integers(len(diff),size=(2000,len(diff)))].mean(axis=1),[2.5,97.5])
    p=float(wilcoxon(a,b).pvalue) if np.any(diff) else 1.
    return {'n':len(a),'smiles':round(float(a.mean()*100),6),'ccd':round(float(b.mean()*100),6),'delta_pp':round(float(diff.mean()*100),6),'ci95_pp':[round(float(x*100),6) for x in ci],'p':p,'improved':int((diff>0).sum()),'unchanged':int((diff==0).sum()),'worsened':int((diff<0).sum())}
raw=read('pxr_cyp3a4_pose_rmsds.csv.gz')
assert len({(x['model'],x['target'],x['input'],x['seed'],x['structure'],x['sample']) for x in raw})==len(raw)
seeds=collections.defaultdict(list)
for x in raw:
    if x['status']=='ok' and x['ligand_rmsd']:
        val=float(x['ligand_rmsd'])
        if math.isfinite(val):seeds[(x['model'],x['target'],x['input'],x['structure'],x['seed'])].append(val)
mins={k:min(v) for k,v in seeds.items()}
models=('boltz2','af3','of3','obv0'); arms=[(m,i) for m in models for i in ('smiles','ccd')]+[('af3','ccd_genericnames')]; ss=['42','43','44','45','46']
targets={t:sorted({x['structure'] for x in raw if x['target']==t and all((m,t,i,x['structure'],s) in mins for m,i in arms for s in ss)}) for t in ('pxr','cyp3a4')}
assert {t:len(v) for t,v in targets.items()}=={'pxr':49,'cyp3a4':85}
dates={x['pdb'].upper():x['release'] for x in read('pdb_pxr_cyp3a4_release_dates.csv')}
cutoffs={'boltz2':'2023-06-01','af3':'2021-09-30','of3':'2021-09-30'}
res=[]
for th in (1,2,3):
    for t,structs in targets.items():
        for m in models:
            for cohort in ('all','before','after'):
                if cohort!='all' and m not in cutoffs:continue
                ids=[x for x in structs if cohort=='all' or ((dates[x.split('_')[1].upper()]<=cutoffs[m])==(cohort=='before'))]
                if not ids:continue
                s,c=[[sum(mins[m,t,i,x,k]<th for k in ss)/5 for x in ids] for i in ('smiles','ccd')]
                res.append(dict(model=m,target=t,cohort=cohort,threshold=th,**metric(s,c)))
main=[x for x in res if x['threshold']==2 and x['cohort']=='all']
for x,p in zip(main,false_discovery_control([x['p'] for x in main],method='bh')):x['p_bh']=float(p)
random=[]
for cohort,n in (('before','random_complexes_before_cutoff.csv'),('after','random_complexes_after_cutoff.csv')):
    rows=read(n); d=collections.defaultdict(list)
    for x in rows:
        if x['BiSyRMSD']:d[x['model'],x['pdb_id'],x['mode']].append(float(x['BiSyRMSD']))
    assert all(len(v)==5 for v in d.values())
    for m in ('boltz2','af3','of3'):
        ids=sorted({k[1] for k in d if k[0]==m and (m,k[1],'ccd') in d and (m,k[1],'smiles') in d})
        assert len(ids)==50
        for th in (1,2,3):
            s,c=[[int(min(d[m,x,i])<th) for x in ids] for i in ('smiles','ccd')]
            random.append(dict(model='obv0' if m=='of3' else m,target='random',cohort=cohort,threshold=th,**metric(s,c)))
names=read('names_effect_per_structure.csv')
name_rows=[]
for m,t in sorted({(x['model'],x['target']) for x in names}):
    for step in ('chemistry only','names on top of chemistry'):
        z=[x for x in names if x['model']==m and x['target']==t and x['step']==step]
        assert len(set(x['structure'] for x in z))==len(z)
        name_rows.append(dict(model=m,target=t,step=step,**metric([int(x['lower_hit']) for x in z],[int(x['upper_hit']) for x in z])))
# Geometric sanity check independently matched to original deposited PDB atom identity.
atlas=json.loads((A/'atlas.json').read_text(encoding='utf8'))
geometry=[]
for case in [x for x in atlas['cases'] if x['id'] in ('3HS4','3LN1','1HWK')]:
    pf=PDB/(case['id']+'.pdb')
    assert sha(pf)==case['pdb_sha256']
    native={}
    for line in pf.read_text().splitlines():
        if line.startswith('HETATM') and line[17:20].strip()==case['ligand_id'] and line[21:22]==case['chain'] and line[22:26].strip()==str(case['site']):
            name=line[12:16].strip()
            native.setdefault(name,[float(line[k:k+8]) for k in (30,38,46)])
    atoms=[x for x in case['atoms'] if x['e']!='H']; xyz=np.array([[x['x'],x['y'],x['z']] for x in atoms]); independent=np.array([native[x['name']] for x in atoms])
    assert np.allclose(xyz,independent,atol=1e-9)
    perm=np.random.default_rng(20261225).permutation(len(atoms)); inverse=np.argsort(perm); reordered=xyz[perm]; mapped=reordered[inverse]
    def rms(a,b):return float(np.sqrt(np.mean(np.sum((a-b)**2,axis=1))))
    geom={'pdb':case['id'],'drug':case['drug'],'drug_zh':case['drug_zh'],'ligand_ccd':case['ligand_id'],'source':case['source'],'pdb_sha256':sha(pf),'atoms':len(atoms),'coordinate_match_rmsd_A':rms(xyz,independent),'naive_row_order_rmsd_A':rms(xyz,reordered),'identity_mapped_rmsd_A':rms(xyz,mapped),'distance_multiset_max_delta_A':float(np.max(np.abs(np.sort(pdist(xyz))-np.sort(pdist(reordered))))),'coordinates':[{'name':x['name'],'element':x['e'],'xyz':[x['x'],x['y'],x['z']]} for x in atoms],'permutation':perm.tolist()}
    assert geom['identity_mapped_rmsd_A']==0 and geom['distance_multiset_max_delta_A']<1e-10 and geom['naive_row_order_rmsd_A']>0
    geometry.append(geom)
out={'schema':'atlas-cofolding-input-replay-v1','source':'https://github.com/OpenADMET/cofolding-ligand-input-study','source_revision':'f6a7a8e09438bb4b77e93ad6710da79008741ae0','source_article':'https://openadmet.ghost.io/if-you-give-a-cofolding-model-a-ccd-id/','article_date':'2026-11-18','boltz_paper':'https://www.nature.com/articles/s41592-026-03389-z','boltz_paper_date':'2026-12-21','boltz_official_evaluation':'https://github.com/jwohlwend/boltz/blob/main/docs/evaluation.md','source_files':{n:sha(D/n) for n in ('pxr_cyp3a4_pose_rmsds.csv.gz','pdb_pxr_cyp3a4_release_dates.csv','random_complexes_before_cutoff.csv','random_complexes_after_cutoff.csv','names_effect_per_structure.csv')},'replay_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'method':'Secondary replay from official processed pose RMSD tables, paired by structure and seed, best of five; strict RMSD < threshold. Complete common set across every arm and seed. Bootstrap CI: 2000 structure-level resamples with fixed seed, paired Wilcoxon; BH correction only across eight published primary all-cohort comparisons at 2 A. Geometry sanity check uses original experimental PDB bytes and deterministic row permutation, not model prediction.','source_counts':{'raw_target_pose_rows':len(raw),'failed_target_pose_rows':sum(x['status']!='ok' for x in raw),'complete_target_structures':{t:len(v) for t,v in targets.items()},'random_pose_rows':3000,'random_structures':100,'name_effect_rows':len(names)},'target_replay':res,'random_replay':random,'name_replay':name_rows,'geometry':geometry}
(pathlib.Path(sys.argv[4]) if len(sys.argv)>4 else P/'cofold-replay.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf8')
print('PRIMARY',[(x['model'],x['target'],round(x['smiles'],2),round(x['ccd'],2),round(x['p_bh'],4)) for x in main]);print('GEOMETRY',[(x['pdb'],x['atoms'],x['naive_row_order_rmsd_A'],x['identity_mapped_rmsd_A']) for x in geometry]);print('COUNTS',out['source_counts'])
