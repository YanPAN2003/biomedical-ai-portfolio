"""Challenge the edit checks with independently specified synthetic controls."""
import argparse
from copy import deepcopy
from datetime import date, timedelta
from pathlib import Path

from benchmark import score, write_json
from quality import BASELINE, CANDIDATE, CHECKS, detect
from synthetic import generate


HARDENED_DATE = """
    SELECT v.subject, v.id, v.id || ': date ' || COALESCE(v.date, '<NULL>')
    FROM visits v JOIN subjects s ON s.id=v.subject JOIN expected e ON e.visit=v.visit
    WHERE v.date IS NULL
       OR STRFTIME('%Y-%m-%d', v.date, '+0 days') IS NOT v.date
       OR ABS(JULIANDAY(v.date) - JULIANDAY(s.enrolled) - e.day) > 3
"""


def run():
    clean, _, _ = generate("holdout")
    sid = next(iter(clean["subjects"]))
    visit = f"{sid}-WEEK_2"
    lab = f"LAB-{visit}"
    duplicate = f"{visit}-COPY"
    enrolled = date.fromisoformat(clean["subjects"][sid]["enrolled"])
    scheduled = enrolled + timedelta(days=14)

    def offset(days):
        return (scheduled + timedelta(days=days)).isoformat()

    def key(rule, record):
        return f"{rule}:{sid}:{record}"

    cases = (
        ("S01", "Visit exactly 3 days early", {"visits": {visit: {"date": offset(-3)}}}, []),
        ("S02", "Visit exactly 3 days late", {"visits": {visit: {"date": offset(3)}}}, []),
        ("S03", "Visit 4 days early", {"visits": {visit: {"date": offset(-4)}}}, [key("R05", visit)]),
        ("S04", "Visit 4 days late", {"visits": {visit: {"date": offset(4)}}}, [key("R05", visit)]),
        ("S05", "Missing visit date", {"visits": {visit: {"date": None}}}, [key("R05", visit)]),
        ("S06", "Unparseable visit date", {"visits": {visit: {"date": "bad-date"}}}, [key("R05", visit)]),
        ("S07", "Impossible calendar date", {"visits": {visit: {"date": "2026-06-31"}}}, [key("R05", visit)]),
        ("S08", "Noncanonical date format", {"visits": {visit: {"date": scheduled.isoformat()+" 00:00:00"}}}, [key("R05", visit)]),
        ("S09", "Unit and result missing on the same lab row",
         {"labs": {lab: {"unit": None, "value": None}}}, [key("R03", lab), key("R04", lab)]),
        ("S10", "Duplicate visit and unknown site on the same subject",
         {"visits": {duplicate: {**clean["visits"][visit], "id": duplicate}},
          "subjects": {sid: {"site": "SITE-UNKNOWN"}}}, [key("R02", "WEEK_2"), key("R06", sid)]),
    )
    rows = []
    ids = {"r1": set(), "r2": set(), "hardened": set()}
    expected = set()
    hardened = {**CHECKS, "R05": HARDENED_DATE}
    for label, name, changes, needle in cases:
        dataset = deepcopy(clean)
        for table, records in changes.items():
            for record, fields in records.items():
                dataset[table][record] = {**dataset[table].get(record, {}), **fields}
        versions = {"r1": detect(dataset, BASELINE), "r2": detect(dataset, CANDIDATE),
                    "hardened": detect(dataset, CANDIDATE, hardened)}
        for version, findings in versions.items():
            ids[version].update(f"{label}|{qid}" for qid in findings)
        expected.update(f"{label}|{qid}" for qid in needle)
        rows.append({"id": label, "case": name, "input_changes": changes, "expected": needle,
                     **{version: list(findings) for version, findings in versions.items()}})
    return {"rows": rows, "versions": {version: score(found, expected) for version, found in ids.items()}}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    args.out.parent.mkdir(parents=True, exist_ok=True)
    write_json(args.out, run())
