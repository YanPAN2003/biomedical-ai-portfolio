"""Retrospective C-alpha audit of two fixed, public fluorescent-protein models."""
import argparse
import csv
import hashlib
import json
import math
from pathlib import Path

import numpy as np
from Bio.Align import PairwiseAligner
from Bio.PDB.MMCIF2Dict import MMCIF2Dict
from Bio.SeqUtils import seq1
from Bio.SVDSuperimposer import SVDSuperimposer

PANELS = {"P42212": ("1GFL", "1W7S"), "Q9U6Y8": ("1ZGO", "1G7K")}


def read_model(path):
    entries = {}
    for line in path.read_text().splitlines():
        if line.startswith("ATOM  ") and line[12:16].strip() == "CA" and line[16] in " A":
            pos = int(line[22:26])
            if pos in entries:
                raise ValueError(f"Unexpected repeated prediction coordinate: {pos}")
            entries[pos] = (seq1(line[17:20]), [float(line[x:x+8]) for x in (30, 38, 46)], float(line[60:66]))
    if not entries or sorted(entries) != list(range(1, len(entries)+1)):
        raise ValueError(f"Prediction must have continuous 1-based coordinates: {path.name}")
    return "".join(entries[i][0] for i in sorted(entries)), entries


def position_map(canonical, experimental):
    aligner = PairwiseAligner(match_score=3, mismatch_score=-4, open_gap_score=-10, extend_gap_score=-.5)
    choices = aligner.align(canonical, experimental)

    def exact(alignment):
        mapping = {}
        for (a,b),(c,d) in zip(*alignment.aligned):
            for x,y in zip(range(a,b),range(c,d)):
                if canonical[x] == experimental[y] and canonical[x] != "X":
                    mapping[y+1] = x+1
        return mapping

    best = exact(choices[0])
    for i, alignment in enumerate(choices):
        if i >= 16:
            raise ValueError("More than 16 tied optimal alignments.")
        comparison=exact(alignment)
        best={label:pos for label,pos in best.items() if comparison.get(label)==pos}
    return best


def read_crystal(path, canonical):
    doc = MMCIF2Dict(str(path))
    polymers = {}
    for entity,num,mon in zip(doc["_entity_poly_seq.entity_id"],doc["_entity_poly_seq.num"],doc["_entity_poly_seq.mon_id"]):
        letters=polymers.setdefault(entity,{})
        aa=seq1(mon,custom_map={"MSE":"M"})
        if int(num) in letters and letters[int(num)] != aa:
            aa="X"
        letters[int(num)]=aa
    maps = {key: position_map(canonical, "".join(items.get(i,"X") for i in range(1,max(items)+1)))
            for key,items in polymers.items()}
    selected = {}
    atom_fields = ("group_PDB","label_atom_id","label_comp_id","label_entity_id","label_seq_id",
                   "label_asym_id","auth_asym_id","label_alt_id","occupancy","Cartn_x","Cartn_y","Cartn_z","pdbx_PDB_model_num")
    for group,atom,residue,entity,pos,asym,auth,alt,occupancy,x,y,z,model in zip(*(doc["_atom_site."+key] for key in atom_fields)):
        if atom != "CA" or model != "1" or not pos.isdigit() or entity not in maps:
            continue
        aa = seq1(residue, custom_map={"MSE":"M"})
        mapped = maps[entity].get(int(pos))
        if not mapped or aa == "X" or canonical[mapped-1] != aa or (group != "ATOM" and residue != "MSE"):
            continue
        chain = selected.setdefault((auth,asym),{})
        rank = (float(occupancy), alt in {".","?"}, alt=="A")
        if mapped not in chain or rank > chain[mapped][0]:
            chain[mapped] = (rank,np.array([float(x),float(y),float(z)]))
    chains = {f"{auth}/{asym}":{pos:row[1] for pos,row in coord.items()}
              for (auth,asym),coord in sorted(selected.items()) if len(coord)>100}
    if not chains:
        raise ValueError(f"No eligible chain in {path.name}")
    resolution = doc.get("_refine.ls_d_res_high", ["?"])[0]
    return (float(resolution) if resolution not in {"?","."} else None),chains


