"""SEC integration stress tests with explicit report/withhold criteria."""
import argparse
import json
from pathlib import Path

import numpy as np

from benchmark import EARLY, MONOMER, RETENTION, gaussian, integrate, plain

SCENARIOS = ("shift", "curved_baseline", "overlap", "unexpected_peak", "low_signal", "coelution")
C2 = (RETENTION - RETENTION.mean()) / np.ptp(RETENTION)
REPLICATES = 12


def diagnostic(y):
    """Use a co-moving two-peak reference model and estimate the reportable fraction."""
    shift_at_apex = RETENTION[np.argmax(y)] - MONOMER
    best = None
    for shift in shift_at_apex + np.linspace(-.08, .08, 17):
        design = np.column_stack((
            gaussian(RETENTION, EARLY + shift, .16),
            gaussian(RETENTION, MONOMER + shift, .23),
            np.ones_like(C2), C2, C2**2,
        ))
        coefficients = np.linalg.lstsq(design, y, rcond=None)[0]
        residual = y - design @ coefficients
        rmse = float(np.sqrt(np.mean(residual**2)))
        if best is None or rmse < best["rmse"]:
            best = {"shift": float(shift), "coefficients": coefficients, "fit": design @ coefficients,
                    "rmse": rmse}
    peak, monomer = best["coefficients"][:2]
    baseline = best["coefficients"][2:] @ np.array([np.ones_like(C2), C2, C2**2])
    # The thresholds are demonstration criteria on synthetic instrument scale.
    reference_height = monomer / (.23 * np.sqrt(2*np.pi))
    relative_residual = best["rmse"] / reference_height if reference_height > 0 else np.inf
    reasons = []
    if abs(best["shift"]) > .75:
        reasons.append("retention")
    if monomer + peak < .35:
        reasons.append("signal")
    if peak <= 0 or monomer <= 0:
        reasons.append("negative_area")
    if relative_residual > .006:
        reasons.append("residual")
    value = 100*peak/(peak + monomer) if peak + monomer > 0 else None
    return {"model": plain(best["fit"]), "baseline": plain(baseline), "shift": round(best["shift"],4),
            "ratio": round(float(value),4) if value is not None else None,
            "residual_pct": round(100*relative_residual,4) if np.isfinite(relative_residual) else None,
            "reasons": reasons}


def challenge():
    rng = np.random.default_rng(61833)
    results = {}
    for scenario in SCENARIOS:
        rows = []
        for _ in range(REPLICATES):
            fraction = float(rng.uniform(.021,.069))
            shift = float(rng.uniform(-.42,.62))
            multiplier = float(rng.uniform(.88,1.09))
            early_shift = .57 if scenario == "overlap" else 0
            height = .16 if scenario == "low_signal" else 1
            curvature = .36 if scenario == "curved_baseline" else 0
            added_center, added_fraction = (EARLY, .025) if scenario == "coelution" else (
                (5.95, .022) if scenario == "unexpected_peak" else (EARLY,0))
            profile = (height * multiplier * (fraction*gaussian(RETENTION, EARLY+shift+early_shift,.16)
                      + (1-fraction)*gaussian(RETENTION, MONOMER+shift,.23)
                      + added_fraction*gaussian(RETENTION, added_center+shift,.16)))
            observed = profile + .021 + C2*.018 + curvature*C2**2 + rng.normal(0,.0024,len(C2))
            apex = RETENTION[np.argmax(observed)] - MONOMER
            rows.append({"truth":round(100*fraction,4), "observed":plain(observed),
                         "fixed":round(integrate(observed,0),4), "apex":round(integrate(observed,apex),4),
                         **diagnostic(observed)})
        accepted = [row for row in rows if not row["reasons"]]
        def err(key,sample):
            return round(float(np.mean([abs(row[key]-row["truth"]) for row in sample])),3) if sample else None
        results[scenario] = {"accepted":len(accepted), "total":len(rows),
                             "fixed_mae":err("fixed",rows), "apex_mae":err("apex",rows),
                             "accepted_mae":err("ratio",accepted), "rows":rows}
    return {"x":plain(RETENTION), "criteria":{"max_shift":.75,"min_area":.35,"max_residual_pct":.6},
            "scenarios":results}


def save(path):
    report = challenge()
    path.write_bytes((json.dumps(report, sort_keys=True, separators=(",",":"))+"\n").encode())
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    args.out.parent.mkdir(parents=True, exist_ok=True)
    report = save(args.out)
    for name,row in report["scenarios"].items():
        print(name, row["accepted"],row["total"],row["apex_mae"],row["accepted_mae"])
