"""Unconditional SMILES model sampling: aggregate chemical validity/diversity only."""
import argparse,json,time,math,os,hashlib
import numpy as np, torch
from transformers import AutoTokenizer,AutoConfig,AutoModelForCausalLM
from rdkit import Chem
from rdkit.Chem import Descriptors
from benchmark import BASE,OUT,MODEL,MODELS,DATA,load_dataset,scaff,SEED
def main():
  p=argparse.ArgumentParser();p.add_argument('--n',type=int,default=256);p.add_argument('--default-config',action='store_true');a=p.parse_args()
  torch.set_num_threads(min(6,os.cpu_count() or 2))
  tok=AutoTokenizer.from_pretrained(MODEL,local_files_only=True)
  config=AutoConfig.from_pretrained(MODEL,local_files_only=True)
  net=AutoModelForCausalLM.from_config(config)
  w=torch.load(MODEL/'pytorch_model.bin',weights_only=True,map_location='cpu')
  for k in list(w):
    if k.endswith('.rotary_emb.inv_freq'):
      expected=1/(10000.0**(torch.arange(0,64,2,dtype=torch.float32)/64))
      assert torch.allclose(w[k].float(),expected,atol=1e-6,rtol=1e-5)
      del w[k]
  net.load_state_dict(w,strict=True);net.eval()
  seen=set()
  for task in MODELS:
    if (DATA/MODELS[task][0]).exists():seen.update(load_dataset(task)[0].smiles)
  resp={'scope':'Unconditional molecule-language sampling; no target, property optimization or molecule-specific outputs','model_revision':'c4010709f9626a823fca15820f6798e6ce8ad61d','benchmark_reference_unique':len(seen),'seed':SEED,'tokenizer_bos':tok.bos_token_id,'tokenizer_eos':tok.eos_token_id,'config_bos':config.bos_token_id,'config_eos':config.eos_token_id,'tokenizer_vocab':len(tok),'padded_model_vocab':config.vocab_size,'temperatures':[]}
  for temp in [.7,1.,1.3]:
    torch.manual_seed(SEED+int(temp*100));mols=[];raw_count=0;ended=0;invalid=0
    with torch.inference_mode():
      for size in [min(32,a.n-i) for i in range(0,a.n,32)]:
        bos=torch.full((size,1),int(config.bos_token_id if a.default_config else tok.bos_token_id),dtype=torch.long)
        out=net.generate(input_ids=bos,attention_mask=torch.ones_like(bos),max_new_tokens=128,do_sample=True,temperature=temp,top_p=.95,eos_token_id=config.eos_token_id if a.default_config else tok.eos_token_id,pad_token_id=config.pad_token_id if a.default_config else tok.eos_token_id,suppress_tokens=None if a.default_config else list(range(len(tok),config.vocab_size))+[tok.bos_token_id,tok.sep_token_id])
        for row in out:
          raw_count+=1
          if int(config.eos_token_id if a.default_config else tok.eos_token_id) in row[1:].tolist():ended+=1
          text=tok.decode(row,skip_special_tokens=True).replace(' ','').strip()
          if not text:invalid+=1;continue
          mol=Chem.MolFromSmiles(text)
          if mol is None or mol.GetNumHeavyAtoms()==0:invalid+=1;continue
          s=Chem.MolToSmiles(mol);mols.append(s)
    u=set(mols);valid=len(mols);sc=set(scaff(Chem.MolFromSmiles(s)) for s in u)
    stats={'temperature':temp,'samples':raw_count,'finished':ended,'valid':valid,'valid_fraction':valid/raw_count,'unique':len(u),'uniqueness_among_valid':len(u)/max(1,valid),'distinct_scaffolds':len(sc),'not_in_reference':len(u-seen),'not_in_reference_fraction':len(u-seen)/max(1,len(u))}
    # No raw sequences, candidates, or generated structures retained in public results.
    print(stats,flush=True);resp['temperatures'].append(stats)
  (OUT/('generation-default-config.json' if a.default_config else 'generation.json')).write_text(json.dumps(resp,separators=(',',':')),encoding='utf-8')
if __name__=='__main__':main()
