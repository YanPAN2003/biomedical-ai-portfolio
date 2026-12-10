"""Generate an invented 96-well photometric assay with an independent fault ledger."""
from copy import deepcopy
from random import Random
from statistics import median

WELLS = tuple(f"{r}{c:02}" for r in "ABCDEFGH" for c in range(1, 13))
BLANKS, CONTROLS = WELLS[:4], WELLS[4:8]
TYPES = {"blank": "Blank offset", "drift": "Control drift",
         "replicate": "Replicate disagreement", "identity": "Sample identity conflict"}


def plate(split, n):
    pid = f"{split.upper()}-{n:02}"
    rng = Random((81772 if split == "test" else 49457) + n)
    background = rng.uniform(.025, .042)
    wells = {}
    manifest = {}
    for index, pos in enumerate(WELLS):
        if pos in BLANKS:
            label, kind, target = f"BLK-{index+1}", "blank", 0
        elif pos in CONTROLS:
            label, kind, target = "QC-REFERENCE", "control", .54
        else:
            k = (index - 8)//2
            pair_rng = Random((66391 if split == "test" else 18773) + 127*n + k)
            label, kind, target = f"{pid}-S{k+1:02}", "sample", pair_rng.uniform(.30, .82)
        observed = round(background + target + rng.uniform(-.009, .009), 4)
        manifest[pos] = label
        wells[pos] = {"well": pos, "kind": kind, "recorded_id": label, "signal": observed}
    return {"plate": pid, "wells": wells, "manifest": manifest}


def evaluation():
    # Group selection and locations are fixed by protocol, before reading results.
    faults = {i: type_ for block, type_ in enumerate(TYPES) for i in range(1+3*block, 4+3*block)}
    rows, clean, truth = [], {}, {}
    for n in range(1, 21):
        pristine = plate("test", n)
        clean[pristine["plate"]] = pristine
        observed = deepcopy(pristine)
        kind = faults.get(n)
        if kind == "blank":
            touched = list(WELLS)
            for well in observed["wells"].values():
                well["signal"] = round(well["signal"] + .105, 4)
        elif kind == "drift":
            touched = list(CONTROLS)
            for pos in touched:
                observed["wells"][pos]["signal"] += .17
                observed["wells"][pos]["signal"] = round(observed["wells"][pos]["signal"], 4)
        elif kind in {"replicate", "identity"}:
            i = 8 + (12*n) % 88
            chosen = WELLS[i+1]
            touched = [chosen]
            if kind == "replicate":
                observed["wells"][chosen]["signal"] = round(observed["wells"][chosen]["signal"] + .26, 4)
            else:
                observed["wells"][chosen]["recorded_id"] = f"{pristine['plate']}-MISMATCH"
        else:
            touched = []
        truth[pristine["plate"]] = {"fault": kind, "changed_wells": touched}
        rows.append(observed)
    return rows, clean, truth


def blank_value(data):
    return median(data["wells"][key]["signal"] for key in BLANKS)
