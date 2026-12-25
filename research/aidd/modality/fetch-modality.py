import json,hashlib,datetime,re,html
from urllib.request import Request,urlopen
from urllib.error import HTTPError
from urllib.parse import urlencode
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
P=Path(__file__).parent
PRODUCTS=[("ONPATTRO","siRNA"),("LEQVIO","siRNA"),("GIVLAARI","siRNA"),("OXLUMO","siRNA"),("AMVUTTRA","siRNA"),("SPINRAZA","ASO"),("QALSODY","ASO"),("WAINUA","ASO"),("TEGSEDI","ASO"),("KADCYLA","ADC"),("ENHERTU","ADC"),("ADCETRIS","ADC"),("PADCEV","ADC"),("TRODELVY","ADC"),("KEYTRUDA","mAb"),("RITUXAN","mAb"),("HERCEPTIN","mAb"),("DUPIXENT","mAb"),("XOLAIR","mAb"),("HEMLIBRA","bispecific"),("RYBREVANT","bispecific")]
def fetch(p):
    brand,mode=p
    q="https://api.fda.gov/drug/label.json?"+urlencode({"search":f'openfda.brand_name:"{brand}"',"limit":5,"sort":"effective_time:desc"})
    try:
        with urlopen(Request(q,headers={"Accept":"application/json"}),timeout=30) as r:raw=r.read()
        j=json.loads(raw); z=next(x for x in j['results'] if brand in [x.upper() for x in x.get('openfda',{}).get('brand_name',[])] and x.get('set_id') and x.get('indications_and_usage') and x.get('mechanism_of_action'))
        f=z['openfda']; s={"brand":brand,"modality":mode,"query":q,"api_sha256":hashlib.sha256(raw).hexdigest(),"set_id":z['set_id'],"label_id":z.get('id'),"version":z.get('version'),"effective_date":z.get('effective_time'),"generic_name":f.get('generic_name'),"substance_name":f.get('substance_name'),"application_number":f.get('application_number'),"route":f.get('route'),"product_type":f.get('product_type'),"url":"https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid="+z['set_id'],"sections":{k:z.get(k,[]) for k in ['indications_and_usage','mechanism_of_action','description']}}
        return s
    except Exception as e:return {"brand":brand,"modality":mode,"query":q,"error":str(e)}
with ThreadPoolExecutor(max_workers=4) as pool: rows=list(pool.map(fetch,PRODUCTS))
(P/'source-review.json').write_text(json.dumps(rows,indent=2),encoding='utf8')
for x in rows:print(x['brand'],x.get('set_id'),x.get('effective_date'),x.get('error'),flush=True)
