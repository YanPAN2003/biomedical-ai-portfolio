"""Fixed rsEGFP2 geometry comparison with occupancy-aware abstention."""
from argparse import ArgumentParser

import csv
import hashlib
from itertools import combinations
import json
from pathlib import Path

import numpy as np

REFERENCES = {"5DTY": "5DTY", "5DTX": "5DTX", "5O8A": "5O8A", "5O89": "5O89",
              "6T39": "6T39", "6T3A": "6T3A"}
STATES = [
    ("5DTY","", "Off", "Anchor"), ("5DTX","", "On", "Anchor"),
    ("5O8A","A","Off","SFX transfer"), ("5O89","C","On","SFX transfer"),
    ("6T39","A","Off","SFX transfer"), ("6T3A","","10 ns intermediate","Intermediate challenge"),
    ("5O8A","C","Minor conformer","Occupancy audit"), ("6T39","B","Minor conformer","Occupancy audit"),
    ("6T39","C","Minor conformer","Occupancy audit"),
]
# These values define a diagnostic rule. They are not fitted classifier thresholds.
STATE_EDGE = .25
RESIDUAL_CEILING = .50
SHELL_RADIUS = 6.


def read(path, alt):
    doc=json.loads(path.read_text(encoding="utf-8"))
    selected={}
    for residue,component,atom,state,occupancy,*xyz in doc["coordinates"]:
        if state not in {alt,""}:
            continue
        key=(residue,component,atom)
        priority=(state==alt,occupancy)
        if key not in selected or priority>selected[key][0]:
            selected[key]=(priority,np.array(xyz))
    return {key:item[1] for key,item in selected.items()}


def align(ref,moving):
    ref_center=ref.mean(0)
    mov_center=moving.mean(0)
    u,_,v=np.linalg.svd((moving-mov_center).T@(ref-ref_center))
    corr=np.diag([1,1,np.sign(np.linalg.det(u@v))])
    rotation=u@corr@v
    offset=ref_center-mov_center@rotation
    return rotation,offset


def descriptors(pairs, atoms):
    return np.array([np.linalg.norm(atoms[a]-atoms[b]) for a,b in pairs])


def project(off,on,value):
    direction=on-off
    denom=direction@direction
    if denom<=1e-12:
        raise ValueError("Anchors must differ.")
    relative=value-off
    progress=float((direction@relative)/denom)
    residual=float(np.linalg.norm(relative-progress*direction)/np.sqrt(denom))
    return progress,residual


def endpoint(value, edge=STATE_EDGE, ceiling=RESIDUAL_CEILING):
    progress,residual=value
    if residual>ceiling:
        return "Abstain"
    if progress<=edge:
        return "Off-like"
    if progress>=1-edge:
        return "On-like"
    return "Abstain"


def decide(core,shell,edge=STATE_EDGE,ceiling=RESIDUAL_CEILING):
    left,right=endpoint(core,edge,ceiling),endpoint(shell,edge,ceiling)
    return left if left==right else "Abstain"


def rmsd(ref,moving):
    r,t=align(ref,moving)
    return float(np.sqrt(np.mean(np.sum((moving@r+t-ref)**2,axis=1))))


