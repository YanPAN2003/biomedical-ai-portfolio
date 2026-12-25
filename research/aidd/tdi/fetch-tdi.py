import urllib.request,json,csv,hashlib,datetime
from pathlib import Path
W=Path(__file__).resolve().parent
BASE='https://huggingface.co/datasets/openadmet/cyp-challenge-train-test'
def get(url):
    with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'ATLAS public research verification'}),timeout=60) as r:return r.read()
m=json.loads(get('https://huggingface.co/api/datasets/openadmet/cyp-challenge-train-test'))
rev='5ab9dd9daee4dd98840ad585455a2b5aa386f5d0'
assert len(rev)==40
print('HF revision',rev,'license',m.get('cardData',{}).get('license'),flush=True)
files=['cyp-challenge-TRAIN_TDI.csv','cyp-challenge-TEST-UNBLINDED_TDI.csv','cyp-challenge-TEST-BLINDED.csv']
out={'revision':rev,'source':BASE,'retrieved':datetime.datetime.now(datetime.timezone.utc).isoformat(),'license':m.get('cardData',{}).get('license'),'files':[]}
for f in files:
    url=BASE+'/resolve/'+rev+'/'+f
    raw=get(url);p=W/f;p.write_bytes(raw)
    rows=list(csv.DictReader(raw.decode('utf-8-sig').splitlines()));print(f,'rows',len(rows),'fields',list(rows[0]),flush=True)
    out['files'].append({'name':f,'url':url,'sha256':hashlib.sha256(raw).hexdigest(),'rows':len(rows),'columns':list(rows[0])})
assert sum(x['rows'] for x in out['files'])<=10000
(W/'tdi-download-receipt.json').write_text(json.dumps(out,indent=2),encoding='utf8')
