"""Create a minimal experimental-coordinate snapshot from public mmCIF records."""
from argparse import ArgumentParser
import hashlib
import json
from pathlib import Path
import shutil
from Bio.PDB.MMCIF2Dict import MMCIF2Dict
from Bio.PDB.mmcifio import MMCIFIO

EXPERIMENTS=("1GFL","1W7S","1ZGO","1G7K","9PQC")
CIF_FIELDS=(
    "_entity_poly_seq.entity_id","_entity_poly_seq.num","_entity_poly_seq.mon_id",
    "_refine.ls_d_res_high",
    *("_atom_site."+key for key in (
        "group_PDB","label_atom_id","label_comp_id","label_entity_id","label_seq_id","label_asym_id",
        "auth_asym_id","label_alt_id","occupancy","Cartn_x","Cartn_y","Cartn_z","pdbx_PDB_model_num")),
)


def prepare(source, target, provenance):
    target.mkdir(parents=True,exist_ok=True)
    rows=[]
    for pdb in EXPERIMENTS:
        file=source/f"{pdb}.cif"
        doc=MMCIF2Dict(str(file))
        subset={"data_":doc["data_"],**{key:doc[key] for key in CIF_FIELDS if key in doc and not key.startswith("_atom_site.")}}
        primary=[i for i,(atom,model) in enumerate(zip(doc["_atom_site.label_atom_id"],doc["_atom_site.pdbx_PDB_model_num"]))
                 if atom=="CA" and model=="1"]
        subset.update({key:[doc[key][i] for i in primary] for key in CIF_FIELDS if key.startswith("_atom_site.")})
        emitter=MMCIFIO()
        emitter.set_dict(subset)
        output=target/file.name
        emitter.save(str(output))
        output.write_bytes(output.read_bytes().replace(b"\r\n",b"\n"))
        rows.append({"file":file.name,"upstream":f"https://files.rcsb.org/download/{pdb}.cif",
                     "upstream_sha256":hashlib.sha256(file.read_bytes()).hexdigest(),
                     "snapshot_sha256":hashlib.sha256(output.read_bytes()).hexdigest(),
                     "license":"CC0-1.0","selection":"Model 1 C-alpha coordinate fields, polymer mapping and resolution only."})
    for accession in ("P42212","Q9U6Y8"):
        for suffix in (".pdb",".json"):
            file=source/f"AF-{accession}{suffix}"
            copied=target/file.name
            if file.resolve()!=copied.resolve():
                shutil.copyfile(file,copied)
        metadata=json.loads((target/f"AF-{accession}.json").read_text(encoding="utf-8"))
        copied=target/f"AF-{accession}.pdb"
        rows.append({"file":copied.name,"upstream":metadata["pdbUrl"],"snapshot_sha256":hashlib.sha256(copied.read_bytes()).hexdigest(),
                     "license":"CC-BY-4.0","selection":"Unmodified AlphaFold DB prediction snapshot."})
    provenance.write_bytes((json.dumps(rows,indent=2)+"\n").encode())


if __name__=="__main__":
    args=ArgumentParser(description=__doc__)
    args.add_argument("source",type=Path)
    args.add_argument("--out",type=Path,default=Path("data"))
    args.add_argument("--provenance",type=Path,default=Path("data_provenance.json"))
    a=args.parse_args()
    prepare(a.source,a.out,a.provenance)