def main(data, out):
    inputs={
        (pdb,alt):read(data/f"{pdb}.json",alt)
        for pdb,alt,_,_ in STATES
    }
    off,on=inputs[("5DTY","")],inputs[("5DTX","")]
    shared=set.intersection(*(set(v) for v in inputs.values()))
    anchor_ca=sorted(k for k in shared if k[2]=="CA" and k[0]>=4 and k[0]<=229)
    core=sorted(k for k in shared if k[1]=="PIA")
    if len(anchor_ca)<.80*(229-4+1) or len(core)<15:
        raise ValueError("Reduced atom support would invalidate this fixed comparison.")
    # The local shell is defined symmetrically using the two anchors, not SFX tests.
    nearby={k[0] for k in shared if k[2] in {"CA","CB"} and
            min(np.linalg.norm(state[k]-state[c]) for c in core for state in (on,off))<SHELL_RADIUS}
    shell=sorted(k for k in shared if k[0] in nearby and k[2] in {"CA","CB"} and k[1]!="PIA")
    pairs={
        "core":list(combinations(core,2)),
        "shell":[(a,b) for a,b in combinations(shell,2) if a[0]!=b[0] and
                 min(np.linalg.norm(on[a]-on[b]),np.linalg.norm(off[a]-off[b]))<9.],
    }
    if len(pairs["shell"])<10:
        raise ValueError("Local shell has too few geometric constraints.")
    features={mode:(descriptors(pair,off),descriptors(pair,on)) for mode,pair in pairs.items()}
    off_ca=np.array([off[k] for k in anchor_ca])
    on_ca=np.array([on[k] for k in anchor_ca])
    table=[]
    for pdb,alt,known,group in STATES:
        atoms=inputs[(pdb,alt)]
        coords=np.array([atoms[k] for k in anchor_ca])
        ca_off,ca_on=rmsd(off_ca,coords),rmsd(on_ca,coords)
        scores={mode:project(*features[mode],descriptors(pair,atoms)) for mode,pair in pairs.items()}
        snapshot=json.loads((data/f"{pdb}.json").read_text(encoding="utf-8"))
        occupancy=float(np.mean([r[4] for r in snapshot["coordinates"] if r[1]=="PIA" and r[3]==alt]))
        table.append({"chromophore_model_occupancy":occupancy,"pdb":pdb,"alt":alt or "main","reported":known,"role":group,
                      "ca_rmsd_off":ca_off,"ca_rmsd_on":ca_on,
                      "ca_nearest":"Off-like" if ca_off<ca_on else "On-like",
                      **{f"{mode}_{k}":v for mode,row in scores.items() for k,v in zip(("axis","residual"),row)},
                      "core_call":endpoint(scores["core"]),"shell_call":endpoint(scores["shell"]),
                      "dual_call":decide(scores["core"],scores["shell"])})
    fixtures={"abstain_on_mixed_channels":decide((1.,0.),(0.,0.)),
              "abstain_off_axis":decide((1.,0.),(1.,.8)),
              "matches_for_on":decide((1.,0.),(1.,0.))}
    geometry={"anchor_positions":len(anchor_ca),"core_atoms":len(core),
              "shell_residues":len(nearby), "core_pairs":len(pairs["core"]), "shell_pairs":len(pairs["shell"]),
              "ca_anchor_rmsd":rmsd(off_ca,on_ca),
              "input_digests":{k:hashlib.sha256((data/f"{k}.json").read_bytes()).hexdigest() for k in REFERENCES},
              "thresholds":{"endpoint_edge":STATE_EDGE,"max_residual":RESIDUAL_CEILING,"shell_radius_a":SHELL_RADIUS},
              "synthetic_controls":fixtures,
              "shell_residue_numbers":sorted(nearby)}
    overlay={"positions":[k[0] for k in anchor_ca],"trace":off_ca.round(4).tolist(),"states":[]}
    for name,alt in (("5DTY",""),("5DTX",""),("5O89","C"),("5O8A","A"),("6T39","A"),("6T3A","")):
        current=inputs[(name,alt)]
        rotation,shift=align(off_ca,np.array([current[k] for k in anchor_ca]))
        points=(np.array([current[k] for k in core])@rotation+shift).round(4)
        overlay["states"].append({"pdb":name,"coords":points.tolist()})
    overlay["chromophore_atoms"]=[k[2] for k in core]
    out.mkdir(parents=True,exist_ok=True)
    with (out/"state_scores.csv").open("w",newline="",encoding="utf-8") as f:
        writer=csv.DictWriter(f,fieldnames=table[0].keys(),lineterminator="\n")
        writer.writeheader()
        writer.writerows({k:round(v,8) if isinstance(v,float) else v for k,v in row.items()} for row in table)
    sensitivity=[]
    for edge in (.15,.25,.35):
        for ceiling in (.35,.50,.65):
            candidates=[(r,decide((r["core_axis"],r["core_residual"]),
                                  (r["shell_axis"],r["shell_residual"]),edge,ceiling)) for r in table]
            transfer=[(r,call) for r,call in candidates if r["role"]=="SFX transfer"]
            sensitivity.append({"edge":edge,"ceiling":ceiling,
                "transfer_correct":sum(call==r["reported"]+"-like" for r,call in transfer),
                "transfer_abstained":sum(call=="Abstain" for r,call in transfer),
                "intermediate_call":next(call for r,call in candidates if r["pdb"]=="6T3A"),
                "minor_conformers_abstained":sum(call=="Abstain" and r["role"]=="Occupancy audit" for r,call in candidates)})
    with (out/"sensitivity.csv").open("w",encoding="utf-8",newline="") as f:
        writer=csv.DictWriter(f,fieldnames=sensitivity[0].keys(),lineterminator="\n")
        writer.writeheader()
        writer.writerows(sensitivity)
    for filename,item in (("method.json",geometry),("three_d.json",overlay)):
        (out/filename).write_bytes((json.dumps(item,ensure_ascii=False,separators=(",",":"))+"\n").encode())
    return table,geometry


def extract(source,target):
    from Bio.PDB.MMCIF2Dict import MMCIF2Dict
    target.mkdir(parents=True,exist_ok=True)
    for pdb in REFERENCES:
        path=source/f"{pdb}.cif"
        doc=MMCIF2Dict(str(path))
        columns=("auth_seq_id","label_comp_id","label_atom_id","label_alt_id","occupancy","Cartn_x","Cartn_y","Cartn_z",
                 "label_asym_id","pdbx_PDB_model_num","pdbx_PDB_ins_code")
        rows=[]
        for n,comp,atom,alt,occ,x,y,z,chain,model,icode in zip(*(doc["_atom_site."+col] for col in columns)):
            if chain!="A" or model!="1" or not n.lstrip("-").isdigit() or icode not in {".","?"}:
                continue
            if comp!="PIA" and atom not in {"CA","CB"}:
                continue
            if comp=="PIA" and atom.startswith("H"):
                continue
            rows.append([int(n),comp,atom,"" if alt in {".","?"} else alt,float(occ),float(x),float(y),float(z)])
        snapshot={"pdb":pdb,"data_source":f"https://www.rcsb.org/structure/{pdb}",
                  "license":"CC0-1.0","upstream_sha256":hashlib.sha256(path.read_bytes()).hexdigest(),
                  "coordinates":rows}
        (target/f"{pdb}.json").write_bytes((json.dumps(snapshot,separators=(",",":"))+"\n").encode())


if __name__=="__main__":
    parser=ArgumentParser(description=__doc__)
    parser.add_argument("--data",type=Path,default=Path("data"))
    parser.add_argument("--out",type=Path,default=Path("results"))
    parser.add_argument("--extract",type=Path)
    args=parser.parse_args()
    if args.extract:
        extract(args.extract,args.data)
    result,meta=main(args.data,args.out)
    for row in result:
        print(f'{row["pdb"]} {row["alt"]:4} {row["ca_nearest"]:8} core {row["core_axis"]:.2f}, shell {row["shell_axis"]:.2f}, {row["dual_call"]}')
