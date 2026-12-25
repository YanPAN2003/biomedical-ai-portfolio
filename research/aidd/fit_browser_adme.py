import json,math,numpy as np
from benchmark import OUT
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import Ridge
s=json.loads((OUT/'browser-adme-input.json').read_text());d=json.loads((OUT/'browser-adme-features.json').read_text());allX=np.array(d['rows']);models={}
for name,v in s['assays'].items():
 X=allX[np.array(v['feature_indices'])];y=np.array(v['y']);t,c,e=(np.array(v[k])for k in ['train','calibration','test']);q=make_pipeline(StandardScaler(),Ridge(alpha=30)).fit(X[t],y[t]);scale=q[0].scale_;mu=q[0].mean_;coef=q[1].coef_/scale;bias=float(q[1].intercept_-mu@coef);p=q.predict(X[e]);cp=q.predict(X[c]);ae=np.sort(abs(y[c]-cp));half=float(ae[min(len(ae)-1,math.ceil(.9*(len(ae)+1))-1)]);assert np.max(abs(X[e]@coef+bias-p))<1e-8
 models[name]={'model':'RDKit.js 10-descriptor standardized ridge / '+name,'features':d['keys'],'rdkit_version':d['version'],'weights':coef.tolist(),'bias':bias,'unit':v['unit'],'source_sha256':v['source_sha256'],'train':len(t),'calibration':len(c),'test':len(e),'mae':float(np.mean(abs(y[e]-p))),'q90':half,'coverage':float(np.mean(abs(y[e]-p)<=half)),'training_range_1_99':np.quantile(X[t],[.01,.99],axis=0).T.tolist(),'test_examples':[{'id':int(k),'descriptors':X[k].tolist(),'measured':float(y[k]),'prediction':float(pred)}for k,pred in zip(e,p)]}
 print(name,len(e),models[name]['mae'],models[name]['coverage'],flush=True)
(OUT/'browser-adme-models.json').write_text(json.dumps({'models':models,'rdkit_version':d['version'],'n_unique':s['smiles'].__len__()},separators=(',',':')),encoding='utf8')
