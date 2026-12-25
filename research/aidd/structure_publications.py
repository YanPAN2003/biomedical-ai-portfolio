"""Create citation and experimental-method dossiers directly from archived PDB records."""
from pathlib import Path
import csv,json,gzip,hashlib,re
B=Path(__file__).resolve().parent;D=B/'atlas-data';O=B/'output'
def main():
 a=json.loads((O/'atlas-expanded.json').read_text(encoding='utf8'));out={}
 for c in a['cases']:
  raw=gzip.decompress((D/(c['id']+'.pdb.gz')).read_bytes());assert hashlib.sha256(raw).hexdigest()==c['pdb_sha256'],c['id']
  rows=raw.decode('ascii','replace').splitlines()
  def field(prefix):return ' '.join(l[len(prefix):].strip() for l in rows if l.startswith(prefix))
  j={}
  for k in ['AUTH','TITL','REF ','REFN','PMID','DOI ']:
   parts=[l[19:].strip() for l in rows if l.startswith('JRNL        '+k)]
   j[k.strip()]=' '.join(parts)
  doi=j['DOI'].strip();pmid=j['PMID'].strip()
  if not re.fullmatch(r'10\.\d{4,9}/\S+',doi,re.I):doi=''
  if not pmid.isdigit():pmid=''
  m=field('EXPDTA');title=field('TITLE ')
  out[c['id']]={'pdb':c['id'],'gene':c['gene'],'drug':c['drug'],'method':m,'title':title,'publication_title':j['TITL'],'authors':j['AUTH'],'journal_reference':j['REF'],'doi':doi,'pmid':pmid,'source':'https://www.rcsb.org/structure/'+c['id'],'pdb_sha256':c['pdb_sha256'],'resolution_A':c['resolution'],'experimental_organism':c['species'],'target_annotation_organism':'Homo sapiens','archive_doi':'10.2210/pdb'+c['id'].lower()+'/pdb','article_doi':doi}
 (O/'structure-publications.json').write_text(json.dumps({'method':'PDB archived JRNL/EXPDTA records; verified exact source SHA256','records':out},ensure_ascii=False,separators=(',',':')),encoding='utf8')
 with (O/'structure-publications.csv').open('w',encoding='utf-8-sig',newline='') as f:
  z=csv.DictWriter(f,fieldnames=list(next(iter(out.values()))));z.writeheader();z.writerows(out.values())
 print('records',len(out),'DOI',sum(bool(x['doi']) for x in out.values()),'PMID',sum(bool(x['pmid']) for x in out.values()),'methods',sorted(set(x['method'] for x in out.values())))
if __name__=='__main__':main()
