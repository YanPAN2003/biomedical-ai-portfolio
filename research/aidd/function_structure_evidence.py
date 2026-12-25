"""Known, non-engineered reference function-to-structure explorer; no sequence design."""
import pathlib,json,hashlib,numpy as np
B=pathlib.Path(__file__).resolve().parent;D=B/'function-data';O=B/'output'
C=[('P42212','1EMA','fluorescence','绿色荧光','Green fluorescent protein'),('Q9U6Y8','1G7K','fluorescence','红色荧光','Red fluorescent protein'),('P08659','1LCI','bioluminescence','生物发光','Firefly luciferase'),('P02144','3RGK','oxygen-storage','氧气储存','Human myoglobin'),('P02768','1AO6','molecular-transport','分子运输','Human serum albumin'),('P02794','2FHA','iron-storage','铁储存','Human ferritin heavy chain'),('P68871','2HHB','oxygen-transport','氧气运输','Human hemoglobin beta')]
AA=dict(zip('ALA ARG ASN ASP CYS GLN GLU GLY HIS ILE LEU LYS MET PHE PRO SER THR TRP TYR VAL'.split(),'ARNDCQEGHILKMFPSTWYV'))
def parse(raw,chain=None):
 rows=[]
 for l in raw.decode('ascii','replace').splitlines():
  if l.startswith('ENDMDL'):break
  if not l.startswith('ATOM  ') or l[12:16].strip()!='CA' or l[16] not in ' A' or (chain is not None and l[21]!=chain):continue
  aa=AA.get(l[17:20]);
  if aa is None:continue
  xyz=[float(l[x:x+8]) for x in (30,38,46)]
  rows.append({'n':int(l[22:26]),'ins':l[26].strip(),'res':aa,'xyz':xyz,'bf':float(l[60:66]),'chain':l[21]})
 return rows
def align(a,b):
 # Deterministic global sequence alignment of reference structures; exact pairs only.
 n,m=len(a),len(b); score=np.zeros((n+1,m+1),dtype=np.int16); trace=np.zeros((n+1,m+1),dtype=np.uint8)
 score[:,0]=-2*np.arange(n+1);score[0,:]=-2*np.arange(m+1)
 for i in range(1,n+1):
  for j in range(1,m+1):
   v=(int(score[i-1,j-1])+(3 if a[i-1]==b[j-1] else -2),int(score[i-1,j])-2,int(score[i,j-1])-2)
   k=max(range(3),key=lambda x:v[x]);score[i,j]=v[k];trace[i,j]=k
 i,j=n,m;pairs=[]
 while i and j:
  k=trace[i,j]
  if k==0:
   if a[i-1]==b[j-1]:pairs.append((i-1,j-1))
   i-=1;j-=1
  elif k==1:i-=1
  else:j-=1
 return pairs[::-1]
def main():
 cases=[]
 for u,p,category,zh,name in C:
  uni=json.loads((D/(u+'.json')).read_text());af=json.loads((D/(u+'-af.json')).read_text());rb=(D/(u+'-af.pdb')).read_bytes();eb=(D/(p+'.pdb')).read_bytes()
  aliases={u,*uni.get('secondaryAccessions',[])};chains=[l[12] for l in eb.decode('ascii','replace').splitlines() if l.startswith('DBREF ') and l[26:32].strip()=='UNP' and l[33:41].strip() in aliases]
  # PDB DBREF fixed-width accession checked against primary or reviewed UniProt aliases.
  if not chains:
   chains=[l.split()[2] for l in eb.decode('ascii','replace').splitlines() if l.startswith('DBREF ') and 'UNP' in l.split() and l.split()[l.split().index('UNP')+1] in aliases]
  assert chains,(u,p,'No mapped chain')
  chain=chains[0];pred=parse(rb);exp=parse(eb,chain);pairs=align(''.join(x['res'] for x in pred),''.join(x['res'] for x in exp));assert len(pairs)>=40
  A=np.array([pred[i]['xyz']for i,j in pairs]);B0=np.array([exp[j]['xyz']for i,j in pairs]);midA=A.mean(0);midB=B0.mean(0);P=A-midA;Q=B0-midB;U,S,V=np.linalg.svd(P.T@Q);M=np.eye(3);M[-1,-1]=np.sign(np.linalg.det(U@V));R=U@M@V;A2=P@R+midB;err=np.linalg.norm(A2-B0,axis=1);rms=float(np.sqrt(np.mean(err**2)))
  pxyz=np.array([v['xyz']for v in pred]);exyz=np.array([v['xyz']for v in exp]);aligned=(pxyz-midA)@R+midB
  func=next((x['texts'][0]['value'] for x in uni.get('comments',[]) if x['commentType']=='FUNCTION' and x.get('texts')),name)
  out={'accession':u,'pdb':p,'name':name,'category':category,'zh':zh,'official_name':uni['proteinDescription']['recommendedName']['fullName']['value'],'species':uni['organism']['scientificName'],'function_annotation':func,'annotation_source':'https://www.uniprot.org/uniprotkb/'+u+'/entry','alphafold_source':'https://alphafold.ebi.ac.uk/entry/'+u,'pdb_source':'https://www.rcsb.org/structure/'+p,'prediction_provider':af['providerId'],'prediction_tool':af['toolUsed'],'prediction_version':af['latestVersion'],'prediction_date':af['modelCreatedDate'],'af_pdb_url':af['pdbUrl'],'pae_url':af.get('paeDocUrl'),'plddt_mean':round(float(np.mean([v['bf'] for v in pred])),2),'plddt_ge90':round(float(np.mean([v['bf']>=90 for v in pred]))*100,1),'reference_chain':chain,'matched_ca':len(pairs),'pred_ca':len(pred),'exp_ca':len(exp),'matched_reference_fraction':round(len(pairs)/len(exp),4),'rmsd_A':round(rms,3),'median_deviation_A':round(float(np.median(err)),3),'pdb_sha256':hashlib.sha256(eb).hexdigest(),'af_sha256':hashlib.sha256(rb).hexdigest(),'prediction_ca':[[v['n'],*map(lambda x:round(float(x),3),xyz),v['bf']] for v,xyz in zip(pred,aligned)],'experiment_ca':[[v['n'],*map(lambda x:round(float(x),3),v['xyz'])]for v in exp],'matched_deviations':[[pred[i]['n'],exp[j]['n'],round(float(d),3),pred[i]['bf']]for (i,j),d in zip(pairs,err)]}
  cases.append(out);print(u,p,chain,len(pairs),len(exp),round(rms,3),out['plddt_mean'],flush=True)
 (O/'function-structures.json').write_text(json.dumps({'scope':'Curated reference annotation and existing AlphaFold structure predictions; sequence-matched CA alignment to experimental PDB chains; not novel sequence generation or prospective validation.','models':cases},ensure_ascii=False,separators=(',',':')),encoding='utf8')
if __name__=='__main__':main()
