"""Extract the already validated ONNX linear head and test JS-compatible parity."""
import pathlib,hashlib,json,numpy as np,onnx,onnxruntime as ort
B=pathlib.Path(__file__).resolve().parent;S=B/'service-data';O=B/'output'
def main():
 p=S/'esol-head.onnx';m=onnx.load(p);z=np.load(S/'esol-test-features.npz');names={v.name:onnx.numpy_helper.to_array(v) for v in m.graph.initializer};w=names['weight'].ravel();b=float(names['bias'][0]);X=z['features'].astype(np.float32);ref=z['sklearn_prediction'];y=z['reference'];sess=ort.InferenceSession(str(p),providers=['CPUExecutionProvider']);on=sess.run(None,{'features':X})[0].ravel();linear=X.astype(np.float64)@w.astype(np.float64)+b;err=np.abs(linear-on);assert err.max()<1e-4
 out={'model':'ChemFMv2 640-dimensional frozen encoder / ESOL ridge head','source':'https://github.com/BrightMaQ/ ChemFM'.replace(' ',''),'input':'Precomputed compatible 640-dimensional ChemFMv2 embeddings (no browser encoder).','unit':'log mol/L','weights':w.tolist(),'bias':b,'dimension':len(w),'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'test_n':len(X),'max_error_vs_onnx':float(err.max()),'max_error_vs_sklearn':float(np.max(np.abs(linear-ref))),'heldout_mae':float(np.mean(abs(linear-y))),'examples':[{'id':int(i),'features':x.tolist(),'measured':float(yy),'onnx':float(o),'sklearn':float(rr)}for i,x,yy,o,rr in zip(z['ids'],X,y,on,ref)]}
 (O/'live-esol.json').write_text(json.dumps(out,separators=(',',':')),encoding='utf8');print(len(X),len(w),out['max_error_vs_onnx'],out['heldout_mae'])
if __name__=='__main__':main()
