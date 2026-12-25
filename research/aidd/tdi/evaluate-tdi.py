"""Retrospective fixed public TDI safety classification reliability audit.
No candidate scoring, weights, per-molecule predictions or test-based model tuning."""
import pathlib,sys,json,hashlib,datetime,math,collections
import numpy as np,pandas as pd,rdkit,sklearn
from rdkit import Chem,RDLogger
from rdkit.Chem import Descriptors,Crippen,Lipinski,rdMolDescriptors,rdFingerprintGenerator
from rdkit.Chem.Scaffolds import MurckoScaffold
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.metrics import average_precision_score,roc_auc_score,brier_score_loss,log_loss,matthews_corrcoef
from scipy.sparse import csr_matrix
RDLogger.DisableLog('rdApp.*')
P=pathlib.Path(sys.argv[1]) if len(sys.argv)>1 else pathlib.Path(__file__).parent
receipt=json.loads((P/'tdi-download-receipt.json').read_text(encoding='utf8'))
frames=[]
for f in receipt['files']:
    raw=(P/f['name']).read_bytes();assert hashlib.sha256(raw).hexdigest()==f['sha256']
    d=pd.read_csv(P/f['name']);assert len(d)==f['rows'];frames.append(d)
tr,te,blind=frames
assert te[['Molecule_Name','SMILES']].equals(blind[['Molecule_Name','SMILES']])
def encode(df):
    can=[];identity=[];groups=[];feat=[]
    for s in df.SMILES:
        m=Chem.MolFromSmiles(str(s))
        if m is None:can.append(None);identity.append(None);groups.append(None);feat.append([np.nan]*10);continue
        c=Chem.MolToSmiles(m,isomericSmiles=True);key=Chem.MolToInchiKey(m)
        can.append(c); identity.append(key.split('-')[0] if key else None);groups.append(MurckoScaffold.MurckoScaffoldSmiles(mol=m) or '<ACYCLIC>')
        feat.append([Descriptors.MolWt(m),Crippen.MolLogP(m),rdMolDescriptors.CalcTPSA(m),Lipinski.NumHDonors(m),Lipinski.NumHAcceptors(m),Lipinski.NumRotatableBonds(m),rdMolDescriptors.CalcNumRings(m),rdMolDescriptors.CalcFractionCSP3(m),m.GetNumHeavyAtoms(),Chem.GetFormalCharge(m)])
    return np.asarray(can,dtype=object),np.asarray(identity,dtype=object),np.asarray(groups,dtype=object),np.asarray(feat,float)
ct,it,gt,xt=encode(tr);cv,iv,gv,xv=encode(te)
validt=np.isfinite(xt).all(1)&(it!=None);validv=np.isfinite(xv).all(1)&(iv!=None)
overlap=set(it[validt])&set(iv[validv]);exact=set(ct[validt])&set(cv[validv]); eligible=validt&~np.isin(it,list(overlap))
def fingerprints(df):
    f=rdFingerprintGenerator.GetMorganGenerator(radius=2,fpSize=2048)
    return csr_matrix(np.array([f.GetFingerprintAsNumPy(Chem.MolFromSmiles(str(s))) if Chem.MolFromSmiles(str(s)) is not None else np.zeros(2048,dtype=np.uint8) for s in df.SMILES]))
ft,fv=fingerprints(tr),fingerprints(te)
def labels(df,iso):return df[iso+'_is_TDI'].map({True:1,False:0,'True':1,'False':0}).astype(float).to_numpy()
def confq(y,p):
    out=[]
    for label in (0,1):
        a=np.sort(1-(p[y==label] if label else 1-p[y==label]))
        assert len(a)>0
        k=math.ceil(.9*(len(a)+1));out.append(float(a[k-1]) if k<=len(a) else 1.)
    return out
