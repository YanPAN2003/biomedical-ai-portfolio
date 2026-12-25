"""Prepare the fixed public healthy-repertoire audit and GFP model structures."""
import csv,gzip,hashlib,json,pathlib,random,sys
from collections import defaultdict
from Bio import SeqIO
from Bio.SeqRecord import SeqRecord
from Bio.Seq import Seq
from analysis import extract_backbones
w=pathlib.Path(sys.argv[1]).resolve()
d=w/'data';o=w/'results';src=w/'tools/igblastr/inst/extdata'
def digest(p):return hashlib.file_digest(p.open('rb'),'sha256').hexdigest()
if sys.argv[2]=='inputs':
    expected={'read1.fastq.gz':'0cb97bdec065273b9306f713248874ea0bc50ebe83e5edd0b0263a13c1f08e56','read2.fastq.gz':'25455ce23735f33d94ae0f699fee904cb989399aa3cb2874539bb3d38b552e51'}
    for n,h in expected.items():assert digest(d/n)==h
    source=src/'BCR/1279067_1_Paired_sequences.fasta.gz'
    assert digest(source)=='ef880a425c03ed5a4edaa0804bb1cb1a4245b3e8f1069ae13b64ed8bba20e51d'
    with gzip.open(source,'rb') as f:(d/'healthy_pairs.fasta').write_bytes(f.read())
    cells=defaultdict(list)
    for r in SeqIO.parse(d/'healthy_pairs.fasta','fasta'):cells[r.id.split('_chain_',1)[-1].split('_contig_',1)[0]].append(r)
    pairs=random.Random(42).sample(list(cells),500)
    with (d/'reference_500pairs.fasta').open('w') as f:SeqIO.write([r for k in pairs for r in cells[k]],f,'fasta')
    for ver,dest in [('202605','igdb'),('202410','igdb2024')]:
        inp=src/'germline_sets/OGRDB/human'/ver/'ref';out=d/dest;out.mkdir(exist_ok=True)
        for region in 'VDJ':
            records=[]
            for p in sorted(inp.glob('IG?'+region+'.fasta')):
                for r in SeqIO.parse(p,'fasta'):
                    r.seq=Seq(str(r.seq).replace('-','').replace('.',''));r.description='';records.append(r)
            SeqIO.write(records,out/('germline_'+region+'.fasta'),'fasta')
        aux=['#allele_name, coding_frame_start, chain_type, cdr3_end, extra_bps']
        for p in sorted(inp.glob('IG?J_gl.aux')):
            aux.extend(x for x in p.read_text().splitlines() if x.strip() and not x.startswith('#'))
        (out/'human_j.aux').write_text('\n'.join(aux)+'\n')
    structures=extract_backbones(d,o/'backbones')
    (o/'igfold').mkdir(exist_ok=True)
    with (d/'gfp_vhh_structures.fasta').open('w') as f:
        for s in structures:
            f.write('>'+s['pdb']+'\n'+s['seqres']+'\n')
            (o/'igfold'/(s['pdb']+'.fasta')).write_text('>H\n'+s['seqres']+'\n')
elif sys.argv[2]=='aa':
    ids={r.id for r in SeqIO.parse(d/'reference_500pairs.fasta','fasta')}
    with (o/'healthy_pairs.airr.tsv').open() as f,(d/'anarcii_1000.fasta').open('w') as out:
        for r in csv.DictReader(f,delimiter='\t'):
            if r['sequence_id'] in ids:out.write('>'+r['sequence_id']+'\n'+r['sequence_aa']+'\n')
