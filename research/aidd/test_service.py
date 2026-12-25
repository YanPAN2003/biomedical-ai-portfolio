"""API and deployment tests. Run after generating measured benchmark and ONNX head."""
from fastapi.testclient import TestClient
from service import app,R,INDEX,DEP
import json,pathlib
def main():
  c=TestClient(app);assert c.get('/health').status_code==200;assert c.get('/health').json()['deployment_parity']
  assert len(c.get('/benchmarks').json())==9
  pid=next(iter(INDEX));a=c.get(f'/infer/esol/{pid}');assert a.status_code==200
  r=next(p for p in R['assays']['ESOL']['test_points'] if p['id']==pid)
  assert abs(a.json()['prediction']-r['pred']['ChemFMv2 ridge'])<1e-3
  assert c.get('/infer/esol/-1').status_code==404
  m={'assay':'ESOL','model':'ChemFMv2 ridge','point_id':pid,'similarity_threshold':1.0}
  a=c.post('/review',json=m);assert a.status_code==200;v=a.json();assert v['route']=='REVIEW' and 'OUT_OF_DOMAIN' in v['flags'];assert v['nominal_90_interval'][0]<v['prediction']<v['nominal_90_interval'][1]
  assert c.post('/review',json={**m,'assay':'not-an-assay'}).status_code==404
  assert c.post('/review',json={**m,'similarity_threshold':1.1}).status_code==422
  assert c.get('/structure').status_code==200
  assert c.get('/openapi.json').status_code==200
  result={'tests':10,'passed':10,'api_version':'1.0.0','onnx_parity':DEP['passed']}
  (pathlib.Path(__file__).resolve().parent/'output'/'service-tests.json').write_text(json.dumps(result),encoding='utf-8');print(result)
if __name__=='__main__':main()
