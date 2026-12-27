"""Rebuild compact public-data extracts. Network is optional, opt in with --fetch.
Never imports or executes source-repository code. Only reads paths in sources.json.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import shutil
import urllib.request
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

import h5py
import numpy as np
import openpyxl
from Bio.Align import PairwiseAligner
from Bio.PDB import PDBParser
from Bio.PDB.MMCIF2Dict import MMCIF2Dict
from Bio.SeqUtils import seq1

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'
SOURCES = {k:v for k,v in json.loads((DATA / 'sources.json').read_text(encoding='utf8')).items() if not k.startswith('lfq/')}
A = 'evidence/docs/works/antibody-computational/'
P = 'evidence/research/protein-structure-audit/'


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def get_inputs(cache, allow_network):
    paths = {}
    for key, info in SOURCES.items():
        path = (cache / key).resolve()
        if cache not in path.parents:
            raise RuntimeError('Invalid path')
        if not path.exists():
            if not allow_network:
                raise RuntimeError(f'Missing {key}. Use --fetch to retrieve the locked public bytes.')
            path.parent.mkdir(parents=True, exist_ok=True)
            if not info['url'].startswith('https://'):
                raise ValueError('Expected https')
            with urllib.request.urlopen(info['url'], timeout=45) as handle:
                data = handle.read(info['bytes'] + 1)
            if hashlib.sha256(data).hexdigest() != info['sha256']:
                raise ValueError(f'Upstream has changed: {key}. Do not accept silently.')
            path.write_bytes(data)
        if digest(path) != info['sha256']:
            raise ValueError(f'Integrity check failed: {key}')
        paths[key] = path
    return paths


def dump(name, obj):
    (DATA / name).write_text(json.dumps(obj, ensure_ascii=False, separators=(',', ':'),
                                       allow_nan=False) + '\n', encoding='utf8')


def read_json(path):
    return json.loads(path.read_text(encoding='utf8'))


def rows(path):
    with path.open(encoding='utf8') as fp:
        return list(csv.DictReader(fp))


def chain(path, mol, identifier, expected):
    # PDB record columns use author IDs. Highest occupancy altloc is selected by Bio.PDB.
    residues = [r for r in mol[identifier] if r.id[0] == ' ' and 'CA' in r]
    ca = np.array([r['CA'].coord for r in residues]).astype(float).round(3)
    if ca.shape != np.shape(expected) or np.max(np.abs(ca - expected)) > .0011:
        raise ValueError(f'Coordinate/source mismatch {path.name} {identifier}')
    sec = ['C'] * len(residues)
    for line in path.read_text().splitlines():
        if line.startswith('SHEET ') and line[21] == identifier:
            start, end, code = int(line[22:26]), int(line[33:37]), 'E'
        elif line.startswith('HELIX ') and line[19] == identifier:
            start, end, code = int(line[21:25]), int(line[33:37]), 'H'
        else:
            continue
        for i, res in enumerate(residues):
            if start <= res.id[1] <= end:
                sec[i] = code
    ids = [str(r.id[1]) + r.id[2].strip() for r in residues]
    co = [(r['O'].coord - r['C'].coord).astype(float).round(3).tolist()
          if 'C' in r and 'O' in r else None for r in residues]
    return dict(chain=identifier, seq=''.join(seq1(r.resname) for r in residues), pos=ids,
                xyz=ca.tolist(), ss=''.join(sec), co=co)


def vhh(paths):
    archive = read_json(paths[A + 'results.json'])
    models = read_json(paths[A + 'viewer-data.json'])
    out = {}
    names = {'9WPI': ('B', 'Sb32', 'TGP'), '3G9A': ('B', 'Minimizer', 'GFP'),
             '3K1K': ('C', 'Enhancer', 'GFP'), '7E53': ('B', 'Nb2', 'sfGFP')}
    for pdb, (v, vname, ligand) in names.items():
        x = models[pdb]
        f = paths['pdb/' + pdb + '.pdb']
        mol = PDBParser(QUIET=True).get_structure(pdb, f)[0]
        ab = chain(f, mol, v, x['experimental'])
        ag = chain(f, mol, x['antigen_chain'], x['antigen'])
        assert ab['seq'] == ''.join(x['experimental_aa'])
        assert ab['pos'] == [str(n) + ins for n, ins in x['experimental_ids']]
        check = next(m for m in archive['structure'] if m['pdb'] == pdb)
        pairs = [(i, j) for i, j, _ in x['pairs']]
        assert len(pairs) == check['matched'] == len(set(j for _, j in pairs))
        ab.update(name=vname, imgt=x['imgt_positions'])
        ag['name'] = ligand
        doi = re.search(r'JRNL\s+DOI\s+(\S+)', f.read_text())[1].lower()
        out[pdb] = dict(pdb=pdb, res=mol.header['resolution'] if hasattr(mol, 'header')
                        else float(re.search(r'REMARK\s+2 RESOLUTION\.\s+([\d.]+)', f.read_text())[1]),
                        doi=doi, ab=ab, ag=ag, model=x['predicted'], pairs=pairs,
                        archive={k: val for k, val in check.items() if k not in ('pdb', 'method')})
    dump('vhh.json', out)
    qc = {k: archive[k] for k in ('raw_qc', 'airr', 'reference_sensitivity', 'anarcii')}
    assert sum(qc['airr']['heavy_junction_length_hist'].values()) == qc['airr']['locus']['IGH']
    assert qc['airr']['rows'] == sum(qc['airr']['locus'].values())
    dump('airr.json', qc)
    dump('recovery.json', {k: archive[k] for k in ['proteinmpnn', 'antifold']})


def crystal(path, sequence):
    """CC0 subset, polymer-to-canonical map, intersection across tied alignments."""
    table = MMCIF2Dict(str(path))
    def cols(section, keys):
        return zip(*(table[section + '.' + k] for k in keys.split()))
    polymers = defaultdict(dict)
    for e, pos, label in cols('_entity_poly_seq', 'entity_id num mon_id'):
        previous = polymers[e].get(int(pos))
        code = seq1(label, custom_map={'MSE': 'M'})
        polymers[e][int(pos)] = 'X' if previous and previous != code else code
    maps = {}
    aligner = PairwiseAligner(mode='global', match_score=3, mismatch_score=-4,
                              open_gap_score=-10, extend_gap_score=-.5)
    for e, codes in polymers.items():
        other = ''.join(codes.get(i, 'X') for i in range(1, max(codes)+1))
        candidates = aligner.align(sequence, other)
        if len(candidates) > 16:
            raise ValueError('Mapping ambiguous')
        common = None
        for aligned in candidates:
            exact = {(int(j)+1, int(i)+1) for i, j in aligned.indices.T
                     if i >= 0 and j >= 0 and sequence[i] == other[j] and other[j] != 'X'}
            common = exact if common is None else common & exact
        maps[e] = dict(common)
    out = defaultdict(dict)
    for rec in cols('_atom_site', 'group_PDB label_atom_id label_comp_id label_entity_id label_seq_id '
                    'label_asym_id auth_asym_id label_alt_id occupancy Cartn_x Cartn_y Cartn_z pdbx_PDB_model_num'):
        group, atom, aa, e, n, label, auth, alt, occ, x, y, z, model = rec
        if atom != 'CA' or model != '1' or not n.isdigit() or e not in maps:
            continue
        pos = maps[e].get(int(n))
        if not pos or seq1(aa, custom_map={'MSE': 'M'}) != sequence[pos-1]:
            continue
        if group != 'ATOM' and aa != 'MSE':
            continue
        rank = (float(occ), alt in '.?', alt == 'A')
        dest = out[f'{auth}/{label}']
        if pos not in dest or rank > dest[pos][0]:
            dest[pos] = (rank, [float(q) for q in (x,y,z)])
    return {cid: {pos: val[1] for pos, val in entries.items()} for cid, entries in out.items() if len(entries)>100}


def reference_panels(paths):
    summaries = rows(paths[P + 'results/summary.csv'])
    residue_log = rows(paths[P + 'results/residues.csv'])
    frozen = read_json(paths[P + 'data_provenance.json'])
    folds = read_json(paths['validation.json'])['prediction']
    for item in frozen:
        key = P + 'data/' + item['file']
        if key in paths:
            assert digest(paths[key]) == item['snapshot_sha256']
    panels = {}
    for name, accession, pdbs in [('GFP','P42212',['1GFL','1W7S']), ('DsRed','Q9U6Y8',['1ZGO','1G7K'])]:
        path = paths[P + 'data/AF-' + accession + '.pdb']
        lines = [l for l in path.read_text().splitlines()
                 if l.startswith('ATOM  ') and l[12:16].strip()=='CA' and l[16] in ' A']
        assert [int(l[22:26]) for l in lines] == list(range(1, 1+len(lines)))
        seq = ''.join(seq1(l[17:20]) for l in lines)
        ref = {pdb: crystal(paths[P+'data/'+pdb+'.cif'],seq) for pdb in pdbs}
        pos = sorted(set.intersection(*(set(r) for grp in ref.values() for r in grp.values())))
        models = [[float(lines[p-1][k:k+8]) for k in (30,38,46)] for p in pos]
        plddt = [float(lines[p-1][60:66]) for p in pos]
        results = []
        for pdb, group in ref.items():
            for cid, xyz in sorted(group.items()):
                expected = [int(r['position']) for r in residue_log if r['pdb']==pdb and r['chain']==cid]
                assert pos == expected
                item = next(s for s in summaries if s['pdb']==pdb and s['chain']==cid)
                results.append(dict(pdb=pdb, chain=cid, xyz=[xyz[p] for p in pos],
                                    rmsd=float(item['rmsd_a']), lddt=float(item['lddt_ca'])))
        panels[name] = dict(id=accession, total=len(seq), pos=pos, seq=''.join(seq[p-1] for p in pos),
                            model=models, confidence=plddt, refs=results,
                            archive=next(r['thresholds'] for r in folds if r['held_pdb']==pdbs[0]))
    dump('references.json', panels)


def sheet(path, title=None):
    # Read cached values only. Never evaluate workbook formulas.
    book = openpyxl.load_workbook(path, read_only=True, data_only=True)
    tab = book[title] if title else book.active
    tab.reset_dimensions()
    values = list(tab.values)
    book.close()
    return values


def analytics(paths):
    dst = DATA.parent / 'licenses'
    dst.mkdir(exist_ok=True)
    for filename, src in [('UniDec.txt','unidec/LICENSE'), ('GPL-3.0.txt','bioxtas/LICENSE'),
                          ('LFQbench.md','lfq/LICENSE.md')]:
        shutil.copyfile(paths[src], dst / filename)
    with h5py.File(paths['bioxtas/BSA.hdf5'], 'r') as f:
        assert f.attrs['series_type'] == 'SEC'
        frames = f['frame_numbers'][:].astype(int).tolist()
        assert frames == list(range(324))
        y = f['subtracted_intensities/total_intensities'][:]
        rg = f['calculated_data/rg'][:]
        # First 90 q values per frame suffice for the browser's low-q fit.
        q = f['subtracted_profiles/q'][:90]
        iq = [f[f'subtracted_profiles/{i:06d}'][:90,0].round(7).tolist() for i in frames]
        records = [[i,round(float(y[i]),8), *(round(float(x),6) if x>0 else None for x in rg[i])] for i in frames]
        dump('sec.json', dict(data=records,q=q.tolist(),iq=iq,frameCount=len(frames),timeCount=len(f['times']),
                              buffer=f['intensities'].attrs['buffer_range'].tolist()[0],
                              sample=f['subtracted_intensities'].attrs['sample_range'].tolist()[0]))
    for name in ('GroEL', 'BSA'):
        profile = np.loadtxt(paths['unidec/'+name+'.txt'], skiprows=8 if name=='GroEL' else 0)
        assert np.all(np.diff(profile[:,0])>0)
        if name == 'BSA':
            profile = profile[(profile[:,0]>=3600)&(profile[:,0]<=5400)]
        dump(name.lower()+'.json',profile.round(6).tolist())
    layout = sheet(paths['spr/bulk.xlsx'])[1]
    assert layout[5:8] == (120,300,180)
    concentration = [round(float(e)*1e9,6) for e in layout[10].split(',')]
    spr = sheet(paths['spr/htr.xlsx'])[1:]
    groups = []
    for j, nm in enumerate(concentration):
        trace = [[row[2*j],row[2*j+1]] for row in spr if len(row)>2*j+1
                 and all(isinstance(x,(float,int)) for x in row[2*j:2*j+2]) and row[2*j]<=sum(layout[5:8])]
        assert np.all(np.diff(np.array(trace)[:,0])>0)
        groups.append(dict(nm=nm,xy=trace))
    assert len(groups) == 13
    dump('spr.json', groups)
    pub = ET.parse(paths['pub/12015860.xml'])
    assert pub.findtext('.//article-id[@pub-id-type="doi"]')=='10.3390/antib14020031'
    table = pub.find('.//table-wrap[@id="antibodies-14-00031-t001"]')
    records = [[''.join(cell.itertext()).strip() for cell in row] for row in table.findall('.//tbody/tr')]
    assert len(records)==5
    # Reference standard is separate. Only actually paired dark/light rows are compared.
    batch = [[r[0].replace('Batch ','').split('—')[0], 'light' if 'Light' in r[0] else 'dark',
              *map(float,r[1:])] for r in records[1:]]
    dump('stability.json', {'ref':list(map(float, records[0][1:])),'data':batch})


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--cache',type=Path,default=ROOT/'.cache')
    ap.add_argument('--fetch',action='store_true',help='Allow locked public downloads, about 20 MB total')
    args=ap.parse_args()
    paths=get_inputs(args.cache.resolve(),args.fetch)
    vhh(paths)
    reference_panels(paths)
    analytics(paths)
    index = {p.name:dict(bytes=p.stat().st_size,sha256=digest(p)) for p in sorted(DATA.glob('*.json'))
             if p.name!='manifest.json'}
    dump('manifest.json',index)
    print(f'{len(paths)} inputs verified, {len(index)} package files indexed.')


if __name__=='__main__':
    main()
