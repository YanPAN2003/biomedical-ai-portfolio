import json,hashlib,datetime
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.parse import urlencode
from concurrent.futures import ThreadPoolExecutor
P=Path(__file__).parent
rows=json.loads((P/'source-review.json').read_text(encoding='utf8'))
def fetch(row):
    if not row.get('application_number'):return None
    n=row['application_number'][0]
    u='https://api.fda.gov/drug/drugsfda.json?'+urlencode({'search':f'application_number:"{n}"','limit':1})
    v={'query':u,'application_number':n,'checked_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'url':'https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo='+n[3:]}
    try:
        with urlopen(Request(u,headers={'Accept':'application/json'}),timeout=22) as response:raw=response.read()
        d=json.loads(raw)['results'][0];v['sha256']=hashlib.sha256(raw).hexdigest()
        matches=[p for p in d.get('products',[]) if row['brand'].upper()==p.get('brand_name','').upper()]
        approvals=[s for s in d.get('submissions',[]) if s.get('submission_type')=='ORIG' and s.get('submission_status')=='AP' and s.get('submission_status_date')]
        v.update(products=[{'brand_name':p.get('brand_name'),'marketing_status':p.get('marketing_status')} for p in matches],original_approval_date=min((x['submission_status_date'] for x in approvals),default=None),status='verified' if d.get('application_number')==n and matches and approvals else 'unresolved')
    except Exception as e:v.update(status='unavailable',error=str(e))
    print(row['brand'],v.get('status'),v.get('original_approval_date'),flush=True)
    return {row['brand']:v}
with ThreadPoolExecutor(max_workers=4) as pool: checks=list(pool.map(fetch,rows))
out={}
for x in checks:
    if x:out.update(x)
(P/'approval-data.json').write_text(json.dumps(out,indent=2),encoding='utf8')
