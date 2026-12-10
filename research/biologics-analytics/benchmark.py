"""Reproducible, independent analytical benchmarks on fictitious signals."""
import argparse
import json
from pathlib import Path

import numpy as np

CHARGES = np.arange(10, 17)
PROTON = 1.0072764666


def plain(values):
    return np.round(values, 7).tolist()


def ladder_matches(peaks, candidates, ppm):
    mz = peaks[:, 0] / (1 + ppm * 1e-6)
    records = []
    for mass in candidates:
        targets = mass / CHARGES + PROTON
        matches = []
        for charge, target in zip(CHARGES, targets):
            index = np.abs(mz - target).argmin()
            error = (mz[index] - target) / target * 1e6
            if abs(error) <= 7:
                matches.append({"z": int(charge), "mz": round(float(mz[index]), 6),
                                "error": round(float(error), 2), "height": round(float(peaks[index, 1]), 4)})
        longest = longest_run([row["z"] for row in matches])
        records.append({"mass": mass, "matches": matches, "run": longest, "accepted": longest >= 3})
    return records


def longest_run(values):
    best = run = 0
    previous = None
    for charge in values:
        run = run + 1 if previous is not None and charge == previous + 1 else 1
        best = max(best, run)
        previous = charge
    return best


def mass_case():
    rng = np.random.default_rng(189)
    candidates = [27440, 27500, 27532, 27564, 27642, 27731]
    true_masses = {27500, 27532}
    drift = 23
    lock_masses = np.array([1650.19, 2190.51, 2791.33])
    observed = lock_masses * (1 + (drift + rng.normal(0, .45, 3)) * 1e-6)
    ppm = float(np.median((observed / lock_masses - 1) * 1e6))
    rows = [(m, .025 + .028 * rng.random()) for m in rng.uniform(1600, 2810, 110)]
    for mass in candidates:
        # Negative controls include isolated hits and exactly two neighboring charges.
        states = CHARGES if mass == 27500 else [11, 12, 13, 14, 15] if mass == 27532 else (
            [14, 15] if mass == 27642 else [12])
        for z in states:
            mz = (mass / z + PROTON) * (1 + (drift + rng.normal(0, .75)) * 1e-6)
            amplitude = np.exp(-((z - 13.5) / 2.4) ** 2)
            rows.append((mz, (.96 if mass == 27500 else .36 if mass == 27532 else .18) * amplitude))
    peaks = np.array(sorted(rows))
    raw = ladder_matches(peaks, candidates, 0)
    calibrated = ladder_matches(peaks, candidates, ppm)
    return {"peaks": plain(peaks), "reference": plain(lock_masses), "observed": plain(observed),
            "ppm": round(ppm, 2), "raw": raw, "calibrated": calibrated, "truth": sorted(true_masses),
            "single_false": sum(bool(r["matches"]) and r["mass"] not in true_masses for r in calibrated),
            "accepted": [r["mass"] for r in calibrated if r["accepted"]]}


CONCENTRATIONS = np.array([4, 8, 16, 32, 64])
TIMES = np.arange(0, 171, 2)
START = 64
HELD = 2


def response(a, d, concentrations):
    """Unit-capacity single-site response; a is per nM per second."""
    rates = a * np.asarray(concentrations)[:, np.newaxis]
    equilibrium = rates / (rates + d)
    rise = equilibrium * (-np.expm1(-(rates+d) * np.minimum(TIMES, START)))
    return rise * np.exp(-d * np.maximum(TIMES - START, 0))


def fit_surface(curves, keep):
    y = curves[keep]
    center = np.log([.0018, .016])
    span = 2
    for _ in range(5):
        best = (np.inf, center, 0)
        for a in np.linspace(center[0]-span, center[0]+span, 13):
            for d in np.linspace(center[1]-span, center[1]+span, 13):
                model = response(np.exp(a), np.exp(d), CONCENTRATIONS[keep])
                capacity = np.sum(model*y) / np.sum(model**2)
                loss = np.mean((y - capacity*model)**2)
                if loss < best[0]:
                    best = (loss, np.array([a,d]), capacity)
        center = best[1]
        span /= 3
    a,d = np.exp(center)
    return float(a), float(d), float(best[2])


