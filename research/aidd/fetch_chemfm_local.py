from pathlib import Path
import hashlib,json,urllib.request,shutil
B=Path(__file__).resolve().parent;manifest=B.parents[1]/'docs/works/aidd/provenance.json';m=json.loads(manifest.read_text(encoding='utf8'))['model']['ChemFMv2'];dest=B/'model';dest.mkdir(exist_ok=True)
for n in ['config.json','tokenizer.json','tokenizer_config.json','special_tokens_map.json','pytorch_model.bin']:
 p=dest/n;expected=m['sha256'] if n.endswith('.bin') else None
 if p.exists() and (not expected or hashlib.sha256(p.read_bytes()).hexdigest()==expected):continue
 with urllib.request.urlopen(f"https://huggingface.co/ChemFM/ChemFMv2-20M/resolve/{m['revision']}/{n}",timeout=180) as a,p.with_suffix(p.suffix+'.part').open('wb') as b:shutil.copyfileobj(a,b,1024*1024)
 tmp=p.with_suffix(p.suffix+'.part')
 if expected and hashlib.sha256(tmp.read_bytes()).hexdigest()!=expected:raise RuntimeError("Checkpoint checksum mismatch")
 tmp.replace(p);print(n)
print("Pinned public ChemFM model ready")
