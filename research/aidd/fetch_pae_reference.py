"""Fetch the exact seven versioned AFDB v6 PAE matrices from the established reference panel."""
from pathlib import Path
from urllib.request import Request,urlopen
import base64,datetime,hashlib,json,re,time
from concurrent.futures import ThreadPoolExecutor
R=Path(__file__).resolve().parents[2]
D=R/'docs/works/aidd'
models=json.loads((D/'function-structures.json').read_text(encoding='utf8'))['models']
def sha(b):return hashlib.sha256(b).hexdigest()
def fetch(c):
    u=c['accession']; n=c['pred_ca']; url=c['pae_url']
    assert re.fullmatch(r'https://alphafold\.ebi\.ac\.uk/files/AF-'+u+r'-F1-predicted_aligned_error_v6\.json',url)
    assert [int(x[0]) for x in c['prediction_ca']]==list(range(1,n+1))
    for attempt in range(2):
        try:
            with urlopen(Request(url,headers={'Accept':'application/json'}),timeout=45) as resp:
                raw=resp.read()
                assert resp.geturl()==url
            break
        except Exception:
            if attempt:raise
            time.sleep(2)
    d=json.loads(raw)
    assert isinstance(d,list) and len(d)==1
    v=d[0]; m=v['predicted_aligned_error']
    assert len(m)==n and all(len(row)==n for row in m)
    assert all(type(x) is int and 0<=x<=255 for row in m for x in row)
    b=bytes(x for row in m for x in row)
    assert len(b)==n*n and all(b[i*n+j]==m[i][j] for i in range(n) for j in range(n))
    out={'accession':u,'version':6,'model':'AF-'+u+'-F1','length':n,'entries':len(b),'source':url,'source_sha256':sha(raw),'matrix_sha256':sha(b),'max_possible_A':v['max_predicted_aligned_error'],'mean_A':round(sum(b)/len(b),4),'observed_max_A':max(b),'encoding':'uint8 row-major base64; exact AFDB integer Angstrom values; row = aligned residue, column = error residue','retrieved_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'matrix_b64':base64.b64encode(b).decode('ascii')}
    (D/f'pae-{u}.json').write_text(json.dumps(out,separators=(',',':')),encoding='utf8')
    print(u,n,len(b),out['mean_A'],flush=True)
    return {k:v for k,v in out.items() if k!='matrix_b64'}
if __name__=='__main__':
    assert len(models)==7
    with ThreadPoolExecutor(max_workers=3) as pool: records=list(pool.map(fetch,models))
    assert len({x['accession'] for x in records})==7
    receipt={'source':'AlphaFold DB v6, seven curated reference models','documentation':'https://alphafold.ebi.ac.uk/faq','citation':'AlphaFold Protein Structure Database, EMBL-EBI and Google DeepMind','models':records,'total_residue_pairs':sum(x['entries'] for x in records),'retrieval':'Seven targeted version-pinned matrix URLs, no pagination. Exact integer preservation; all matrix dimensions checked against existing reference C-alpha index.'}
    (D/'pae-verification.json').write_text(json.dumps(receipt,separators=(',',':')),encoding='utf8')
    print('TOTAL',receipt['total_residue_pairs'],flush=True)
