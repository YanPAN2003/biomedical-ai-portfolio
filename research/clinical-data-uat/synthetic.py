"""Deterministic fictional study generator; the label ledger is for scoring only."""
from copy import deepcopy
from datetime import date, timedelta
from random import Random

VISITS = {"BASELINE": 0, "WEEK_2": 14, "WEEK_4": 28}
CASE_COUNTS = {"development": 2, "holdout": 6}
RULES = {
    "R01": ("Required visit missing", "major", "Clinical Operations"),
    "R02": ("Duplicate visit record", "major", "Clinical Operations"),
    "R03": ("Laboratory unit mismatch", "critical", "Central Lab"),
    "R04": ("Laboratory result missing", "critical", "Central Lab"),
    "R05": ("Visit outside the scheduled window", "major", "Clinical Operations"),
    "R06": ("Site outside valid master data", "critical", "Master Data"),
}


def generate(split):
    repetitions = CASE_COUNTS[split]
    tag = "DEV" if split == "development" else "VAL"
    rng = Random(6127 if split == "development" else 29143)
    rows = {table: {} for table in ("sites", "subjects", "visits", "labs")}
    for n in range(4):
        key = f"SITE-{n+1:02}"
        rows["sites"][key] = {"id": key, "active": n < 3}
    subjects = []
    for n in range(1, repetitions * 20 + 1):
        sid = f"{tag}-{n:03}"
        subjects.append(sid)
        site = f"SITE-{rng.randint(1, 3):02}"
        enrolled = date(2026, 6, 1) + timedelta(days=rng.randrange(60))
        rows["subjects"][sid] = {"id": sid, "site": site, "enrolled": enrolled.isoformat()}
        for label, offset in VISITS.items():
            visit_id = f"{sid}-{label}"
            visit_date = enrolled + timedelta(days=offset + (rng.randint(-2, 2) if offset else 0))
            rows["visits"][visit_id] = {"id": visit_id, "subject": sid, "visit": label, "date": visit_date.isoformat()}
            if label != "WEEK_4":
                lab_id = f"LAB-{visit_id}"
                rows["labs"][lab_id] = {"id": lab_id, "subject": sid, "visit_id": visit_id,
                                        "analyte": "SIM-MARKER", "value": round(rng.uniform(10, 90), 2), "unit": "AU"}
    clean = deepcopy(rows)
    ledger = []
    picks = iter(rng.sample(subjects, 6 * repetitions))
    for rule in RULES:
        for _ in range(repetitions):
            sid = next(picks)
            visit = f"{sid}-WEEK_2"
            lab = f"LAB-{visit}"
            if rule == "R01":
                table, key, subject_key = "visits", f"{sid}-WEEK_4", "WEEK_4"
                before = rows[table].pop(key)
                patch = {"table": table, "key": key, "expected": None, "replacement": before}
            elif rule == "R02":
                table, key, subject_key = "visits", visit + "-COPY", "WEEK_2"
                dup = {**rows[table][visit], "id": key}
                rows[table][key] = dup
                patch = {"table": table, "key": key, "expected": dup, "replacement": None}
            else:
                table, key, subject_key, field, value = {
                    "R03": ("labs", lab, lab, "unit", "mAU"),
                    "R04": ("labs", lab, lab, "value", None),
                    "R05": ("visits", visit, visit, "date", (
                         date.fromisoformat(rows["subjects"][sid]["enrolled"]) + timedelta(days=22)).isoformat()),
                    "R06": ("subjects", sid, sid, "site", "SITE-04"),
                }[rule]
                original = rows[table][key]
                bad = {**original, field: value}
                rows[table][key] = bad
                patch = {"table": table, "key": key, "expected": bad, "replacement": original}
            ledger.append({"query_id": f"{rule}:{sid}:{subject_key}", "rule": rule, "patch": patch})
    return clean, rows, ledger
