import json,hashlib,datetime,re,html
from pathlib import Path
from urllib.request import Request,urlopen
from concurrent.futures import ThreadPoolExecutor
base=Path(__file__).resolve().parents[2]/'docs/works/aidd'
d=json.loads((base/'mechanism-labels.json').read_text(encoding='utf8'))
def check(row):
    s=row.get('selected')
    if not s:return row
    v=row.get('dailymed',{}); v['checked_utc']=datetime.datetime.now(datetime.timezone.utc).isoformat()
    v['label_page']=s['label_source']
    try:
        with urlopen(Request(s['label_source'],headers={'Accept':'text/html','User-Agent':'Mozilla/5.0'}),timeout=22) as r:
            raw=r.read();v['page_http_status']=r.status
        txt=raw.decode('utf8','replace')
        title=re.search(r'<title>(.*?)</title>',txt,re.S|re.I)
        title=html.unescape(title.group(1)).strip() if title else ''
        match=re.search(r'/dailymed/getFile\.cfm\?setid=([a-f0-9-]+)&amp;type=pdf',txt,re.I)
        if not match:match=re.search(r'/dailymed/labelrss\.cfm\?setid=([a-f0-9-]+)',txt,re.I)
        date=re.search(r'<p class="date">Updated\s*(.*?)</p>',txt,re.S|re.I)
        date=re.sub('<[^>]+>',' ',date.group(1)).strip() if date else None
        v.update(title=title,page_sha256=hashlib.sha256(raw).hexdigest(),page_set_id=match.group(1) if match else None,page_updated_date=date)
        if title.startswith('DailyMed - ') and match and match.group(1).lower()==s['set_id'].lower():
            v['status']='set_id_verified';v['verification_method']='DailyMed label HTML title and document download/RSS set ID';v['version_relation']='not verified from HTML'
        else:v['status']='page_identifier_unresolved'
    except Exception as e:v['page_error']=str(e)
    row['dailymed']=v
    return row
with ThreadPoolExecutor(max_workers=4) as p:d['records']=list(p.map(check,d['records']))
(base/'mechanism-labels.json').write_text(json.dumps(d,indent=2),encoding='utf8')
for r in d['records']:print(r['drug'],r.get('dailymed',{}).get('status'),r.get('dailymed',{}).get('page_updated_date'),flush=True)