def binding_case():
    rng = np.random.default_rng(291)
    truth = .016 / .0018
    keep = np.arange(len(CONCENTRATIONS)) != HELD
    outcomes = {}
    single = response(.0018, .016, CONCENTRATIONS)
    distortion = response(.0052, .0038, CONCENTRATIONS)
    for key, mixture, capacity in (("reference", 0, 52), ("distorted", .33, 82)):
        actual = capacity * ((1-mixture) * single + mixture * distortion)
        measured = actual + rng.normal(0, .31, actual.shape)
        a,d,r = fit_surface(measured, keep)
        prediction = r * response(a,d,CONCENTRATIONS)
        error = measured-prediction
        outcomes[key] = {"measured": plain(measured), "prediction": plain(prediction),
                         "apparent_kd": round(d/a, 3), "ka": round(a*1e9, 1), "kd": round(d, 5),
                         "rmse": round(float(np.sqrt(np.mean(error[HELD]**2))), 3),
                         "capacity": round(r, 2)}
    return {"times": plain(TIMES), "concentrations": plain(CONCENTRATIONS),
            "held": HELD, "phase_change": START, "truth_kd": round(truth, 3), "surfaces": outcomes}


RETENTION = np.linspace(3.8, 8.5, 283)
MONOMER = 6.75
EARLY = 5.41


def gaussian(x, center, width):
    return np.exp(-.5*((x-center)/width)**2)/(width*np.sqrt(2*np.pi))


def trace(fraction, shift, rng):
    x = RETENTION
    return (.011 + .005*(x-x.mean()) + fraction*gaussian(x, EARLY+shift, .16)
            + (1-fraction)*gaussian(x, MONOMER+shift, .23) + rng.normal(0,.0025,x.shape))


def area(x, y, lo, hi):
    mask = (x >= lo) & (x <= hi)
    return np.trapezoid(y[mask], x[mask])


def integrate(y, shift):
    x = RETENTION
    lock = ((x < 4.5) | (x > 8.1))
    baseline = np.polyval(np.polyfit(x[lock], y[lock], 1), x)
    signal = y-baseline
    hmw = area(x, signal, EARLY+shift-.46, EARLY+shift+.46)
    main = area(x, signal, MONOMER+shift-.68, MONOMER+shift+.68)
    return 100*hmw/(hmw+main)


def stability_case():
    rng = np.random.default_rng(467)
    followup = np.arange(0, 5)
    lots = []
    for arm in ("shift", "increase"):
        for lot in range(12):
            fraction = .027 + rng.normal(0,.0021)
            drift = rng.normal(0,.014)
            change = 0 if arm == "shift" else rng.normal(.008,.0008)
            visits = []
            for day in followup:
                shift = drift + day * .145
                y = trace(fraction + day*change, shift, rng)
                measured = float(RETENTION[np.argmax(y)]-MONOMER)
                visits.append({"week": int(day), "trace": plain(y), "aligned_center": round(measured,3),
                               "fixed": round(integrate(y,0), 4), "aligned": round(integrate(y,measured),4)})
            lots.append({"arm":arm,"lot":lot+1,"visits":visits})
    report = {}
    for arm in ("shift", "increase"):
        report[arm] = {}
        for method in ("fixed", "aligned"):
            diffs = np.array([lot["visits"][-1][method] - lot["visits"][0][method]
                              for lot in lots if lot["arm"] == arm])
            bootstrap = np.mean(rng.choice(diffs, size=(2500,len(diffs)), replace=True),axis=1)
            report[arm][method] = {"mean":round(float(diffs.mean()),3),
                                   "interval":plain(np.quantile(bootstrap,[.025,.975]))}
    return {"x":plain(RETENTION),"monomer":MONOMER,"early":EARLY,"lots":lots,"deltas":report}


CASES = {"intact-mass": mass_case, "sensorgram-review": binding_case, "sec-stability": stability_case}


def save(out):
    for name, fn in CASES.items():
        folder = out / name
        folder.mkdir(parents=True, exist_ok=True)
        data = fn()
        (folder/"results.json").write_bytes((json.dumps(data, sort_keys=True, separators=(",",":"))+"\n").encode())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    save(parser.parse_args().out)
