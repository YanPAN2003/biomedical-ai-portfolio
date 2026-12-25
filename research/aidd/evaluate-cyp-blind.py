"""Retrospective fixed-release evaluation on official CYP blind challenge data.
No model selection or fitting on the released holdout; report aggregate errors only.
"""
from pathlib import Path
import json,hashlib,datetime,math
import numpy as np,pandas as pd,rdkit,sklearn
from rdkit import Chem,RDLogger
from rdkit.Chem import Descriptors,Crippen,Lipinski,rdMolDescriptors
from rdkit.Chem.Scaffolds import MurckoScaffold
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.model_selection import GroupShuffleSplit
from sklearn.metrics import mean_absolute_error,mean_squared_error
RDLogger.DisableLog('rdApp.*')
W=Path(__file__).resolve().parent
receipt=json.loads((W/'cyp-download-receipt.json').read_text(encoding='utf8'))
frames=[]
for f in receipt['files']:
    p=W/f['name']; assert hashlib.sha256(p.read_bytes()).hexdigest()==f['sha256']
    df=pd.read_csv(p);assert len(df)==f['rows'];frames.append(df)
train,test=frames
def encode(df):
    canonical=[];groups=[];features=[]
    for s in df.SMILES:
        m=Chem.MolFromSmiles(str(s))
        if m is None: canonical.append(None);groups.append(None);features.append([np.nan]*10);continue
        c=Chem.MolToSmiles(m,isomericSmiles=True)
        sc=MurckoScaffold.MurckoScaffoldSmiles(mol=m)
        canonical.append(c); groups.append(sc or '<ACYCLIC>')
        features.append([Descriptors.MolWt(m),Crippen.MolLogP(m),rdMolDescriptors.CalcTPSA(m),Lipinski.NumHDonors(m),Lipinski.NumHAcceptors(m),Lipinski.NumRotatableBonds(m),rdMolDescriptors.CalcNumRings(m),rdMolDescriptors.CalcFractionCSP3(m),m.GetNumHeavyAtoms(),Chem.GetFormalCharge(m)])
    return np.array(canonical,dtype=object),np.array(groups,dtype=object),np.array(features)
ct,gt,xt=encode(train);cv,gv,xv=encode(test)
validt=np.isfinite(xt).all(1);validv=np.isfinite(xv).all(1)
overlap=set(ct[validt])&set(cv[validv]);test_exact=np.array([x in overlap for x in cv])
# Exclude every exact test identity from all fitting / calibration, even labels missing for one assay.
eligible_t=validt&np.array([x not in overlap for x in ct])
def quant(r,coverage=.9):
    k=min(len(r),math.ceil((len(r)+1)*coverage))
    return float(np.sort(r)[k-1])
def metrics(y,p,q):
    err=np.abs(y-p)
    return {'n':len(y),'MAE':float(err.mean()),'RMSE':float(np.sqrt((err**2).mean())),'median_absolute_error':float(np.median(err)),'coverage_90':float(np.mean(err<=q)),'interval_half_width':q}
outputs={}
for iso in ['CYP1A2','CYP2C9','CYP2D6','CYP3A4']:
    endpoint=iso+'_pIC50_direct_inhibition'
    ytr=pd.to_numeric(train[endpoint],errors='coerce').to_numpy(); yte=pd.to_numeric(test[endpoint],errors='coerce').to_numpy()
    tr=np.flatnonzero(eligible_t&np.isfinite(ytr));te=np.flatnonzero(validv&np.isfinite(yte))
    fit0,cal0=next(GroupShuffleSplit(n_splits=1,test_size=.2,random_state=20261225).split(xt[tr],ytr[tr],gt[tr]));fit=tr[fit0];cal=tr[cal0]
    assert not set(gt[fit])&set(gt[cal]);assert not set(ct[fit])&set(cv[validv])
    seen=np.array([g in set(gt[fit]) for g in gv[te]])
    preds={};baseline=float(np.median(ytr[fit]))
    preds['Training median']=(np.full(len(cal),baseline),np.full(len(te),baseline))
    mdl=make_pipeline(StandardScaler(),Ridge(alpha=1.0));mdl.fit(xt[fit],ytr[fit]);preds['10-descriptor ridge']=(mdl.predict(xt[cal]),mdl.predict(xv[te]))
    model_results={}
    for name,(pc,pt) in preds.items():
        q=quant(np.abs(ytr[cal]-pc));m={'all_official_test':metrics(yte[te],pt,q),'calibration':metrics(ytr[cal],pc,q)}
        for label,s in [('fit_scaffold_seen',seen),('fit_scaffold_unseen',~seen)]:
            m[label]=metrics(yte[te][s],pt[s],q) if s.any() else {'n':0}
        model_results[name]=m
    nvalid=int(np.isfinite(yte).sum()); hi=pd.to_numeric(test[endpoint+'_conf_high'],errors='coerce').to_numpy();lo=pd.to_numeric(test[endpoint+'_conf_low'],errors='coerce').to_numpy(); ci=np.isfinite(yte)&np.isfinite(hi)&np.isfinite(lo)
    outputs[iso]={'source_train_labeled':int(np.isfinite(ytr).sum()),'source_test_labeled':nvalid,'train_fit':len(fit),'train_calibration':len(cal),'official_test_scored_here':len(te),'with_confidence_bounds':int(ci.sum()),'bounds_containing_point':int(((lo<=yte)&(yte<=hi)&ci).sum()),'test_missing':len(test)-nvalid,'seen_scaffold_test_n':int(seen.sum()),'unseen_scaffold_test_n':int((~seen).sum()),'models':model_results}
    print(iso,'fit',len(fit),'cal',len(cal),'test',len(te),'unseen',(~seen).sum(), 'median/ridge MAE',*[round(v['all_official_test']['MAE'],4) for v in model_results.values()],flush=True)
out={'source':receipt,'evaluated_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'challenge_results':'https://openadmet.org/blindchallenges/','reference_date':'2026-12-03','unit':'pIC50 (as reported)','scope':'Retrospective re-evaluation of the released direct-inhibition test labels; independent frozen train/calibration fit, not a historical challenge submission. No arbitrary compound predictions or model weights are published. Missing labels are not imputed. Metrics are per endpoint. Not the official challenge ranking metric.','versions':{'rdkit':rdkit.__version__,'scikit_learn':sklearn.__version__},'method':{'seed':20261225,'train_calibration':'One 80:20 Murcko-scaffold group split within official training per assay; exact train-test canonical overlaps excluded globally. Acyclic structures grouped together.','models':'Training median versus fixed Ridge alpha=1 after training-only scaling of ten standard physicochemical descriptors. No test-set model selection.','interval':'90% split-conformal absolute residual quantile on independent calibration groups; empirical coverage on original official test (no coverage guarantee under shift).','strata':'Test scaffold appears among fitting records vs does not; descriptive generalization audit.','endpoint_scope':'Four direct-inhibition assays. Retained finite test values, no claim to replicate organizers confidence-filtered scoring.'},'counts':{'source_train_rows':len(train),'source_test_rows':len(test),'valid_train_structures':int(validt.sum()),'valid_test_structures':int(validv.sum()),'exact_train_test_identity_overlap':len(overlap),'removed_train_rows_for_exact_overlap':int(validt.sum()-eligible_t.sum()),'train_duplicate_structure_rows':int(validt.sum()-len(set(ct[validt]))),'test_duplicate_structure_rows':int(validv.sum()-len(set(cv[validv])))},'assays':outputs}
(W/'cyp-blind-evaluation.json').write_text(json.dumps(out,indent=2,allow_nan=False),encoding='utf8')
