"""Balanced crossed ANOVA and fixed-threshold drift monitoring on synthetic data."""
import argparse
import csv
import json
from pathlib import Path

import numpy as np

PARTS, OPERATORS, REPEATS = 12, 3, 3
ONSET = 20
RECOVER = 40
CHECKS = ("REF-A", "REF-B", "REF-C")
LEVELS = {"stable": 0., "mild": .055, "strong": .160}


def crossed(values):
    values = np.asarray(values, dtype=float)
    if values.ndim != 3 or min(values.shape) < 2 or not np.isfinite(values).all():
        raise ValueError("Finite balanced part × operator × repeat observations required")
    a, b, r = values.shape
    mean = values.mean()
    part = values.mean(axis=(1, 2))
    operator = values.mean(axis=(0, 2))
    cell = values.mean(axis=2)
    ss = {
        "part": float(b*r*((part-mean)**2).sum()),
        "operator": float(a*r*((operator-mean)**2).sum()),
        "interaction": float(r*((cell-part[:,None]-operator[None,:]+mean)**2).sum()),
        "repeatability": float(((values-cell[:,:,None])**2).sum()),
    }
    df = {"part": a-1, "operator": b-1, "interaction": (a-1)*(b-1), "repeatability": a*b*(r-1)}
    ms = {k: ss[k]/df[k] for k in ss}
    raw = {"repeatability": ms["repeatability"],
           "operator": (ms["operator"]-ms["interaction"])/(a*r),
           "interaction": (ms["interaction"]-ms["repeatability"])/r,
           "part": (ms["part"]-ms["interaction"])/(b*r)}
    result = {key: max(value, 0.) for key, value in raw.items()}
    result["gage"] = result["repeatability"]+result["operator"]+result["interaction"]
    result["total"] = result["gage"]+result["part"]
    if result["total"] <= 0:
        raise ValueError("Observed total variance is zero")
    return {"components_mm2":result, "unclipped_mm2":raw, "degrees_of_freedom":df, "sum_squares":ss, "mean_squares":ms,
            "gage_pct_contribution":100*result["gage"]/result["total"],
            "gage_pct_study_variation":100*np.sqrt(result["gage"]/result["total"])}


def generate_grr():
    rng = np.random.default_rng(41121)
    target = 25 + np.linspace(-.77,.77,PARTS) + rng.normal(0,.035,PARTS)
    operator = np.array([-.037, .007, .030])
    interaction = rng.normal(0,.025,(PARTS,OPERATORS))
    noise = rng.normal(0,.030,(PARTS,OPERATORS,REPEATS))
    values = target[:,None,None]+operator[None,:,None]+interaction[:,:,None]+noise
    return target, values


def observed(seed, bias=0., recovery=False):
    rng = np.random.default_rng(seed)
    offsets = np.array([-.009, .003, .006])
    errors = rng.normal(0,.029,(60,3))+offsets
    errors[ONSET:] += bias
    correction = 0.
    if recovery:
        # Independent reference fixture measured during the drift window.
        adjustment = np.random.default_rng(seed+8197).normal(bias,.029,(12,3))+offsets
        correction = float(adjustment.mean())
        errors[RECOVER:] -= correction
    return errors, correction


def envelope():
    rng=np.random.default_rng(832154)
    dev=rng.normal(0,.029,(36,3))+np.array([-.009,.003,.006])
    level=dev.mean(axis=1)
    center=float(level.mean())
    sd=float(level.std(ddof=1))
    return {"center_mm":center,"sd_mm":sd,"upper_mm":center+2.5*sd,"lower_mm":center-2.5*sd,
            "calibration_checks":len(dev),"multiplier":2.5}


def first_alarm(means, thresholds, consecutive):
    side=0
    streak=0
    for i,value in enumerate(means):
        direction=1 if value>thresholds["upper_mm"] else -1 if value<thresholds["lower_mm"] else 0
        streak=(streak+1 if direction==side else 1) if direction else 0
        side=direction
        if streak>=consecutive:
            return i
    return None


