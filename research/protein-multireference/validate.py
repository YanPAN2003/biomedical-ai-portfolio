"""Study-level validation of fixed public fluorescent protein structures."""
import argparse
import json
import sys
from itertools import combinations
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.extend(str(HERE.parent / name) for name in ("protein-structure-audit", "protein-state-audit"))
from audit import PANELS, read_crystal, read_model, scores
from state_audit import STATES, decide, descriptors, project, read, rmsd

CUTOFFS = (.75, 1., 1.25)
EDGES = (.15, .25, .35)
CEILINGS = (.35, .50, .65)
NAMES = {"P42212": "GFP", "Q9U6Y8": "DsRed"}


def stack(coords, positions):
    return np.array([coords[p] for p in positions])


def reference_fold(accession, held, model, refs, names):
    other = [pdb for pdb in names if pdb != held]
    dev_support = set(model).intersection(*(set(c) for pdb in other for c in refs[pdb].values()))
    fit_support = sorted(dev_support.intersection(*(set(c) for c in refs[held].values())))
    if len(fit_support) < .75 * len(model):
        raise ValueError("Insufficient common C-alpha coverage")
    locations = np.array(fit_support)
    prediction = np.array([model[pos][1] for pos in fit_support])
    controls = {}
    chains, overlays = [], []
    for pdb in [*other, held]:
        errors = []
        for chain, coordinates in refs[pdb].items():
            ref = stack(coordinates, fit_support)
            global_metrics, local, residual, _, fitted = scores(ref, prediction, locations)
            errors.append(residual)
            if pdb != held:
                continue
            chains.append({"chain": chain, "rmsd_a": global_metrics["rmsd_a"],
                           "lddt_ca": global_metrics["lddt_ca"], "p95_a": global_metrics["p95_a"]})
            overlays.append({
                "label": f"{NAMES[accession]} · {pdb}/{chain}", "accession": accession,
                "pdb": pdb, "chain": chain, "positions": fit_support,
                "rmsd": global_metrics["rmsd_a"], "reference": ref.round(4).tolist(),
                "prediction": fitted.round(4).tolist(),
                "metrics": [{"plddt": float(model[pos][2]), "lddt_ca_100": float(100 * n) if np.isfinite(n) else None,
                             "fitted_error_a": float(e)} for pos, n, e in zip(fit_support, local, residual)],
            })
        controls[pdb] = np.median(errors, axis=0)
    training = np.median([controls[pdb] for pdb in other], axis=0)
    held_error = controls[held]
    thresholds = []
    for cutoff in CUTOFFS:
        a, b = training >= cutoff, held_error >= cutoff
        thresholds.append({"cutoff_a": cutoff, "other_flagged": int(a.sum()), "held_flagged": int(b.sum()),
                           "only_other": int((a & ~b).sum()), "only_held": int((b & ~a).sum()),
                           "changed": int((a != b).sum())})
    summary = {"accession": accession, "held_pdb": held, "source_pdbs": other,
               "development_positions": len(dev_support), "paired_positions": len(fit_support),
               "held_chains": chains, "chain_median_rmsd_a": float(np.median([r["rmsd_a"] for r in chains])),
               "thresholds": thresholds}
    return summary, overlays


def static_validation(meta):
    data = HERE.parent / "protein-structure-audit" / "data"
    folds, overlays, supplemental = [], [], []
    for accession, pdbs in PANELS.items():
        seq, prediction = read_model(data / f"AF-{accession}.pdb")
        refs = {pdb: read_crystal(data / f"{pdb}.cif", seq)[1] for pdb in pdbs}
        if len({meta[pdb]["doi"] for pdb in pdbs}) != len(pdbs):
            raise ValueError("Overlapping studies cannot be treated as independent.")
        for pdb in pdbs:
            fold, new_overlays = reference_fold(accession, pdb, prediction, refs, pdbs)
            folds.append(fold)
            overlays.extend(new_overlays)
        if accession == "P42212":
            extra = "9PQC"
            refs[extra] = read_crystal(data / f"{extra}.cif", seq)[1]
            fold, new_overlays = reference_fold(accession, extra, prediction, refs, pdbs)
            supplemental.append(fold)
            overlays.extend(new_overlays)
    return folds, supplemental, overlays