def superpose(reference,moving):
    fixed_centroid,moving_centroid=reference.mean(0),moving.mean(0)
    u,_,vt=np.linalg.svd((moving-moving_centroid).T@(reference-fixed_centroid))
    proper=np.eye(3)
    proper[-1,-1]=np.sign(np.linalg.det(u@vt))
    return (moving-moving_centroid)@u@proper@vt+fixed_centroid


def lddt(reference,moving,positions,radius=15.,min_separation=0):
    rd = np.linalg.norm(reference[:,None,:]-reference[None,:,:],axis=-1)
    pd = np.linalg.norm(moving[:,None,:]-moving[None,:,:],axis=-1)
    allowed=(rd>0)&(rd<radius)&(np.abs(positions[:,None]-positions[None,:])>=min_separation)
    np.fill_diagonal(allowed,False)
    agree=np.mean(np.abs(pd-rd)[...,None] < np.array([.5,1.,2.,4.]),axis=-1)
    counts=allowed.sum(axis=1)
    local=np.divide((agree*allowed).sum(axis=1),counts,out=np.full(len(rd),np.nan),where=counts>0)
    return local,counts


def ranks(values):
    order=np.argsort(values,kind="stable")
    answer=np.empty(len(values))
    i=0
    while i<len(order):
        j=i+1
        while j<len(order) and values[order[j]]==values[order[i]]:
            j+=1
        answer[order[i:j]]=(i+j-1)/2
        i=j
    return answer


def mean_valid(values):
    available=values[np.isfinite(values)]
    return float(available.mean()) if len(available) else math.nan


def scores(reference,moving,positions):
    fitted=superpose(reference,moving)
    error=np.linalg.norm(fitted-reference,axis=1)
    local, neighbors=lddt(reference,moving,positions)
    nonlocal_scores,_=lddt(reference,moving,positions,min_separation=5)
    tight,_=lddt(reference,moving,positions,radius=10.)
    rms=float(np.sqrt(np.mean(error**2)))
    independent=SVDSuperimposer()
    independent.set(reference,moving)
    independent.run()
    if not math.isclose(rms,independent.get_rms(),abs_tol=1e-8):
        raise AssertionError("Independent Biopython SVD fit disagrees.")
    return {"rmsd_a":rms,"median_a":float(np.median(error)),"p95_a":float(np.quantile(error,.95)),
            "lddt_ca":mean_valid(local), "lddt_ca_nonlocal":mean_valid(nonlocal_scores),
            "lddt_ca_10a":mean_valid(tight)}, local, error, neighbors, fitted