def seeded_evaluation(thresholds):
    scores=[]
    for level,bias in LEVELS.items():
        for replicate in range(120):
            errors,_=observed(105020+replicate,bias)
            vector=errors.mean(axis=1)
            for label,k in (("single",1),("sustained",3)):
                hit=first_alarm(vector,thresholds,k)
                scores.append({"condition":level,"replicate":replicate+1,"rule":label,"first_alarm":hit,
                               "false_before_onset":hit is not None and (level=="stable" or hit<ONSET),
                               "detected_after_onset":hit is not None and level!="stable" and hit>=ONSET,
                               "lag":hit-ONSET if hit is not None and level!="stable" and hit>=ONSET else None})
    return scores


def summaries(scores):
    result=[]
    for level in LEVELS:
        for rule in ("single","sustained"):
            rows=[x for x in scores if x["condition"]==level and x["rule"]==rule]
            lags=[x["lag"] for x in rows if x["lag"] is not None]
            result.append({"condition":level,"rule":rule,"runs":len(rows),
                           "false_alarms":sum(x["false_before_onset"] for x in rows),
                           "detected":len(lags),"median_lag":float(np.median(lags)) if lags else None})
    return result


def write_json(path,data):
    path.write_bytes((json.dumps(data,indent=2,sort_keys=True,allow_nan=False)+"\n").encode())


def write_csv(path,rows):
    with path.open("w",encoding="utf-8",newline="") as handle:
        writer=csv.DictWriter(handle,fieldnames=tuple(rows[0]),lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def run(out):
    target, values=generate_grr()
    grr=crossed(values)
    thresholds=envelope()
    errors, correction=observed(772410,LEVELS["strong"],recovery=True)
    chart=errors.mean(axis=1)
    rows=[{"part":f"P{i+1:02}","operator":f"O{j+1}","repeat":k+1,"reference_mm":round(float(target[i]),6),
           "measured_mm":round(float(values[i,j,k]),6),"error_mm":round(float(values[i,j,k]-target[i]),6)}
          for i,j,k in np.ndindex(values.shape)]
    checks=[{"check":i+1,"reference":alias,"phase":("before" if i<ONSET else "drift" if i<RECOVER else "after"),
             "error_mm":round(float(errors[i,j]),6),"over_upper":bool(chart[i]>thresholds["upper_mm"]),
             "outside":bool(chart[i]<thresholds["lower_mm"] or chart[i]>thresholds["upper_mm"])}
            for i in range(len(errors)) for j,alias in enumerate(CHECKS)]
    scores=seeded_evaluation(thresholds)
    phases={key:{"mean_mm":float(segment.mean()),"rmse_mm":float(np.sqrt((segment**2).mean())),
                 "outside_checks":int(((means>thresholds["upper_mm"])|(means<thresholds["lower_mm"])).sum()),"checks":len(means),"sustained_in_window":first_alarm(means,thresholds,3) is not None}
            for key,segment,means in (("before",errors[:ONSET],chart[:ONSET]),
                                     ("drift",errors[ONSET:RECOVER],chart[ONSET:RECOVER]),
                                     ("after",errors[RECOVER:],chart[RECOVER:]))}
    index=first_alarm(chart,thresholds,3)
    report={"study":{"parts":PARTS,"operators":OPERATORS,"repeats":REPEATS,"measurements":len(rows)},
            "gage":grr,"constant_bias_challenge":{"bias_mm":.16,"shifted_gage_pct_study_variation":float(crossed(values+.16)["gage_pct_study_variation"])},"limits":thresholds,"phases":phases,"independent_correction_mm":correction,
            "onset_check":ONSET+1,"recovery_check":RECOVER+1,
            "first_alarm_check":index+1 if index is not None else None,"monitor_trials":summaries(scores)}
    out.mkdir(parents=True,exist_ok=True)
    for name,data in (("results.json",report),("replay.json",{"grr":rows,"drift":checks,"limits":thresholds})):
        write_json(out/name,data)
    for name,data in (("gage-readings.csv",rows),("reference-checks.csv",checks),("monitor-trials.csv",scores)):
        write_csv(out/name,data)
    return report


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out",type=Path,required=True)
    result=run(parser.parse_args().out)
    print(json.dumps({k:result[k] for k in ("phases","first_alarm_check","monitor_trials")},indent=2))
