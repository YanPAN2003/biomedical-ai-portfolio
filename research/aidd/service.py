"""Read-only, typed AIDD evidence and ONNX head service (FastAPI), local use."""
import pathlib,json
import numpy as np
import onnxruntime as ort
from fastapi import FastAPI,HTTPException
from pydantic import BaseModel, Field
BASE=pathlib.Path(__file__).resolve().parent;D=BASE/'output';S=BASE/'service-data'
R=json.loads((D/'results.json').read_text())
DEP=json.loads((D/'deployment.json').read_text())
DATA=np.load(S/'esol-test-features.npz')
INDEX={int(i):j for j,i in enumerate(DATA['ids'])}
SESSION=ort.InferenceSession(str(S/'esol-head.onnx'),providers=['CPUExecutionProvider'])
app=FastAPI(title='AIDD evidence workbench',version='1.0.0',description='Offline recorded benchmark evidence and ONNX property-head verification.')
class ReviewRequest(BaseModel):
    assay:str=Field(min_length=1,max_length=100)
    model:str=Field(min_length=1,max_length=100)
    point_id:int=Field(ge=0)
    similarity_threshold:float=Field(default=.45,ge=0,le=1)
@app.get('/health')
def health():return {'status':'ready','assays':len(R['assays']),'deployment_parity':DEP['passed']}
@app.get('/benchmarks')
def benchmarks():return {k:{i:v[i]for i in ['raw','unique','scaffolds','unit','splits']} for k,v in R['assays'].items()}
@app.get('/structure')
def structure():return json.loads((D/'scene.json').read_text())
@app.get('/infer/esol/{point_id}')
def infer(point_id:int):
    if point_id not in INDEX:raise HTTPException(status_code=404,detail='Point is not in the registered scaffold-holdout test set')
    i=INDEX[point_id];v=SESSION.run(None,{'features':DATA['features'][i:i+1]})[0].item()
    return {'registered_point_id':point_id,'prediction':v,'observed':float(DATA['reference'][i]),'unit':'log mol/L','model':'ChemFMv2 frozen ridge (ONNX head)','provenance':DEP['model_sha256']}
@app.post('/review')
def review(req:ReviewRequest):
    assay=R['assays'].get(req.assay)
    if assay is None:raise HTTPException(404,'Unknown assay')
    model=assay['splits']['scaffold']['models'].get(req.model)
    if model is None:raise HTTPException(404,'Unknown recorded model')
    point=next((p for p in assay['test_points']if p['id']==req.point_id),None)
    if point is None or req.model not in point['pred']:raise HTTPException(404,'Unknown holdout point')
    pred=point['pred'][req.model];q=model['q90'];flags=[]
    if point['similarity']<req.similarity_threshold:flags.append('OUT_OF_DOMAIN')
    if model['coverage']<.85:flags.append('CALIBRATION_REVIEW')
    return {'route':'REVIEW' if flags else 'STANDARD_EVIDENCE_REVIEW','flags':flags,'assay':req.assay,'point_id':req.point_id,'model':req.model,'prediction':pred,'nominal_90_interval':[pred-q,pred+q],'maximum_train_similarity':point['similarity'],'observed_holdout_coverage':model['coverage'],'data_sha256':assay['sha256']}
