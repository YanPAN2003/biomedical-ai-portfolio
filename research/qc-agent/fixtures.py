"""Independent synthetic microscopy batches and injected validation faults."""
import argparse
import json
from copy import deepcopy
from pathlib import Path
from random import Random

SIZE = 24
CHECKS = ("inspect_manifest", "inspect_assets", "inspect_registration")
CASES = {
    "dev-01": ("duplicate", "missing"),
    "dev-02": ("unit", "mismatch"),
    "dev-03": ("timeout", "conflict"),
    "holdout-01": (),
    "holdout-02": ("duplicate", "unit"),
    "holdout-03": ("missing", "mismatch"),
    "holdout-04": ("timeout",),
    "holdout-05": ("conflict",),
    "holdout-06": ("duplicate", "missing", "unit", "mismatch"),
    "holdout-07": ("conflict", "unit", "duplicate"),
    "holdout-08": ("timeout", "missing", "mismatch"),
}
FAULT_TYPES = {
    "duplicate": "duplicate_id", "missing": "missing_image", "unit": "unit_mismatch",
    "mismatch": "mask_mismatch", "timeout": "check_timeout", "conflict": "evidence_conflict",
}


def generate(case_id):
    if case_id not in CASES:
        raise KeyError("Unknown fixture")
    seed = int(case_id.rsplit("-", 1)[1]) + (32670 if case_id.startswith("holdout") else 1000)
    rng = Random(seed)
    sample_ids = rng.sample(range(10, 99), 5)
    rows, images, masks = [], {}, {}
    for number in sample_ids:
        sample = f"S{number}"
        image_id, mask_id = f"I{number}", f"M{number}"
        cx, cy = rng.randrange(7, 17), rng.randrange(7, 17)
        radius = rng.randrange(3, 6)
        target = [[int((x-cx)**2 + (y-cy)**2 <= radius**2) for x in range(SIZE)] for y in range(SIZE)]
        pixels = [[rng.randrange(8, 35) + 170 * value for value in row] for row in target]
        rows.append({"sample_id": sample, "image_id": image_id, "mask_id": mask_id,
                     "pixel_pitch": .65, "pitch_unit": "um"})
        images[image_id] = {"pixels": pixels, "grid_origin": [0, 0]}
        masks[mask_id] = {"pixels": target, "image_id": image_id, "grid_origin": [0, 0]}
    duplicate, missing, wrong_unit, wrong_mask, conflict = rows
    acquisition = {row["image_id"]: {"grid_origin": [0, 0], "pixel_pitch_um": .65} for row in rows}
    issues = []
    timeout = False
    for fault in CASES[case_id]:
        if fault == "duplicate":
            rows.append(deepcopy(duplicate))
            subject = duplicate["sample_id"]
        elif fault == "missing":
            del images[missing["image_id"]]
            subject = missing["sample_id"]
        elif fault == "unit":
            wrong_unit["pitch_unit"] = "mm"
            subject = wrong_unit["sample_id"]
        elif fault == "mismatch":
            mask = masks[wrong_mask["mask_id"]]
            mask["pixels"] = [[0] * 6 + row[:-6] for row in mask["pixels"]]
            subject = wrong_mask["sample_id"]
        elif fault == "conflict":
            acquisition[conflict["image_id"]]["grid_origin"] = [4, 0]
            subject = conflict["sample_id"]
        else:
            timeout = True
            subject = "batch"
        issues.append({"kind": FAULT_TYPES[fault], "subject": subject})
    return {
        "case_id": case_id, "rows": rows, "images": images, "masks": masks,
        "acquisition": acquisition, "timeout_assets_once": timeout,
    }, sorted(issues, key=lambda issue: (issue["kind"], issue["subject"]))


def export(output):
    output.mkdir(parents=True, exist_ok=True)
    for case_id in CASES:
        data, expected = generate(case_id)
        for suffix, value in (("input", data), ("expected", expected)):
            (output / f"{case_id}.{suffix}.json").write_text(json.dumps(value, separators=(",", ":")) + "\n",
                                                            encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    export(parser.parse_args().out)
