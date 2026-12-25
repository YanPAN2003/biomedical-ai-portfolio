"""Fixed, observed MIX-Seq trametinib time-course replay. No novel drug prediction.
Run: python analyze_virtual_cell.py --archive mixseq-trametinib_tc_expt5.zip --out output
Dependencies: NumPy. Publisher archive checksum is mandatory.
"""
import argparse, collections, csv, datetime, hashlib, io, itertools, json, math, re, zipfile
from pathlib import Path
import numpy as np
EXPECTED_MD5 = '97b3712228cc1bf474d5b0fa2777c48a'
EXPECTED_BYTES = 291873754
TIMES = (3, 6, 12, 24, 48)
GENES = ('EGR1','ETV4','ETV5','DUSP4','DUSP5','DUSP6','SPRY2','SPRY4','MCM7')
TAGS = tuple(f'{c}_{t}hr' for c in ('Tram','DMSO') for t in TIMES) + ('Untreated_48hr',)
MIN_CELLS = 5
HOLDOUT = 12

def hashes(path):
    m,s = hashlib.md5(),hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda:f.read(2**20),b''): m.update(chunk); s.update(chunk)
    return m.hexdigest(),s.hexdigest()

def run(archive,out):
    md5,sha256 = hashes(archive)
    assert archive.stat().st_size == EXPECTED_BYTES and md5 == EXPECTED_MD5, 'Source archive checksum mismatch'
    with zipfile.ZipFile(archive) as z:
        names = {Path(n).name:n for n in z.namelist() if not n.endswith('/')}
        for name in ('classifications.csv','genes.tsv','barcodes.tsv','matrix.mtx'):
            assert name in names, f'Missing source member {name}'
        bars = [r.split('\t')[0] for r in z.read(names['barcodes.tsv']).decode().splitlines() if r]
        genes = [r.split('\t') for r in z.read(names['genes.tsv']).decode().splitlines() if r]
        records = list(csv.DictReader(io.StringIO(z.read(names['classifications.csv']).decode())))
        assert len(set(bars)) == len(bars) == len(records)
        bybar = {r['barcode']:r for r in records}
        assert set(bars)==set(bybar)
        qc = [r for r in records if r['cell_quality']=='normal' and r['hash_tag'] in TAGS]
        assert len(qc)==13713 and len(set(r['singlet_ID'] for r in qc))==24
        assert all(r['hash_assignment']==r['hash_tag'] for r in qc)
        lines=sorted({r['singlet_ID'] for r in qc})
        groups=sorted({(r['singlet_ID'],r['hash_tag']) for r in qc})
        gid={g:i for i,g in enumerate(groups)}
        cells=np.full(len(bars),-1,dtype=np.int32)
        ns=np.zeros(len(groups),dtype=np.int32)
        for i,b in enumerate(bars):
            r=bybar[b]
            key=(r['singlet_ID'],r['hash_tag'])
            if r['cell_quality']=='normal' and key in gid:
                cells[i]=gid[key]; ns[cells[i]]+=1
        assert ns.sum()==len(qc)
        # Aggregate duplicate gene symbols, if present, and preserve all genes in the library denominator.
        lookup=np.full(len(genes),-1,dtype=np.int32)
        for i,g in enumerate(genes):
            if len(g)>1 and g[1] in GENES: lookup[i]=GENES.index(g[1])
        assert set(lookup[lookup>=0])==set(range(len(GENES))), 'Fixed gene panel incomplete'
        total=np.zeros(len(groups),dtype=np.int64)
        sums=np.zeros((len(groups),len(GENES)),dtype=np.int64)
        n=0
        with z.open(names['matrix.mtx']) as f:
            header=f.readline().decode().strip()
            assert header.lower().startswith('%%matrixmarket matrix coordinate integer general'), header
            d=f.readline()
            while d.startswith(b'%'): d=f.readline()
            nr,nc,nnz=map(int,d.split())
            assert (nr,nc)==(len(genes),len(bars))
            while True:
                chunk=list(itertools.islice(f,200000))
                if not chunk: break
                a=np.loadtxt(chunk,dtype=np.int64,ndmin=2)
                assert a.shape[1]==3 and (a[:,2]>=0).all()
                assert (a[:,:2]>0).all() and (a[:,0]<=nr).all() and (a[:,1]<=nc).all()
                n+=len(a)
                cg=cells[a[:,1]-1]; gg=lookup[a[:,0]-1]; v=a[:,2]
                ok=cg>=0
                np.add.at(total,cg[ok],v[ok])
                ok &= gg>=0
                np.add.at(sums,(cg[ok],gg[ok]),v[ok])
        assert n==nnz and np.all(total>0)
    rows=[]
    for line in lines:
        for t in TIMES:
            g1=gid.get((line,f'Tram_{t}hr'));g0=gid.get((line,f'DMSO_{t}hr'))
            if g1 is None or g0 is None or min(ns[g1],ns[g0])<MIN_CELLS: continue
            a=np.log1p(sums[g1]*1e6/total[g1]);b=np.log1p(sums[g0]*1e6/total[g0])
            rows.append({'line':line,'hour':t,'treated_cells':int(ns[g1]),'vehicle_cells':int(ns[g0]),'treated_counts':int(total[g1]),'vehicle_counts':int(total[g0]),'genes':{gene:{'drug_logcpm':round(float(a[i]),6),'vehicle_logcpm':round(float(b[i]),6),'delta':round(float(a[i]-b[i]),6)} for i,gene in enumerate(GENES)}})
    ix={(r['line'],r['hour']):r for r in rows}
    hold=[]
    for line in lines:
        if not all((line,t) in ix for t in (6,HOLDOUT,24)): continue
        for gene in GENES:
            x1,y,x2=[ix[(line,t)]['genes'][gene]['delta'] for t in (6,HOLDOUT,24)]
            estimate=x1+(x2-x1)*(HOLDOUT-6)/(24-6)
            hold.append({'line':line,'gene':gene,'observed':y,'interpolation':round(estimate,6),'persistence_6h':x1})
    assert hold
    maes={k:round(float(np.mean([abs(r[k]-r['observed']) for r in hold])),6) for k in ('interpolation','persistence_6h')}
    receipt={'dataset':'10.6084/m9.figshare.10298696.v3','paper':'10.1038/s41467-020-17440-w','file':'trametinib_tc_expt5.zip','source':'https://ndownloader.figshare.com/files/20000609','bytes':EXPECTED_BYTES,'md5':md5,'sha256':sha256,'verified_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'archive_members':names}
    result={'schema':'atlas-observed-cell-v1','receipt':receipt,'qc':{'matrix_genes':nr,'matrix_cells':nc,'matrix_entries':nnz,'classifications':len(records),'qc_normal_singlet':len(qc),'line_count':len(lines),'raw_quality_counts':dict(collections.Counter(r['cell_quality'] for r in records)),'tag_counts':dict(collections.Counter(r['hash_tag'] for r in qc)),'minimum_cells_per_arm':MIN_CELLS,'matched_groups':len(rows)},'method':{'genes':GENES,'hours':TIMES,'holdout_hour':HOLDOUT,'holdout_training_hours':[6,24],'metric':'MAE of observed delta log(1+CPM)','interpolation':'6h and 24h line-specific straight-line reconstruction of masked 12h','baseline':'observed 6h value carried forward','data_relation':'Different cells sampled in each condition; group-level observed contrast.'},'lines':lines,'rows':rows,'holdout':hold,'mae':maes}
    out.mkdir(exist_ok=True,parents=True)
    (out/'virtual-cell.json').write_text(json.dumps(result,separators=(',',':'),ensure_ascii=False),encoding='utf-8')
    with (out/'virtual-cell-observed.csv').open('w',newline='',encoding='utf-8') as f:
        w=csv.writer(f);w.writerow(['cell_line','hour','treated_cells','vehicle_cells','treated_library_counts','vehicle_library_counts','gene','treated_log1p_cpm','vehicle_log1p_cpm','delta'])
        for r in rows:
            for g,vals in r['genes'].items():w.writerow([r['line'],r['hour'],r['treated_cells'],r['vehicle_cells'],r['treated_counts'],r['vehicle_counts'],g,vals['drug_logcpm'],vals['vehicle_logcpm'],vals['delta']])
    with (out/'virtual-cell-holdout.csv').open('w',newline='',encoding='utf-8') as f:
        w=csv.DictWriter(f,fieldnames=list(hold[0]));w.writeheader();w.writerows(hold)
    print(json.dumps({'qc':result['qc'],'mae':maes,'test_rows':len(hold)},indent=2))
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--archive',type=Path,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();run(a.archive,a.out)

