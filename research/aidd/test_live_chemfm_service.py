import pathlib,json
from fastapi.testclient import TestClient
import live_chemfm_service as s
B=pathlib.Path(__file__).resolve().parent
c=TestClient(s.app);out=[]
for sm in ['CCO','CC(=O)Oc1ccccc1C(=O)O','CC(=O)Nc1ccc(O)cc1']:
 r=c.post('/predict-smiles',json={'smiles':sm});assert r.status_code==200,r.text;v=r.json();assert len(v['embedding'])==640 and len(v['nine_properties'])==9;out.append({k:j for k,j in v.items()if k!='embedding'});print(v['canonical_smiles'],len(v['nine_properties']),v['elapsed_seconds'],flush=True)
assert c.post('/predict-smiles',json={'smiles':'invalid!!'}).status_code==422
(B/'output'/'live-chemfm-test.json').write_text(json.dumps({'cases':out,'invalid_input':422,'model_note':'Original ESOL ONNX output is separate from the nine reference-excluded ChemFM head predictions.'},indent=2),encoding='utf8')
