"""Reproducible, aggregate-only BCR repertoire and fluorescent-protein benchmark."""
from __future__ import annotations
import argparse, collections, csv, gzip, hashlib, itertools, json, math, pathlib, time
import numpy as np

def sha(p):
    h=hashlib.sha256()
    with open(p,'rb') as f:
        for chunk in iter(lambda:f.read(1024*1024),b''): h.update(chunk)
    return h.hexdigest()

def fastq(path):
    with gzip.open(path,'rb') as f:
        while True:
            h=f.readline()
            if not h: break
            s=f.readline().strip(); plus=f.readline(); q=f.readline().strip()
            if not (h.startswith(b'@') and plus.startswith(b'+') and len(s)==len(q) and len(s)>0): raise ValueError("Malformed FASTQ")
            yield h.split()[0].removesuffix(b'/1').removesuffix(b'/2'),s,q

def raw_qc(r1,r2,limit=0):
    # All source read pairs unless an explicit finite pilot limit is requested.
    accum=[dict(reads=0,bases=0,q30=0,n=0,meanQ20=0,cycle_sum=None,cycle_q30=None,cycle_count=None,length=collections.Counter()) for _ in range(2)]
    pairs=0; valid_barcode_umi=0; batch=[[],[]]
    def flush(i):
        a=accum[i]
        grouped=collections.defaultdict(list)
        for s,q in batch[i]: grouped[len(s)].append((s,q))
        for n,items in grouped.items():
            seq=np.frombuffer(b''.join(s for s,q in items),dtype='S1').reshape(-1,n)
            phred=np.frombuffer(b''.join(q for s,q in items),dtype=np.uint8).reshape(-1,n).astype(np.int16)-33
            if phred.min()<0 or phred.max()>93: raise ValueError("Invalid Phred+33")
            if a['cycle_sum'] is None: a['cycle_sum']=np.zeros(n,np.int64);a['cycle_q30']=np.zeros(n,np.int64);a['cycle_count']=np.zeros(n,np.int64)
            if n>len(a['cycle_sum']):
                for key in ['cycle_sum','cycle_q30','cycle_count']: a[key]=np.pad(a[key],(0,n-len(a[key])))
            a['reads']+=len(items);a['bases']+=len(items)*n;a['q30']+=int((phred>=30).sum());a['n']+=int((seq==b'N').sum())
            a['meanQ20']+=int((phred.mean(axis=1)>=20).sum());a['length'][n]+=len(items)
            a['cycle_sum'][:n]+=phred.sum(axis=0);a['cycle_q30'][:n]+=(phred>=30).sum(axis=0);a['cycle_count'][:n]+=len(items)
        batch[i].clear()
    for x,y in itertools.zip_longest(fastq(r1),fastq(r2)):
        if x is None or y is None or x[0]!=y[0]: raise ValueError("Paired read ID / count mismatch")
        pairs+=1
        if len(x[1])>=26 and set(x[1][:26])<=set(b'ACGT'): valid_barcode_umi+=1
        for i,r in enumerate((x,y)): batch[i].append((r[1],r[2]))
        if len(batch[0])>=8192: flush(0);flush(1)
        if limit and pairs>=limit: break
    if batch[0]: flush(0);flush(1)
    out=[]
    for a in accum:
        out.append(dict(reads=a['reads'],bases=a['bases'],q30_pct=round(100*a['q30']/a['bases'],4),ambiguous_N_pct=round(100*a['n']/a['bases'],4),meanQ20_reads=a['meanQ20'],length_hist=dict(a['length']),cycle_mean_q=(a['cycle_sum']/a['cycle_count']).round(3).tolist(),cycle_q30_pct=(100*a['cycle_q30']/a['cycle_count']).round(3).tolist()))
    return dict(paired_reads=pairs,id_mismatch=0,barcode_umi_unambiguous=valid_barcode_umi,limit=limit,reads=out,sha256=[sha(r1),sha(r2)],note="10x healthy-donor BCR-enriched test subset, lane 1; barcode/UMI syntax QC only, not cell calling or assembly.")

