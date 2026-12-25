"""Retrieve only identified public inputs and validate against the portfolio manifest."""
import pathlib,hashlib,json,subprocess,urllib.request,sys,shutil
import pandas as pd
B=pathlib.Path(__file__).resolve().parent;P=B.parents[1]/'docs'/'works'/'aidd'/'provenance.json'
M=json.loads(P.read_text(encoding='utf-8'))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def get(url,dest,expected=None):
    dest=pathlib.Path(dest);dest.parent.mkdir(parents=True,exist_ok=True)
    if dest.exists() and (expected is None or sha(dest)==expected):return
    part=dest.with_suffix(dest.suffix+'.part')
    with urllib.request.urlopen(url,timeout=180) as a,part.open('wb') as f:shutil.copyfileobj(a,f,1024*1024)
    if expected and sha(part)!=expected:raise ValueError(f'Checksum mismatch {dest.name}')
    part.replace(dest);print(dest.name,sha(dest),flush=True)
def main():
    for task,x in M['datasets'].items():
      if task=='Hepatocyte clearance':
        p=B/'data'/'ADME-maomlab.parquet';get(x['url'],p,M['adme_parquet_sha256'])
        d=pd.read_parquet(p);dest=B/'data'/x['filename'];d[d.Task=='clearance_hepatocyte_az'][['SMILES','Y']].to_csv(dest,index=False)
        if sha(dest)!=x['sha256']:raise ValueError('Hepatocyte CSV extraction differs from verified snapshot')
      else:get(x['url'],B/'data'/x['filename'],x['sha256'])
    f=M['model']['ChemFMv2'];rev=f['revision']
    for n in ['config.json','tokenizer.json','tokenizer_config.json','special_tokens_map.json','pytorch_model.bin']:
      get(f"https://huggingface.co/ChemFM/ChemFMv2-20M/resolve/{rev}/{n}",B/'model'/n,f['sha256'] if n.endswith('.bin') else None)
    k=M['model']['KERMT v2'];get(f"https://huggingface.co/nvidia/NV-KERMT-70M-v2/resolve/{k['revision']}/kermt_contrastive_v2.0.pt",B/'kermt-model'/'kermt.pt',k['sha256'])
    if not(B/'kermt-source').exists():
      subprocess.run(['git','clone','--depth','1','--branch','v2.0.0','https://github.com/NVIDIA-BioNeMo/KERMT.git',str(B/'kermt-source')],check=True)
    assert subprocess.check_output(['git','-C',str(B/'kermt-source'),'rev-parse','HEAD'],text=True).strip()==k['source_commit']
    get('https://files.rcsb.org/download/3HS4.pdb',B/'data'/'3hs4.pdb',M['structure']['3HS4'])
    get('https://files.rcsb.org/ligands/download/AZM_ideal.sdf',B/'data'/'AZM_ideal.sdf',M['structure']['AZM_ideal'])
    d=M['structure']['1IEP'];root=f"https://raw.githubusercontent.com/rwxayheee/Meeko/{d['tutorial_commit']}/example/tutorial1/input_files/"
    get(root+'1iep_protein.pdb',B/'docking'/'1iep_protein.pdb',d['receptor'])
    get(root+'xray-imatinib.pdb',B/'docking'/'xray-imatinib.pdb',d['crystal'])
    get('https://files.rcsb.org/ligands/download/STI_ideal.sdf',B/'docking'/'STI_ideal.sdf',d['template'])
    (B/'docking'/'tutorial-revision.txt').write_text(d['tutorial_commit'])
    if sys.platform.startswith('win'):get('https://github.com/ccsb-scripps/AutoDock-Vina/releases/download/v1.2.7/vina_1.2.7_win.exe',B/'docking'/'vina.exe',d['Vina'])
    else:print('Provide the official Vina 1.2.7 platform binary as docking/vina.exe (executable) and record its local SHA-256.')
    print('Verified inputs ready. Run analysis scripts separately.')
if __name__=='__main__':main()
