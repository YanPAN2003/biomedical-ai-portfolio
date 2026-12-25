"""Local-only raw-SMILES ChemFM inference: real frozen encoder + validated ridge ONNX head."""
import os, pathlib, threading, json, hashlib, time
import numpy as np
import onnxruntime as ort
import torch
from transformers import AutoConfig,AutoModel,AutoTokenizer
from rdkit import Chem
from fastapi import FastAPI,HTTPException
from fastapi.responses import HTMLResponse
from pydantic import BaseModel,Field
BASE=pathlib.Path(__file__).resolve().parent
MODEL=pathlib.Path(os.getenv('ATLAS_CHEMFM_DIR',BASE/'model'))
HEAD=pathlib.Path(os.getenv('ATLAS_ESOL_HEAD',str(BASE/'service-data'/'esol-head.onnx' if (BASE/'service-data'/'esol-head.onnx').exists() else BASE.parents[1]/'docs'/'works'/'aidd'/'esol-head.onnx')))
DEVICE=os.getenv('ATLAS_DEVICE','cuda' if torch.cuda.is_available() else 'cpu')
if DEVICE not in ('cpu','cuda'):raise ValueError('ATLAS_DEVICE must be cpu or cuda')
NINE=pathlib.Path(os.getenv('ATLAS_CHEMFM_HEADS',str(BASE/'output'/'chemfm-nine-heads.json' if (BASE/'output'/'chemfm-nine-heads.json').exists() else BASE.parents[1]/'docs'/'works'/'aidd'/'chemfm-nine-heads.json')));LOCK=threading.RLock();ENGINE=None;SESSION=None
def load():
 global ENGINE,SESSION
 with LOCK:
  if ENGINE is not None:return ENGINE,SESSION
  if not MODEL.is_dir() or not HEAD.exists():raise RuntimeError('Local ChemFM weights and ONNX head must be provided')
  torch.set_num_threads(min(6,os.cpu_count() or 2))
  cfg=AutoConfig.from_pretrained(MODEL,local_files_only=True);m=AutoModel.from_config(cfg)
  weights=torch.load(MODEL/'pytorch_model.bin',weights_only=True,map_location='cpu')
  state={k.removeprefix('model.'):v for k,v in weights.items() if k.startswith('model.')}
  for k in list(state):
   if k.endswith('.rotary_emb.inv_freq'):
    expected=1.0/(10000.0**(torch.arange(0,64,2,dtype=torch.float32)/64))
    if not torch.allclose(state[k].float(),expected,atol=1e-6,rtol=1e-5):raise RuntimeError('Rotary frequency mismatch')
    del state[k]
  a=m.load_state_dict(state,strict=False)
  if a.missing_keys or a.unexpected_keys:raise RuntimeError('Incomplete encoder checkpoint')
  m.eval().to(DEVICE);tok=AutoTokenizer.from_pretrained(MODEL,local_files_only=True)
  if tok.pad_token is None:tok.pad_token=tok.eos_token
  SESSION=ort.InferenceSession(str(HEAD),providers=['CPUExecutionProvider'])
  ENGINE=(m,tok);return ENGINE,SESSION
class Request(BaseModel):
 smiles:str=Field(min_length=1,max_length=500)
app=FastAPI(title='ATLAS ChemFM local inference',version='1.0',description='Local research demonstration; aqueous solubility estimate, not a clinical or activity prediction.')
@app.get('/',response_class=HTMLResponse)
def console():return (BASE/'local-chemfm.html').read_text(encoding='utf-8-sig')
@app.get('/health')
def health():return {'status':'ready','device':DEVICE,'model_files_present':MODEL.is_dir() and HEAD.exists(),'encoder_loaded':ENGINE is not None}
@app.post('/predict-smiles')
def predict(req:Request):
 mol=Chem.MolFromSmiles(req.smiles)
 if mol is None:raise HTTPException(422,'Invalid SMILES')
 if mol.GetNumHeavyAtoms()>150:raise HTTPException(422,'Demonstration supports at most 150 heavy atoms')
 canonical=Chem.MolToSmiles(mol)
 t=time.perf_counter()
 try:
  (model,tok),sess=load()
  with LOCK,torch.inference_mode():
   x=tok([canonical],return_tensors='pt',padding=True,truncation=False)
   if x['input_ids'].shape[1]>192:raise HTTPException(422,'SMILES exceeds encoder token limit')
   x=x.to(DEVICE);h=model(**x).last_hidden_state;mask=x.attention_mask.unsqueeze(-1)
   emb=(h*mask).sum(1)/mask.sum(1).clamp(min=1);vec=emb.float().cpu().numpy()
   if vec.shape!=(1,640) or not np.isfinite(vec).all():raise RuntimeError('Unexpected embedding shape')
   y=float(sess.run(None,{'features':vec.astype(np.float32)})[0].ravel()[0])
  nine=[]
  if NINE.exists():
   heads=json.loads(NINE.read_text(encoding='utf8'))['heads']
   for key,v in heads.items():
    pred=float(vec[0].astype(np.float64)@np.asarray(v['weights'],dtype=np.float64)+v['bias']);nine.append({'assay':key,'prediction':pred,'unit':v['unit'],'nominal90':[pred-v['q90'],pred+v['q90']],'heldout_coverage':v['coverage'],'heldout_n':v['holdout_n']})
  return {'nine_properties':nine,'canonical_smiles':canonical,'embedding_dimension':int(vec.shape[1]),'prediction':y,'unit':'log mol/L','model':'ChemFMv2-20M frozen encoder + validated ESOL ridge ONNX head','device':DEVICE,'elapsed_seconds':round(time.perf_counter()-t,4),'head_sha256':hashlib.sha256(HEAD.read_bytes()).hexdigest(),'embedding':vec[0].tolist()}
 except HTTPException:raise
 except Exception as e:raise HTTPException(500,'Local model initialization or inference failed: '+type(e).__name__)
if __name__=='__main__':
 import uvicorn
 uvicorn.run(app,host='127.0.0.1',port=18733)
