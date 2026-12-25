from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.request import Request,urlopen
from urllib.parse import urlencode
from urllib.error import HTTPError
import json,hashlib,datetime,re,time
D=Path(__file__).resolve().parents[2]/'docs/works/aidd'
W=D
cases=json.loads((D/'atlas.json').read_text(encoding='utf8'))['cases']
def fetch(c):
    name=c['drug'].upper()
    # Targeted sample, not exhaustive all label versions. Names matching as prefix are explicitly distinguished as source name variants.
    assert re.fullmatch('[A-Z0-9 -]+',name)
    query={'search':f'openfda.substance_name:"{name}"','limit':5,'sort':'effective_time:desc'}
    url='https://api.fda.gov/drug/label.json?'+urlencode(query)
    raw=None
    for attempt in range(2):
        try:
            with urlopen(Request(url,headers={'Accept':'application/json'}),timeout=25) as response:raw=response.read()
            break
        except HTTPError as e:
            if e.code==404:
                return {'pdb':c['id'],'drug':c['drug'],'status':'no_api_result','query':url,'matched_labels':0,'retrieved':0}
            if attempt: return {'pdb':c['id'],'drug':c['drug'],'status':'http_error','query':url,'error':str(e)}
            time.sleep(2)
        except Exception as e:
            if attempt:return {'pdb':c['id'],'drug':c['drug'],'status':'network_error','query':url,'error':str(e)}
            time.sleep(2)
    doc=json.loads(raw)
    results=doc.get('results',[]);out=[]
    for v in results:
        f=v.get('openfda',{});subs=f.get('substance_name',[])
        if len(subs)!=1:continue
        s=subs[0].upper()
        if s!=name and not s.startswith(name+' '):continue
        if not v.get('set_id'):continue
        sections={k:bool(v.get(k)) for k in ['indications_and_usage','mechanism_of_action','clinical_pharmacology','clinical_studies','description','contraindications']}
        out.append({'status':'exact source substance name' if s==name else 'source substance name variant','substance':subs[0],'generic_name':f.get('generic_name',[]),'brand_name':f.get('brand_name',[]),'route':f.get('route',[]),'application_number':f.get('application_number',[]),'product_type':f.get('product_type',[]),'effective_date':v.get('effective_time'),'set_id':v['set_id'],'label_id':v.get('id'),'version':v.get('version'),'sections_present':sections,'label_source':'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid='+v['set_id']})
    selected=next((x for x in out if x['sections_present']['indications_and_usage'] and x['sections_present']['mechanism_of_action']),out[0] if out else None)
    return {'pdb':c['id'],'drug':c['drug'],'status':'matched_label' if selected else 'no_single_substance_match_in_sample','query':url,'api_total':doc.get('meta',{}).get('results',{}).get('total'),'retrieved':len(results),'matched_labels':len(out),'source_sha256':hashlib.sha256(raw).hexdigest(),'selected':selected}
if __name__=='__main__':
    with ThreadPoolExecutor(max_workers=3) as pool:
        rows=list(pool.map(fetch,cases))
    for v in rows:print(v['pdb'],v['drug'],v['status'],v.get('retrieved'),v.get('matched_labels'),flush=True)
    result={'source':'https://open.fda.gov/apis/drug/label/','retrieved_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'scope':'Targeted latest-five OpenFDA SPL sample, single listed substance with exact source name or explicit name variant; a regulatory-label record is not proof of experimental target binding. No prescribing guidance or extracted clinical recommendations. Missing result means this query did not establish a match.','records':rows}
    (W/'mechanism-labels.json').write_text(json.dumps(result,indent=2),encoding='utf8')