def stats(y,p,q):
    if not len(y):return {'n':0}
    y=y.astype(int); pred=p>=.5; sets=np.column_stack([p<=q[0]+1e-12,1-p<=q[1]+1e-12]);correct=sets[np.arange(len(y)),y]
    bins=[]
    for low in np.arange(0,1,.2):
        high=low+.2;idx=(p>=low)&((p<high) if high<.999 else (p<=1.))
        if idx.any():bins.append({'low':float(low),'high':float(high),'n':int(idx.sum()),'mean_probability':float(p[idx].mean()),'observed_rate':float(y[idx].mean())})
    both=len(set(y))==2
    return {'n':len(y),'positives':int(y.sum()),'prevalence':float(y.mean()),'auroc':float(roc_auc_score(y,p)) if both else None,'average_precision':float(average_precision_score(y,p)) if both else None,'brier':float(brier_score_loss(y,p)),'log_loss':float(log_loss(y,p,labels=[0,1])),'mcc_at_0p5':float(matthews_corrcoef(y,pred)),'sensitivity_at_0p5':float(pred[y==1].mean()) if (y==1).any() else None,'specificity_at_0p5':float((~pred[y==0]).mean()) if (y==0).any() else None,'ece_fixed_bins':float(sum(z['n']*abs(z['mean_probability']-z['observed_rate']) for z in bins)/len(y)),'reliability_bins':bins,'coverage_90':float(correct.mean()),'coverage_positive_90':float(correct[y==1].mean()) if (y==1).any() else None,'coverage_negative_90':float(correct[y==0].mean()) if (y==0).any() else None,'ambiguous_both':float((sets.sum(1)==2).mean()),'empty_set':float((sets.sum(1)==0).mean()),'mean_set_size':float(sets.sum(1).mean())}
def bootstrap(y,p,b,groups):
    keys=np.unique(groups);bucket=[np.flatnonzero(groups==x) for x in keys];rng=np.random.default_rng(20261225); brier=[]; ap=[]
    for _ in range(500):
        ix=np.concatenate([bucket[i] for i in rng.integers(len(keys),size=len(keys))]);brier.append(np.mean((p[ix]-y[ix])**2-(b[ix]-y[ix])**2))
        if len(set(y[ix]))==2:ap.append(average_precision_score(y[ix],p[ix])-average_precision_score(y[ix],b[ix]))
    return {'scaffold_clusters':len(keys),'bootstrap_draws':500,'brier_delta_ci95':np.percentile(brier,[2.5,97.5]).tolist(),'ap_delta_ci95':np.percentile(ap,[2.5,97.5]).tolist() if ap else None}
out={}
for iso in ('CYP2D6','CYP3A4'):
    ytr=labels(tr,iso); yte=labels(te,iso)
    candidates=np.flatnonzero(eligible&np.isfinite(ytr));byid=collections.defaultdict(list)
    for i in candidates:byid[it[i]].append(i)
    dedup=[];conflicts=0;dupes=0
    for ids in byid.values():
        if len(set(ytr[ids]))>1:conflicts+=len(ids)
        else:dedup.append(ids[0]);dupes+=len(ids)-1
    idx=np.array(sorted(dedup)); assert len(idx)>0
    fi,ci=next(StratifiedGroupKFold(n_splits=5,shuffle=True,random_state=20261225).split(xt[idx],ytr[idx],gt[idx]))
    fit=idx[fi];cal=idx[ci];test=np.flatnonzero(validv&np.isfinite(yte))
    assert not set(gt[fit])&set(gt[cal]) and not set(it[fit])&set(iv[validv]) and not set(it[fit])&set(it[cal])
    seen=np.isin(gv[test],np.unique(gt[fit])); yfit=ytr[fit];yc=ytr[cal];yt=yte[test]
    p0=float(yfit.mean());mdl=make_pipeline(StandardScaler(),LogisticRegression(C=1.0,solver='lbfgs',max_iter=1000,random_state=20261225));mdl.fit(xt[fit],yfit)
    pc=mdl.predict_proba(xt[cal])[:,1];pt=mdl.predict_proba(xv[test])[:,1]
    fm=LogisticRegression(C=1.0,solver='lbfgs',max_iter=1000,random_state=20261225);fm.fit(ft[fit],yfit)
    fc=fm.predict_proba(ft[cal])[:,1];fp=fm.predict_proba(fv[test])[:,1]
    models={}
    for name,calp,testp in [('Training prevalence',np.full(len(cal),p0),np.full(len(test),p0)),('10-descriptor logistic',pc,pt),('Morgan fingerprint logistic',fc,fp)]:
        q=confq(yc,calp); models[name]={'conformal_thresholds':q,'calibration':stats(yc,calp,q),'official_test':stats(yt,testp,q),'fit_scaffold_seen':stats(yt[seen],testp[seen],q),'fit_scaffold_unseen':stats(yt[~seen],testp[~seen],q)}
    # Source-label audit only; paired assay pIC50 values are never used in the classifiers.
    a=pd.to_numeric(te[iso+'_pIC50_direct_inhibition'],errors='coerce').to_numpy();b=pd.to_numeric(te[iso+'_pIC50_TDI_condition'],errors='coerce').to_numpy();both=np.isfinite(a)&np.isfinite(b)&np.isfinite(yte); shift=b-a;simple=shift>math.log10(2)
    # On direct pIC50 >4 and both finite, check only descriptive simple shift agreement, not replace official labels.
    clear=both&(a>4);inferred=both&(a<=4)&(b>4+math.log10(2))
    audit={'paired_measured_and_labeled':int(both.sum()),'direct_pIC50_gt4_and_paired':int(clear.sum()),'simple_twofold_agreement_count':int((clear&(simple==yte)).sum()),'inferred_positive_condition_count':int(inferred.sum()),'inferred_positive_official_true_count':int((inferred&(yte==1)).sum())}
    out[iso]={'train_labels':int(np.isfinite(ytr).sum()),'train_positive':int(np.nansum(ytr)),'test_labels':int(np.isfinite(yte).sum()),'test_positive':int(np.nansum(yte)),'train_missing':int(np.isnan(ytr).sum()),'test_missing':int(np.isnan(yte).sum()),'train_duplicate_rows_removed':dupes,'conflicting_connectivity_rows_excluded':conflicts,'fit_n':len(fit),'fit_positive':int(yfit.sum()),'calibration_n':len(cal),'calibration_positive':int(yc.sum()),'test_n':len(test),'test_scaffold_seen_n':int(seen.sum()),'test_scaffold_unseen_n':int((~seen).sum()),'test_scaffold_unique':len(set(gv[test])),'test_connectivity_duplicate_rows':int(len(test)-len(set(iv[test]))),'label_audit':audit,'models':models,'paired_bootstrap_delta':{'10-descriptor logistic':bootstrap(yt,pt,np.full(len(test),p0),gv[test]),'Morgan fingerprint logistic':bootstrap(yt,fp,np.full(len(test),p0),gv[test])}}
    print(iso,'fit',len(fit),'cal',len(cal),'test',len(test),'positives',int(yt.sum()),'unseen',int((~seen).sum()),'AUROC/AP/Brier',*[round(models['10-descriptor logistic']['official_test'][k],4) for k in ('auroc','average_precision','brier')],flush=True)
