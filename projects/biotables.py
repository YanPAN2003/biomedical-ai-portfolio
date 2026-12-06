"""Audit a synthetic specimen and measurement join without silent coercion."""
from collections import Counter
import math
from .figures import chart, line, text


def make_tables():
    register = [{"sample": key, "batch": batch} for key,batch in
                (("SIM-A","LOT-1"),("SIM-B","LOT-1"),("SIM-C","LOT-2"),("SIM-D","LOT-2"))]
    values = (("SIM-A","12.4","mg/L"),("SIM-B","9.2","mg/L"),("SIM-B","9.8","mg/L"),
              ("SIM-C","8.2","g/L"),("SIM-D","","mg/L"),("SIM-X","7.6","mg/L"))
    return register,[dict(zip(("sample","value","unit"),row)) for row in values]


def quality(register, measurements):
    sample_counts = Counter(row["sample"] for row in register)
    measure_counts = Counter(row["sample"] for row in measurements)
    unique = {row["sample"]: row["batch"] for row in register if sample_counts[row["sample"]] == 1}
    usable, issues = [], []
    issue_counts = Counter()
    for row_number, row in enumerate(measurements, 1):
        key = row["sample"]
        flags = []
        if sample_counts[key] == 0:
            flags.append("unknown_sample")
        if sample_counts[key] > 1:
            flags.append("nonunique_registry_key")
        if measure_counts[key] > 1:
            flags.append("duplicate_measurement")
        if row["unit"] != "mg/L":
            flags.append("unexpected_unit")
        try:
            value = float(row["value"])
            if not math.isfinite(value):
                raise ValueError("Nonfinite")
        except ValueError:
            flags.append("missing_or_invalid_reading")
        if flags:
            issues.append({"source_row": row_number, "sample": key, "flags": flags})
            issue_counts.update(flags)
        else:
            usable.append({"source_row": row_number, "sample": key, "batch": unique[key], "value_mg_l": value})
    absent = sorted(key for key in sample_counts if not measure_counts[key])
    return {"registry_rows": len(register), "measurement_rows": len(measurements),
            "accepted": usable, "quarantined": issues, "registered_without_measurement": absent,
            "duplicate_registry_keys": sorted(key for key,count in sample_counts.items() if count > 1),
            "issue_counts": dict(sorted(issue_counts.items()))}


def run():
    register, measurements = make_tables()
    return {**quality(register,measurements), "input_registry": register, "input_measurements": measurements}


def figure(result):
    parts = [text(32,76,"6 input rows / 1 linked / 5 quarantined",16)]
    labels = {"unknown_sample":"Unknown sample","duplicate_measurement":"Duplicate measurement",
              "unexpected_unit":"Unexpected unit","missing_or_invalid_reading":"Missing or invalid value",
              "nonunique_registry_key":"Non-unique registry key"}
    flagged = {row["source_row"]:row for row in result["quarantined"]}
    for i,row in enumerate(result["input_measurements"],1):
        y=104 + 38*i
        flags = flagged.get(i,{}).get("flags",[])
        parts += [line(32,y+12,728,y+12),text(32,y,f'{i:02}   {row["sample"]}'),
                  text(220,y," / ".join(labels[x] for x in flags) or "Accepted → LOT-1")]
    return chart("Traceable sample-to-batch validation",371,parts)