def airr_metrics(path):
    with open(path,newline='') as f: rows=list(csv.DictReader(f,delimiter='\t'))
    ids=[r['sequence_id'] for r in rows]
    if len(ids)!=len(set(ids)): raise ValueError("duplicate sequence_id")
    locus=collections.Counter(r.get('locus') or 'unassigned' for r in rows)
    prod=[r for r in rows if r.get('productive')=='T' and r.get('locus') in {'IGH','IGK','IGL'} and r.get('junction_aa')]
    valid=collections.Counter(r['locus'] for r in prod)
    cells=collections.defaultdict(list)
    for r in prod:
        # Source FASTA records use heavy_chain_... and light_chain_... names with
        # barcode and contig suffix; do not infer a pair from row order.
        key=r['sequence_id'].split('_chain_',1)[-1].split('_contig_',1)[0]
        cells[key].append(r)
    cc=collections.Counter()
    for recs in cells.values():
        heavy=[r for r in recs if r['locus']=='IGH']; light=[r for r in recs if r['locus'] in {'IGK','IGL'}]
        cc['one_H_one_L' if len(heavy)==len(light)==1 else 'ambiguous_or_incomplete']+=1
    v=collections.Counter(r['v_call'].split(',')[0].split('*')[0] for r in prod if r.get('v_call'))
    cdrlen=collections.Counter(len(r['junction_aa']) for r in prod if r['locus']=='IGH')
    junc=collections.Counter((r['v_call'].split(',')[0].split('*')[0],r['j_call'].split(',')[0].split('*')[0],r['junction_aa']) for r in prod if r['locus']=='IGH' and r.get('v_call') and r.get('j_call'))
    n=sum(junc.values()); H=-sum((c/n)*math.log(c/n) for c in junc.values()) if n else 0
    return dict(rows=len(rows),locus=dict(locus),productive_with_junction=len(prod),productive_by_locus=dict(valid),pairs=dict(cc),productive_cell_groups=len(cells),v_gene_top=v.most_common(12),heavy_junction_length_hist=dict(sorted(cdrlen.items())),heavy_exact_vj_junction_groups=len(junc),heavy_exact_group_shannon=round(H,5),heavy_rows_for_exact_grouping=n,sha256=sha(path),note="OAS processed, paired healthy donor sequences; exact V/J+junction grouping is a deterministic descriptive baseline, not inferred clonal lineage or antigen specificity. Independent of raw-read source.")

def extract_backbones(data,out):
    from Bio.PDB import PDBParser,PDBIO,Select
    from Bio.SeqUtils import seq1
    from Bio import SeqIO
    out.mkdir(parents=True,exist_ok=True); results=[]
    class Selected(Select):
        def __init__(self, cid): self.cid=cid
        def accept_chain(self,chain): return chain.id==self.cid
        def accept_residue(self,r): return r.id[0]==' ' and all(a in r for a in ('N','CA','C','O'))
    for pdb,cid in [('3K1K','C'),('3G9A','B'),('7E53','B'),('9WPI','B')]:
        p=data/(pdb+'.pdb'); s=PDBParser(QUIET=True).get_structure(pdb,p)
        rs=[r for r in s[0][cid] if r.id[0]==' ' and all(a in r for a in ('N','CA','C','O'))]
        seq=''.join(seq1(r.resname) for r in rs)
        original_ids=[str(r.id[1])+r.id[2].strip() for r in rs]
        # A local copied structure is normalized to sequential coordinate indices
        # for inverse-folding; true residue IDs and missing positions are retained.
        io=PDBIO();io.set_structure(s); io.save(str(out/(pdb+'_native.pdb')),Selected(cid))
        t=PDBParser(QUIET=True).get_structure(pdb,out/(pdb+'_native.pdb'))
        for i,r in enumerate(t[0][cid],1): r.id=(' ',i+1000,' ')
        for i,r in enumerate(t[0][cid],1): r.id=(' ',i,' ')
        io.set_structure(t);io.save(str(out/(pdb+'_native.pdb')))
        seqres=next((str(r.seq) for r in SeqIO.parse(str(p),'pdb-seqres') if r.annotations.get('chain')==cid),seq)
        # Only published model-protein chains; no candidate from human repertoire.
        results.append(dict(pdb=pdb,chain=cid,n_complete=len(rs),seqres_length=len(seqres),observed_residue_ids=original_ids,sha256=sha(p),sequence=seq,seqres=seqres))
    (out/'structures.json').write_text(json.dumps(results,indent=2))
    return results

def main():
    ap=argparse.ArgumentParser(); sub=ap.add_subparsers(dest='cmd',required=True)
    p=sub.add_parser('qc');p.add_argument('r1',type=pathlib.Path);p.add_argument('r2',type=pathlib.Path);p.add_argument('out',type=pathlib.Path);p.add_argument('--limit',type=int,default=0)
    p=sub.add_parser('airr');p.add_argument('tsv',type=pathlib.Path);p.add_argument('out',type=pathlib.Path)
    p=sub.add_parser('backbones');p.add_argument('data',type=pathlib.Path);p.add_argument('out',type=pathlib.Path)
    a=ap.parse_args()
    if a.cmd=='backbones': extract_backbones(a.data,a.out);return
    r=raw_qc(a.r1,a.r2,a.limit) if a.cmd=='qc' else airr_metrics(a.tsv)
    a.out.parent.mkdir(parents=True,exist_ok=True);a.out.write_text(json.dumps(r,indent=2));print(json.dumps(r,indent=2)[:1000])
if __name__=='__main__': main()