def state_rows_for_holdout(held_doi, states, atoms, meta):
    candidates = {}
    for pdb, alt, known, role in states:
        doi = meta[pdb]["doi"]
        if doi != held_doi and role in {"Anchor", "SFX transfer"}:
            candidates.setdefault(doi, {})[known] = (pdb, alt)
    pair = next((choices for choices in candidates.values() if {"Off", "On"} <= choices.keys()), None)
    if pair is None:
        return None
    off_key, on_key = pair["Off"], pair["On"]
    off, on = atoms[off_key], atoms[on_key]
    anchor_support = set(off).intersection(on)
    core = sorted(k for k in anchor_support if k[1] == "PIA")
    anchor_ca = sorted(k for k in anchor_support if k[2] == "CA" and 4 <= k[0] <= 229)
    nearby = {k[0] for k in anchor_support if k[2] in {"CA", "CB"}
              and min(np.linalg.norm(state[k]-state[c]) for c in core for state in (off, on)) < 6.}
    shell = sorted(k for k in anchor_support if k[0] in nearby and k[2] in {"CA", "CB"} and k[1] != "PIA")
    core_pairs = list(combinations(core, 2))
    shell_pairs = [(a, b) for a, b in combinations(shell, 2) if a[0] != b[0] and
                   min(np.linalg.norm(state[a]-state[b]) for state in (off, on)) < 9.]
    rows = []
    for pdb, alt, known, _ in states:
        if meta[pdb]["doi"] != held_doi:
            continue
        target = atoms[(pdb, alt)]
        ca = [key for key in anchor_ca if key in target]
        result = {"pdb": pdb, "alt": alt or "main", "reported": known, "ca_support": len(ca)}
        pair_groups = [[(a, b) for a, b in anchor_pairs if a in target and b in target]
                       for anchor_pairs in (core_pairs, shell_pairs)]
        result["core_pairs"], result["shell_pairs"] = map(len, pair_groups)
        if len(ca) < .75 * len(anchor_ca) or any(len(group) < .75 * len(full)
                         for group, full in zip(pair_groups, (core_pairs, shell_pairs))):
            rows.append({**result, "call": "Abstain", "reason": "coverage", "thresholds": []})
            continue
        global_dist = [rmsd(stack(anchor, ca), stack(target, ca)) for anchor in (off, on)]
        channels = [project(*(descriptors(group, sample) for sample in (off, on, target)))
                    for group in pair_groups]
        thresholds = [{"edge": edge, "ceiling": ceiling, "call": decide(*channels, edge, ceiling)}
                      for edge in EDGES for ceiling in CEILINGS]
        rows.append({**result, "rmsd_off_a": global_dist[0], "rmsd_on_a": global_dist[1],
                     "ca_nearest": "Off-like" if global_dist[0] < global_dist[1] else "On-like",
                     "core": channels[0], "shell": channels[1], "call": decide(*channels),
                     "thresholds": thresholds})
    return {"held_study": held_doi, "off_anchor": off_key, "on_anchor": on_key,
            "anchor_study": meta[off_key[0]]["doi"], "rows": rows}


def state_validation(meta):
    data = HERE.parent / "protein-state-audit" / "data"
    atoms = {(pdb, alt): read(data / f"{pdb}.json", alt) for pdb, alt, _, _ in STATES}
    studies = dict.fromkeys(meta[pdb]["doi"] for pdb, _, _, _ in STATES)
    return [state_rows_for_holdout(study, STATES, atoms, meta) for study in studies]


def main(out):
    metadata = {row["pdb"]: row for row in json.loads((HERE / "study-sources.json").read_text(encoding="utf-8"))}
    folds, supplemental, overlays = static_validation(metadata)
    state = state_validation(metadata)
    out.mkdir(parents=True, exist_ok=True)
    for name, value in (("folds.json", {"prediction": folds, "supplemental": supplemental, "state": state}),
                        ("viewer-data.json", overlays)):
        (out / name).write_bytes((json.dumps(value, allow_nan=False, separators=(",", ":")) + "\n").encode())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    main(parser.parse_args().out)
