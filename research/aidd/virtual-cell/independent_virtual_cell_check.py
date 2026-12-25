"""Independent streamed group-sum check, using bincount not the primary add.at path."""
import csv,io,json,zipfile,hashlib,itertools,math
from pathlib import Path
import numpy as np
root=Path(__file__).parent; source=root.parent/'mixseq-trametinib_tc_expt5.zip'; report=root/'virtual-cell-stage/virtual-cell.json'; D=json.loads(report.read_bytes()); expected=92241796
panel=D['method']['genes']; idx={(row['line'],tag):i for i,row in enumerate([]) for tag in []};times=D['method']['hours']
# Separate index layout: all treated/vehicle cells of the 120 groups, sorted by reported line/hour. No untreated groups needed.
keys=[(line,t,c) for line in D['lines'] for t in times for c in ('Tram','DMSO')]; index={k:i for i,k in enumerate(keys)}
with zipfile.ZipFile(source) as z:
 names={Path(n).name:n for n in z.namelist() if not n.endswith('/')}; rows=list(csv.DictReader(io.TextIOWrapper(z.open(names['classifications.csv']),encoding='utf-8'))); meta={r['barcode']:r for r in rows};bars=z.read(names['barcodes.tsv']).decode().splitlines();genes=[x.split('\t') for x in z.read(names['genes.tsv']).decode().splitlines()]
 group=np.full(len(bars)+1,-1,dtype=np.int32);gmap=np.full(len(genes)+1,-1,dtype=np.int32)
 for i,b in enumerate(bars,1):
  m=meta[b.split('\t')[0]]; tag=m['hash_tag']
  if m['cell_quality']!='normal' or '_' not in tag or not tag.endswith('hr'):continue
  c,t=tag.split('_',1);k=(m['singlet_ID'],int(t[:-2]),c)
  if k in index:group[i]=index[k]
 for i,g in enumerate(genes,1):
  if len(g)>1 and g[1] in panel:gmap[i]=panel.index(g[1])
 count=np.bincount(group[group>=0],minlength=len(keys));lib=np.zeros(len(keys),dtype=np.float64);hits=np.zeros(len(keys)*len(panel),dtype=np.float64);n=0
 with z.open(names['matrix.mtx']) as f:
  assert f.readline().startswith(b'%%MatrixMarket') or False
  line=f.readline()
  while line.startswith(b'%'):line=f.readline()
  nr,nc,nnz=map(int,line.split());assert(nnz==expected and nr==len(genes) and nc==len(bars))
  while True:
   chunk=list(itertools.islice(f,300000));
   if not chunk:break
   v=np.fromstring(b''.join(chunk),sep=' ',dtype=np.int64).reshape(-1,3);n+=v.shape[0]; groups=group[v[:,1]]; gg=gmap[v[:,0]];mask=groups>=0;lib+=np.bincount(groups[mask],weights=v[mask,2],minlength=len(keys)); mask&=gg>=0;hits+=np.bincount(groups[mask]*len(panel)+gg[mask],weights=v[mask,2],minlength=len(hits))
assert n==expected; hits=hits.reshape((len(keys),len(panel)));contrasts={};max_delta=0;count_checks=0;sum_checks=0
for row in D['rows']:
 i=index[(row['line'],row['hour'],'Tram')];j=index[(row['line'],row['hour'],'DMSO')]
 assert count[i]==row['treated_cells'] and count[j]==row['vehicle_cells'];count_checks+=2
 assert lib[i]==row['treated_counts'] and lib[j]==row['vehicle_counts'];sum_checks+=2
 for g,k in zip(panel,range(len(panel))):
  delta=float(np.log1p(hits[i,k]*1e6/lib[i])-np.log1p(hits[j,k]*1e6/lib[j]));max_delta=max(max_delta,abs(delta-row['genes'][g]['delta']));contrasts[(row['line'],row['hour'],g)]=delta
assert max_delta<=5.1e-7
out={'source_md5':D['receipt']['md5'],'records_streamed':n,'count_checks':count_checks,'library_sum_checks':sum_checks,'delta_checks':len(contrasts),'max_abs_delta_error':max_delta,'method':'independent numpy.fromstring & bincount aggregate against serialized primary np.loadtxt/add.at implementation','checks_pass':True}
p=root/'virtual-cell-stage/virtual-cell-independent-check.json';p.write_text(json.dumps(out,indent=2));print(json.dumps(out,indent=2))
