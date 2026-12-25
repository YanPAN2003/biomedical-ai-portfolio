"""Bounded public target annotations from Open Targets, exact approved symbol."""
import json,pathlib,urllib.request,time,datetime
B=pathlib.Path(__file__).resolve().parent;OUT=B/'output';URL='https://api.platform.opentargets.org/api/v4/graphql'
SEARCH='query($q:String!){search(queryString:$q,entityNames:["target"],page:{index:0,size:8}){total hits{id name entity}}}'
TARGET='query($id:String!){target(ensemblId:$id){id approvedSymbol approvedName biotype tractability{label modality value} associatedDiseases(page:{index:0,size:5}){count rows{score disease{id name}}}}}'
def post(q,variables):
    body=json.dumps({'query':q,'variables':variables}).encode()
    req=urllib.request.Request(URL,data=body,headers={'Content-Type':'application/json','User-Agent':'AIDD-ATLAS-research-portfolio/1.0'},method='POST')
    with urllib.request.urlopen(req,timeout=40) as f:resp=json.load(f)
    if resp.get('errors'):raise RuntimeError(resp['errors'])
    return resp['data']
def main():
    results={};symbols=['CA2','ABL1','DPP4','HMGCR','DHFR','PTGS2']
    for sym in symbols:
        try:
            v=post(SEARCH,{'q':sym})['search'];hit=next(h for h in v['hits']if h['name'].upper()==sym and h['entity']=='target')
            target=post(TARGET,{'id':hit['id']})['target']
            assert target['approvedSymbol']==sym
            results[sym]=target;print(sym,target['id'],len(target['associatedDiseases']['rows']),flush=True);time.sleep(.5)
        except Exception as e:
            print(sym,'ERROR',str(e)[:350],flush=True)
    if results:
      (OUT/'target_evidence.json').write_text(json.dumps({'endpoint':URL,'accessed_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'search_query':SEARCH,'target_query':TARGET,'records':results,'scope':'Exact human symbol; top five associations per target; no inference of causality or candidate prioritization.'},ensure_ascii=False,separators=(',',':')),encoding='utf8')
if __name__=='__main__':main()