def perturb(reference, positions):
    middle=positions[len(positions)//2]
    block=(positions>=middle)&(positions<middle+8)
    shifted=reference.copy()
    shifted[block]+=np.array([2.5,0.,0.])
    rotation=np.array([[0.,-1.,0.],[1.,0.,0.],[0.,0.,1.]])
    return block, {"baseline":reference.copy(),"rigid":reference@rotation+np.array([10.,-8.,4.]),
                   "local_shift":shifted,"mirror":reference*np.array([-1.,1.,1.])}


def write_csv(path,rows):
    with path.open("w",encoding="utf-8",newline="") as f:
        writer=csv.DictWriter(f,fieldnames=list(rows[0]),lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def run(data,out):
    summaries,residues,controls,coverage,components=[],[],[],[],[]
    out.mkdir(parents=True,exist_ok=True)
    for accession,pdb_ids in PANELS.items():
        canonical,model=read_model(data/f"AF-{accession}.pdb")
        refs={}
        for pdb in pdb_ids:
            resolution,chains=read_crystal(data/f"{pdb}.cif",canonical)
            for chain,coord in chains.items():
                refs[(pdb,chain)]=(resolution,coord)
        shared=np.array(sorted(set.intersection(set(model),*(set(v[1]) for v in refs.values()))))
        if len(shared)<.75*len(canonical):
            raise ValueError(f"Too few equivalent shared coordinates for {accession}")
        moving=np.array([model[x][1] for x in shared])
        confidence=np.array([model[x][2] for x in shared])
        primary_key=next(iter(refs))
        primary=np.array([refs[primary_key][1][p] for p in shared])
        for (pdb,chain),(resolution,coordinates) in refs.items():
            ref=np.array([coordinates[p] for p in shared])
            metric,local,err,neighbors,fitted=scores(ref,moving,shared)
            actual=local*100
            rank_a,rank_b=ranks(confidence),ranks(actual)
            rho=float(np.corrcoef(rank_a,rank_b)[0,1])
            coverage.append({"accession":accession,"pdb":pdb,"chain":chain,"resolution_a":resolution,
                             "prediction_positions":len(model),"chain_exact_ca":len(coordinates),"shared_ca":len(shared)})
            exp_fit,*_=scores(primary,ref,shared)
            summaries.append({"accession":accession,"pdb":pdb,"chain":chain,"matched_ca":len(shared),
                              **metric,"mean_plddt":float(confidence.mean()),"spearman_plddt_vs_lddt":rho,
                              "high_conf_low_lddt_n":int(((confidence>=90)&(actual<85)).sum()),
                              "crystal_delta_rmsd_a":exp_fit["rmsd_a"],"crystal_delta_lddt_ca":exp_fit["lddt_ca"]})
            residues.extend({"accession":accession,"pdb":pdb,"chain":chain,"position":int(pos),"plddt":float(conf),
                             "lddt_ca_100":float(loc),"fitted_error_a":float(e),"neighbors":int(n)}
                            for pos,conf,loc,e,n in zip(shared,confidence,actual,err,neighbors))
            if (pdb,chain)==primary_key:
                components.append({"accession":accession,"pdb":pdb,"chain":chain,"positions":shared.tolist(),
                                   "reference":ref.tolist(),"prediction":fitted.tolist()})
        block, variants=perturb(primary,shared)
        for label,variant in variants.items():
            metric,local,*_=scores(primary,variant,shared)
            controls.append({"accession":accession,"scenario":label,"n_coordinate_positions":len(shared),
                             "shifted_positions_in_control":int(block.sum()),**metric,
                             "lddt_control_region":float(np.nanmean(local[block])),
                             "lddt_outside_region":float(np.nanmean(local[~block]))})
    accession="P42212"
    canonical,model=read_model(data/f"AF-{accession}.pdb")
    temporal_refs={}
    for pdb_id in ("1GFL","9PQC"):
        resolution,chains=read_crystal(data/f"{pdb_id}.cif",canonical)
        temporal_refs[pdb_id]=(resolution,next(iter(chains.values())))
    positions=np.array(sorted(set.intersection(set(model),*(set(x[1]) for x in temporal_refs.values()))))
    temporal=[]
    for pdb_id,(resolution,coords) in temporal_refs.items():
        prediction=np.array([model[i][1] for i in positions])
        reference=np.array([coords[i] for i in positions])
        comparison,*_=scores(reference,prediction,positions)
        temporal.append({"accession":accession,"pdb":pdb_id,"matched_ca":len(positions),"resolution_a":resolution,**comparison})
    write_csv(out/"release_date_sensitivity.csv",temporal)
    files=[p for p in sorted(data.iterdir()) if p.suffix == ".cif" or p.name.startswith("AF-")]
    manifest={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in files}
    for label,rows in [("summary",summaries),("coverage",coverage),("residues",residues),("controls",controls)]:
        write_csv(out/f"{label}.csv",rows)
    for label,value in [("manifest",manifest),("overlays",components)]:
        (out/f"{label}.json").write_bytes((json.dumps(value,indent=2)+"\n").encode())
    return summaries,controls


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data",type=Path,default=Path("data"))
    parser.add_argument("--out",type=Path,default=Path("results"))
    args=parser.parse_args()
    summary,controls=run(args.data,args.out)
    for row in summary:
        print("{accession} {pdb} {chain} n={matched_ca} RMSD={rmsd_a:.3f} A lDDT={lddt_ca:.3f}".format(**row))
