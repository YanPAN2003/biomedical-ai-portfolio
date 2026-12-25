import json,math,numpy as np
from benchmark import OUT
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import Ridge
s=json.loads((OUT/'browser-esol-input.json').read_text());d=json.loads((OUT/'browser-esol-features.json').read_text());X=np.array(d['rows']);y=np.array([r['y']for r in s['rows']]);t,c,e=(np.array(s[k])for k in ['train','calibration','test']);q=make_pipeline(StandardScaler(),Ridge(alpha=30)).fit(X[t],y[t]);scale=q[0].scale_;mu=q[0].mean_;coef=q[1].coef_/scale;bias=float(q[1].intercept_-mu@coef);p=q.predict(X[e]);cp=q.predict(X[c]);ae=np.sort(abs(y[c]-cp));half=float(ae[min(len(ae)-1,math.ceil(.9*(len(ae)+1))-1)]);assert np.max(abs(X[e]@coef+bias-p))<1e-8
out={'model':'RDKit.js 10-descriptor standardized ridge / ESOL','features':d['keys'],'rdkit_version':d['version'],'weights':coef.tolist(),'bias':bias,'unit':s['unit'],'source_sha256':s['source_sha256'],'train':len(t),'calibration':len(c),'test':len(e),'mae':float(np.mean(abs(y[e]-p))),'q90':half,'coverage':float(np.mean(abs(y[e]-p)<=half)),'test_examples':[{'id':int(k),'descriptors':X[k].tolist(),'measured':float(y[k]),'prediction':float(v)}for k,v in zip(e,p)]}
(OUT/'browser-esol-model.json').write_text(json.dumps(out,separators=(',',':')),encoding='utf8');print(out['model'],out['test'],out['mae'],out['q90'],out['coverage'])
