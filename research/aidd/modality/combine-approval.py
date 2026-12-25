import json,hashlib,datetime,re,html
from pathlib import Path
from urllib.request import Request,urlopen
P=Path(__file__).parent
data=json.loads((P/'modality-data.json').read_text(encoding='utf8')); app=json.loads((P/'approval-data.json').read_text(encoding='utf8'))
for row in data['records']:
    row['approval']=app[row['brand']]
    if row['dailymed']['status']=='set_id_verified':continue
    v={'checked_utc':datetime.datetime.now(datetime.timezone.utc).isoformat()}
    try:
        with urlopen(Request(row['url'],headers={'Accept':'text/html','User-Agent':'Mozilla/5.0'}),timeout=30) as r:raw=r.read();v['http_status']=r.status
        text=raw.decode('utf8','replace');title=html.unescape(re.search('<title>(.*?)</title>',text,re.S|re.I).group(1)).strip()
        m=re.search(r'/dailymed/getFile\.cfm\?setid=([a-f0-9-]+)&amp;type=pdf',text,re.I) or re.search(r'/dailymed/labelrss\.cfm\?setid=([a-f0-9-]+)',text,re.I)
        date=re.search(r'<p class="date">Updated\s*(.*?)</p>',text,re.S|re.I)
        v.update(title=title,sha256=hashlib.sha256(raw).hexdigest(),set_id=m.group(1) if m else None,updated_date=re.sub('<[^>]+>',' ',date.group(1)).strip() if date else None)
        v['status']='set_id_verified' if title.startswith('DailyMed - ') and row['brand'].lower() in title.lower() and m and m.group(1).lower()==row['set_id'].lower() else 'page_identifier_unresolved'
    except Exception as e:v.update(status='unavailable',error=str(e))
    row['dailymed']=v
    print(row['brand'],v['status'])
data['scope']+=' Original approval dates are independently verified from Drugs@FDA ORIG submission with AP status and an exact brand product match; they refer to the application, not the current selected label indications.'
(P/'modality-data.json').write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf8')
