import json,hashlib,datetime,re,html
from pathlib import Path
from urllib.request import Request,urlopen
from concurrent.futures import ThreadPoolExecutor
P=Path(__file__).parent
source=json.loads((P/'source-review.json').read_text(encoding='utf8')); summaries=json.loads((P/'modality-summaries.json').read_text(encoding='utf-8-sig'))
def verify(row):
    v={'checked_utc':datetime.datetime.now(datetime.timezone.utc).isoformat()}
    try:
        with urlopen(Request(row['url'],headers={'Accept':'text/html','User-Agent':'Mozilla/5.0'}),timeout=22) as r: raw=r.read();v['http_status']=r.status
        text=raw.decode('utf8','replace')
        t=re.search('<title>(.*?)</title>',text,re.S|re.I);title=html.unescape(t.group(1)).strip() if t else ''
        m=re.search(r'/dailymed/getFile\.cfm\?setid=([a-f0-9-]+)&amp;type=pdf',text,re.I) or re.search(r'/dailymed/labelrss\.cfm\?setid=([a-f0-9-]+)',text,re.I)
        date=re.search(r'<p class="date">Updated\s*(.*?)</p>',text,re.S|re.I)
        v.update(title=title,sha256=hashlib.sha256(raw).hexdigest(),set_id=m.group(1) if m else None,updated_date=re.sub('<[^>]+>',' ',date.group(1)).strip() if date else None)
        v['status']='set_id_verified' if title.startswith('DailyMed - ') and row['brand'].lower() in title.lower() and m and m.group(1).lower()==row['set_id'].lower() else 'page_identifier_unresolved'
    except Exception as e:v.update(status='unavailable',error=str(e))
    return v
valid=[r for r in source if r['brand'] in summaries and 'sections' in r]
with ThreadPoolExecutor(max_workers=4) as pool: checks=list(pool.map(verify,valid))
rows=[]
for r,check in zip(valid,checks):
    r['source_section_sha256']={k:hashlib.sha256(json.dumps(v,ensure_ascii=False).encode()).hexdigest() for k,v in r.pop('sections').items()}
    for key,pair in zip(('indication','components','mechanism'),summaries[r['brand']]):r[key]={'en':pair[0],'zh':pair[1]}
    r['dailymed']=check
    rows.append(r)
    print(r['brand'],check['status'],flush=True)
out={'schema':'atlas-approved-modality-evidence-v1','accessed_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'scope':'Selected U.S. drug label indication summaries (not exhaustive), product components and described mechanism. Labels are sampled by exact brand name from the latest five SPL records. Label dates are effective dates, not original approval dates. Components are identities stated by the label, not synthesis instructions. No novel design predictions.','records':rows,'unmatched_queries':[{'brand':r['brand'],'modality':r['modality'],'query':r['query'],'status':'no qualifying label found in bounded query'} for r in source if r['brand'] not in summaries]}
(P/'modality-data.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf8')