data={'schema':'atlas-tdi-fixed-release-reliability-v1','source':receipt,'evaluated_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'challenge_results':'https://openadmet.ghost.io/heme-is-where-the-hit-is-what-our-blind-challenge-revealed-about-cyp-prediction/','challenge_reference_date':'2026-12-03','announcement':'https://openadmet.org/blog/announcing-openadmets-cyp-inhibition-blind-challenge/','scope':'Retrospective safety classification evaluation on the original held-out TDI challenge labels released November 4. Only CYP2D6 and CYP3A4 official binary is_TDI endpoints. Fixed published inputs; no candidate ranking or model weights. pIC50 fields used only for descriptive label audit, never as model features. Official scoring may include confidence rules; these are independent metrics.','method':{'seed':20261225,'fit':'Fixed ten physicochemical RDKit descriptor logistic C=1, compared with fit prevalence; train-only StandardScaler; additional fixed exploratory radius-2 2048-bit Morgan logistic C=1 sensitivity baseline, no selecting a winner or holdout tuning.','group':'Connectivity block of InChIKey intersects removed globally before training; label-consistent train duplicate connectivity groups retained once, contradictory groups excluded. One fixed 5-fold stratified Murcko scaffold group split, first fold calibration, other four fit; acyclic structures grouped.','holdout':'Original 750 blinded Molecule_Name+SMILES exactly match unblinded file. Missing official labels excluded, no imputation. Retain all valid official test rows; report connectivity duplicates and bootstrap scaffold clusters.','confidence':'Class-conditional 90% split-conformal label sets via calibration nonconformity 1 - true-class probability; empirical holdout coverage, not guaranteed under shift. Fixed 0.2 probability bins and ECE; paired 500 scaffold-cluster bootstrap draws for logistic-minus-prevalence AP/Brier delta.','label_audit':'Simple 2-fold pIC50 shift consistency only where both measured, direct pIC50 >4; inferred positive category where direct <=4 and TDI >4+log10(2), without overwriting official labels.'},'versions':{'rdkit':rdkit.__version__,'numpy':np.__version__,'pandas':pd.__version__,'sklearn':sklearn.__version__},'counts':{'train_rows':len(tr),'official_test_rows':len(te),'blinded_rows':len(blind),'blinded_exact_order_match':True,'valid_train_structures':int(validt.sum()),'valid_test_structures':int(validv.sum()),'exact_canonical_overlap':len(exact),'connectivity_overlap':len(overlap),'removed_training_rows_connectivity_overlap':int(validt.sum()-eligible.sum())},'endpoints':out}
(P/'tdi-audit.json').write_text(json.dumps(data,indent=2,allow_nan=False),encoding='utf8')
print(data['counts'])
