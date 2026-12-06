"""Synthetic analytical assay QC before aggregation at sample level."""
from statistics import mean, stdev
from .figures import chart, dot, line, text

LIMIT = 1.2
CV_LIMIT = .12


def assemble():
    samples = {"A": {"A1":[.47,.49],"A2":[.52,.51],"A3":[.52,1.44]},
               "B": {"B1":[.64,.65],"B2":[.60,.62],"B3":[.37,.79]}}
    return (.050,.054,.051),samples


def qc(blanks, groups):
    baseline = mean(blanks)
    audit, results = [], {}
    for group,samples in groups.items():
        naive, accepted = [], []
        for key,readings in samples.items():
            corrected = [v-baseline for v in readings]
            naive.append(mean(corrected))
            flags = []
            if any(v > LIMIT for v in readings):
                flags.append("above_calibration")
            if len(readings) < 2 or mean(corrected) <= 0:
                flags.append("not_assessable")
            else:
                cv = stdev(corrected)/mean(corrected)
                if cv > CV_LIMIT:
                    flags.append("replicate_cv")
            if not flags:
                accepted.append(mean(corrected))
            audit.append({"group":group,"sample":key,"raw_readings":readings,"flags":flags})
        results[group] = {"raw_group_mean": round(mean(naive),5),
                          "accepted_group_mean": round(mean(accepted),5) if accepted else None,
                          "accepted_samples":len(accepted),"input_samples":len(naive)}
    return {"blank_mean":round(baseline,6),"upper_limit":LIMIT,"max_cv":CV_LIMIT,
            "groups":results,"audit":audit}


def run():
    return qc(*assemble())


def figure(result):
    x = lambda value: 130+590*(value-.35)/.35
    parts = [text(32,79,"Group means after blank subtraction / a.u."),
             text(32,106,"Charcoal: all samples     Green: accepted samples")]
    for idx,(name, group) in enumerate(result["groups"].items()):
        y=151+60*idx
        parts += [text(32,y+5,"Group " + name),line(x(.35),y,x(.7),y),
                  dot(x(group["raw_group_mean"]),y-9,"#19231f",5),
                  dot(x(group["accepted_group_mean"]),y+9,"#176659",5)]
    for value in (.35,.40,.45,.50,.55,.60,.65,.70):
        parts.append(text(x(value),253,f"{value:.2f}",13,anchor="middle"))
    parts.append(text(32,286,"QC excludes one sample per group and retains both audit records."))
    return chart("Assay QC can change the group ordering",314,parts)
