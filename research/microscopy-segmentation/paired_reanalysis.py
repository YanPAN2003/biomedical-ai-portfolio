"""Re-score existing paired synthetic fields with explicit estimands."""
import csv
from pathlib import Path

import numpy as np


def comparison(path):
    with Path(path).open(encoding="utf-8",newline="") as handle:
        rows=list(csv.DictReader(handle))
    samples={}
    for row in rows:
        field=row["group"]
        method=row["method"]
        group=samples.setdefault(field,{})
        if method in group:
            raise ValueError("Duplicate field and method")
        group[method]=row
    if len(samples)!=72 or any(set(g)!={"opencv","tiny_unet","frozen_dino"} for g in samples.values()):
        raise ValueError("Expected 72 complete paired synthetic fields")
    fields=sorted(samples)
    unet,dino=([samples[field][name] for field in fields] for name in ("tiny_unet","frozen_dino"))
    difference=np.array([float(b["dice"])-float(a["dice"]) for a,b in zip(unet,dino)])
    unet_c,dino_c=(np.array([int(row["small_recovered"]) for row in rows]) for rows in (unet,dino))
    n_a,n_b=([int(row["small_total"]) for row in rows] for rows in (unet,dino))
    if n_a!=n_b or not sum(n_a):
        raise ValueError("Small target denominators disagree")
    n=np.array(n_a)
    draws=np.random.default_rng(6217).integers(0,len(fields),size=(5000,len(fields)))
    numerator=(dino_c-unet_c)[draws].sum(1)
    denominator=n[draws].sum(1)
    return {"n":len(fields),"dice_difference":float(difference.mean()),
            "dice_interval":np.quantile(difference[draws].mean(1),[.025,.975]).tolist(),
            "small_targets":int(n.sum()),"unet_covered":int(unet_c.sum()),"dino_covered":int(dino_c.sum()),
            "coverage_difference":float((dino_c-unet_c).sum()/n.sum()),
            "coverage_interval":np.quantile(numerator[denominator>0]/denominator[denominator>0],[.025,.975]).tolist()}
