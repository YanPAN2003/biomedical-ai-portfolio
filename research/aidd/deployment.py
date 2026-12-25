"""Export a fitted ChemFM property head to ONNX and verify backend parity."""
import pathlib,json,hashlib,numpy as np,onnx,onnxruntime as ort
from onnx import helper,TensorProto,numpy_helper
from rdkit import Chem
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import Ridge
from benchmark import BASE,OUT,SEED,load_dataset,scaff,split_groups
def main():
    d,_,_,_=load_dataset('ESOL');E=np.load(OUT/'ESOL-chemfm.npy');y=d.y.to_numpy();g=[scaff(Chem.MolFromSmiles(s))for s in d.smiles];t,c,e=split_groups(g,'scaffold');model=make_pipeline(StandardScaler(),Ridge(alpha=30)).fit(E[t],y[t])
    # Fuse preprocessing and linear head into one MatMul/Add, using float32.
    scale=model[0].scale_;mu=model[0].mean_;reg=model[1];coef=reg.coef_/scale;bias=float(reg.intercept_-mu@coef)
    ini=[numpy_helper.from_array(coef.astype(np.float32).reshape(-1,1),'weight'),numpy_helper.from_array(np.array([bias],np.float32),'bias')]
    graph=helper.make_graph([helper.make_node('MatMul',['features','weight'],['linear']),helper.make_node('Add',['linear','bias'],['prediction'])],'ESOL-ChemFMv2-frozen-ridge',[helper.make_tensor_value_info('features',TensorProto.FLOAT,[None,E.shape[1]])],[helper.make_tensor_value_info('prediction',TensorProto.FLOAT,[None,1])],ini)
    proto=helper.make_model(graph,producer_name='AIDD portfolio',opset_imports=[helper.make_opsetid('',17)]);proto.ir_version=8;onnx.checker.check_model(proto)
    service=BASE/'service-data';service.mkdir(exist_ok=True);p=service/'esol-head.onnx';onnx.save(proto,p)
    sess=ort.InferenceSession(str(p),providers=['CPUExecutionProvider']);ref=model.predict(E[e]);actual=sess.run(None,{'features':E[e].astype(np.float32)})[0].ravel();err=np.abs(ref-actual)
    assert err.max()<1e-4,float(err.max())
    np.savez(service/'esol-test-features.npz',ids=e,features=E[e].astype(np.float32),reference=y[e],sklearn_prediction=ref)
    out={'model':'ChemFMv2 frozen embedding + standardized ridge head','format':'ONNX opset 17, IR 8, CPU Execution Provider','input_dimension':int(E.shape[1]),'output_dimension':1,'test_n':len(e),'max_abs_error':float(err.max()),'mean_abs_error':float(err.mean()),'tolerance':1e-4,'passed':bool(err.max()<1e-4),'model_sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'onnxruntime':ort.__version__}
    (OUT/'deployment.json').write_text(json.dumps(out,separators=(',',':')),encoding='utf-8');print(out,flush=True)
if __name__=='__main__':main()
