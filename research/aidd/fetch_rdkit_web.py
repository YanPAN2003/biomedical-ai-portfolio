from pathlib import Path
import json,urllib.request,tarfile,io,hashlib,base64
B=Path(__file__).resolve().parent;D=B/'rdkit-web';D.mkdir(exist_ok=True)
with urllib.request.urlopen('https://registry.npmjs.org/@rdkit%2Frdkit/latest',timeout=30) as f:m=json.load(f)
url=m['dist']['tarball'];print(m['version'],url,flush=True)
assert url.startswith('https://registry.npmjs.org/')
with urllib.request.urlopen(url,timeout=60) as f:b=f.read()
assert m['dist']['integrity']=='sha512-'+base64.b64encode(hashlib.sha512(b).digest()).decode()
with tarfile.open(fileobj=io.BytesIO(b),mode='r:gz') as t:
 for name in ['RDKit_minimal.js','RDKit_minimal.wasm']:
  v=t.extractfile('package/dist/'+name);(D/name).write_bytes(v.read())
 for member in t.getmembers():
  if member.name.lower() in ('package/license','package/license.txt','package/license.md'):
   (D/'LICENSE-RDKit.txt').write_bytes(t.extractfile(member).read());break
(D/'package-receipt.json').write_text(json.dumps({'version':m['version'],'source':url,'integrity':m['dist']['integrity'],'license':m.get('license')},indent=2),encoding='utf8')
