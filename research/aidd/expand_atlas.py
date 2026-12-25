import pathlib,json,urllib.request,concurrent.futures,time,datetime,sys
B=pathlib.Path(__file__).resolve().parent; DATA=B/'atlas-data';OUT=B/'output'
EXTRA=[
 ('1M17','AQ4','Erlotinib','厄洛替尼','EGFR','Epidermal growth factor receptor','表皮生长因子受体','Oncology','protein kinase'),
 ('2ITY','IRE','Gefitinib','吉非替尼','EGFR','Epidermal growth factor receptor','表皮生长因子受体','Oncology','protein kinase'),
 ('2XP2','VGH','Crizotinib','克唑替尼','ALK','Anaplastic lymphoma kinase','间变性淋巴瘤激酶','Oncology','protein kinase'),
 ('3OG7','032','Vemurafenib','维莫非尼','BRAF','BRAF V600E kinase','BRAF V600E 激酶','Oncology','protein kinase'),
 ('5DS3','09L','Olaparib','奥拉帕利','PARP1','Poly(ADP-ribose) polymerase 1','聚ADP核糖聚合酶1','Oncology','transferase'),
 ('5L2I','LQQ','Palbociclib','哌柏西利','CDK6','Cyclin-dependent kinase 6','细胞周期蛋白依赖性激酶6','Oncology','protein kinase'),
 ('1T69','SHH','Vorinostat','伏立诺他','HDAC8','Histone deacetylase 8','组蛋白去乙酰化酶8','Oncology','deacetylase'),
 ('3ERT','OHT','4-Hydroxytamoxifen','4-羟基他莫昔芬','ESR1','Estrogen receptor alpha','雌激素受体α','Oncology','nuclear receptor'),
 ('3CS9','NIL','Nilotinib','尼洛替尼','ABL1','ABL1 tyrosine kinase','ABL1 酪氨酸激酶','Oncology','protein kinase'),
 ('4EY7','E20','Donepezil','多奈哌齐','ACHE','Acetylcholinesterase','乙酰胆碱酯酶','Neurology','hydrolase'),
 ('2V5Z','SAG','Safinamide','沙芬酰胺','MAOB','Monoamine oxidase B','单胺氧化酶B','Neurology','oxidoreductase'),
 ('2V0Z','C41','Aliskiren','阿利吉仑','REN','Renin','肾素','Cardiovascular','protease'),
 ('1O86','LPR','Lisinopril','赖诺普利','ACE','Angiotensin-converting enzyme','血管紧张素转换酶','Cardiovascular','metalloprotease'),
 ('1UZE','EAL','Enalaprilat','依那普利拉','ACE','Angiotensin-converting enzyme','血管紧张素转换酶','Cardiovascular','metalloprotease'),
 ('2P16','GG2','Apixaban','阿哌沙班','F10','Coagulation factor X','凝血因子X','Cardiovascular','protease'),
 ('2W26','RIV','Rivaroxaban','利伐沙班','F10','Coagulation factor X','凝血因子X','Cardiovascular','protease'),
 ('1UDT','VIA','Sildenafil','西地那非','PDE5A','Phosphodiesterase 5A','磷酸二酯酶5A','Cardiovascular','hydrolase'),
 ('3DZY','BRL','Rosiglitazone','罗格列酮','PPARG','PPAR gamma','过氧化物酶体增殖物激活受体γ','Metabolic','nuclear receptor'),
 ('7VSI','7R3','Empagliflozin','恩格列净','SLC5A2','Sodium-glucose cotransporter 2','钠葡萄糖协同转运蛋白2','Metabolic','transporter')]
def fetch(v):
 pdb,lig=v[:2];DATA.mkdir(exist_ok=True); pf=DATA/f'{pdb}.pdb.gz'
 if not pf.exists():
  with urllib.request.urlopen('https://files.rcsb.org/download/'+pdb+'.pdb.gz',timeout=45) as q: pf.write_bytes(q.read())
 f=DATA/f'{lig}_ideal.sdf'
 if f.exists():return
 for attempt in range(3):
  try:
   with urllib.request.urlopen('https://files.rcsb.org/ligands/download/'+lig+'_ideal.sdf',timeout=30) as q: b=q.read()
   if b'$$$$' not in b:raise ValueError('Invalid SDF')
   f.write_bytes(b);return
  except Exception as e:
   if attempt==2: print('SDF ERROR',lig,e,flush=True)
   time.sleep(1)
if __name__=='__main__':
 with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:list(pool.map(fetch,EXTRA))
 import target_atlas as a
 from rdkit import Chem,RDConfig,DataStructs
 from rdkit.Chem import ChemicalFeatures,rdFingerprintGenerator
 factory=ChemicalFeatures.BuildFeatureFactory(str(pathlib.Path(RDConfig.RDDataDir)/'BaseFeatures.fdef'))
 base=json.loads((OUT/'atlas.json').read_text(encoding='utf8'))
 cases=base['cases'][:6]
 for c,group in zip(cases,['Other','Oncology','Metabolic','Cardiovascular','Oncology','Inflammation']):c['category']=group;c['evidence_level']='benchmark reference'
 for p,l,n,z,g,pr,pz,group,family in EXTRA:
  try:
   c=a.process((p,l,n,z,g,pr,pz,'Homo sapiens','Human','A',family),factory)
   if 'HOMO SAPIENS' not in c['organism_record'].upper():raise ValueError('human species not verified')
   if not c['residues']:raise ValueError('no protein contacts')
   c['category']=group;c['evidence_level']='crystal reference';cases.append(c)
  except Exception as e:print('EXCLUDED',p,l,e,flush=True)
 fp=rdFingerprintGenerator.GetMorganGenerator(radius=2,fpSize=1024)
 fps=[fp.GetFingerprint(Chem.MolFromSmiles(c['canonical']))for c in cases];sim=[[round(DataStructs.TanimotoSimilarity(a,b),4)for b in fps]for a in fps]
 base['cases']=cases;base['similarity']=sim
 (OUT/'atlas-expanded.json').write_text(json.dumps(base,ensure_ascii=False,separators=(',',':')),encoding='utf8')
 print('CASES',len(cases),'GENES',len(set(x['gene'] for x in cases)),flush=True)
 import target_evidence as ot
 source=json.loads((OUT/'target_evidence.json').read_text(encoding='utf8'));records=source['records']
 for sym in dict.fromkeys(c['gene'] for c in cases):
  if sym in records:continue
  try:
   h=ot.post(ot.SEARCH,{'q':sym})['search'];hit=next(v for v in h['hits'] if v['name'].upper()==sym and v['entity']=='target');t=ot.post(ot.TARGET,{'id':hit['id']})['target'];assert t['approvedSymbol']==sym;records[sym]=t;print('TARGET',sym,t['id'],flush=True)
  except Exception as e:print('TARGET ERROR',sym,str(e)[:130],flush=True)
  time.sleep(.4)
 source['accessed_utc']=datetime.datetime.now(datetime.timezone.utc).isoformat()
 (OUT/'target-expanded.json').write_text(json.dumps(source,ensure_ascii=False,separators=(',',':')),encoding='utf8')
