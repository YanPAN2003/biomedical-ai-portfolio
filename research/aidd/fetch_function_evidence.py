import json,pathlib,urllib.request,concurrent.futures,time,gzip
B=pathlib.Path(__file__).parent;D=B/'function-data';D.mkdir(exist_ok=True)
# Reviewed reference proteins for benign optical reporters and physiological transport/storage.
C=[('P42212','1EMA','Fluorescence','绿色荧光','Green fluorescent protein'),('Q9U6Y8','1G7K','Fluorescence','红色荧光','Red fluorescent protein'),('P08659','1LCI','Bioluminescence','生物发光','Firefly luciferase'),('P02144','3RGK','Oxygen storage','氧气储存','Human myoglobin'),('P02768','1AO6','Molecular transport','分子运输','Human serum albumin'),('P02794','2FHA','Iron storage','铁储存','Human ferritin heavy chain'),('P68871','2HHB','Oxygen transport','氧气运输','Human hemoglobin beta')]
def get(url):
 for i in range(3):
  try:
   with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'ATLAS educational structure evidence/1.0'}),timeout=30) as f:return f.read()
  except Exception:
   if i==2:raise
   time.sleep(1)
def run(c):
 u,p,fn,zh,name=c
 try:
  uni=json.loads(get('https://rest.uniprot.org/uniprotkb/'+u+'.json'))
  af=json.loads(get('https://alphafold.ebi.ac.uk/api/prediction/'+u))
  pred=next(v for v in af if v.get('uniprotAccession')==u and v.get('pdbUrl'))
  raw=get(pred['pdbUrl']); exp=gzip.decompress(get('https://files.rcsb.org/download/'+p+'.pdb.gz'))
  (D/(u+'.json')).write_text(json.dumps(uni),encoding='utf8');(D/(u+'-af.json')).write_text(json.dumps(pred),encoding='utf8');(D/(u+'-af.pdb')).write_bytes(raw);(D/(p+'.pdb')).write_bytes(exp)
  txt=exp.decode('ascii','replace');print(u,p,uni['proteinDescription']['recommendedName']['fullName']['value'],uni['organism']['scientificName'],[l.strip() for l in txt.splitlines() if l.startswith('DBREF')][:3],pred.get('latestVersion'),flush=True)
 except Exception as e:print('FAILED',u,p,type(e).__name__,str(e)[:120],flush=True)
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:list(ex.map(run,C))
