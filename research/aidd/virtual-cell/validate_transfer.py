"""Fixed 12h line-holdout transfer reliability audit over observed contrast; not new perturbation forecast."""
import json, hashlib, numpy as np
from pathlib import Path
from sklearn.linear_model import Ridge
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
from collections import defaultdict
P=Path(__file__).parent/'virtual-cell-stage'; raw=(P/'virtual-cell.json').read_bytes(); data=json.loads(raw)
assert data['receipt']['md5']=='97b3712228cc1bf474d5b0fa2777c48a'
lines=data['lines']; genes=data['method']['genes']; d={(r['line'],r['hour'],g):vals['delta'] for r in data['rows'] for g,vals in r['genes'].items()}
# Fix one transparent task: predict held-out line's observed contrast at 12h using 6h/24h from that line; fit on all other lines including 12h labels.
rows=[]; models=('persistence_6h','linear_interp','other_line_mean','ridge_transfer')
for g in genes:
 for held in lines:
  train=[l for l in lines if l!=held and all((l,h,g) in d for h in (6,12,24))]
  if len(train)<5 or not all((held,h,g) in d for h in (6,12,24)):continue
  X=np.array([[d[l,6,g],d[l,24,g]] for l in train]); y=np.array([d[l,12,g] for l in train]); x=np.array([[d[held,6,g],d[held,24,g]]]); obs=d[held,12,g]
  m=make_pipeline(StandardScaler(),Ridge(alpha=1.0));m.fit(X,y)
  pred={'persistence_6h':float(x[0,0]),'linear_interp':float(x[0,0]+(x[0,1]-x[0,0])/3),'other_line_mean':float(y.mean()),'ridge_transfer':float(m.predict(x)[0])}
  rows.append({'line':held,'gene':g,'train_lines':len(train),'observed':obs,**pred})
assert len(rows)==len(lines)*len(genes) and all(r['train_lines']==len(lines)-1 for r in rows)
err=lambda r,k: abs(r[k]-r['observed'])
metrics={k:float(np.mean([err(r,k) for r in rows])) for k in models}
per_gene={g:{k:float(np.mean([err(r,k) for r in rows if r['gene']==g])) for k in models} for g in genes}
by_line=defaultdict(list)
for r in rows:by_line[r['line']].append(err(r,'ridge_transfer')-err(r,'linear_interp'))
line_diff=np.array([np.mean(by_line[l]) for l in lines]);rng=np.random.default_rng(20261225); resamples=rng.choice(line_diff,(5000,len(lines)),replace=True).mean(1)
result={'schema':'atlas-observed-cell-transfer-v1','source_sha256':hashlib.sha256(raw).hexdigest(),'source_md5':data['receipt']['md5'],'evaluation':{'method':'leave-one-cell-line-out, gene-specific two-input model; alpha=1 standardized on training only','inputs_other_line':'6h,24h known input and 12h target observed contrast','inputs_held_line':'6h,24h known input only, 12h target used solely for test','task':'retrospective masked-time reconstruction across cell lines, not early prospective forecasting','metrics':'MAE in observed delta ln(1+CPM); 5000 line-cluster bootstrap replicates, no independent gene assumption','bootstrap_seed':20261225,'models':models},'rows':rows,'n_lines':len(lines),'n_genes':len(genes),'n_test':len(rows),'mae':metrics,'mae_gene':per_gene,'ridge_minus_linear':{'mean':float(line_diff.mean()),'lo95':float(np.quantile(resamples,.025)),'hi95':float(np.quantile(resamples,.975))}}
(P/'virtual-cell-transfer.json').write_text(json.dumps(result,ensure_ascii=False,separators=(',',':')));print(json.dumps({k:v for k,v in result.items() if k not in ('rows','mae_gene')},indent=2))
