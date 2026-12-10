"""Export reproducible results, raw readouts, and 3D replay records."""
import argparse
import csv
import json
from pathlib import Path

from review import baseline, limits, recheck, review
from synthetic import TYPES, evaluation, plate


def json_file(path, value):
    path.write_bytes((json.dumps(value, indent=2, sort_keys=True) + "\n").encode())


def write_csv(path, rows):
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=tuple(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def run(out):
    development = [plate("dev", n) for n in range(1, 11)]
    settings = limits(development)
    heldout, references, ledger = evaluation()
    rows, wells, changes, displayed = [], [], [], {}
    for initial in heldout:
        pid = initial["plate"]
        record = ledger[pid]
        fault = record["fault"]
        before = review(initial, settings)
        revision, after, corrections = recheck(initial, references[pid], record["changed_wells"], settings)
        primary = {item["code"] for item in before["findings"]}
        correct_family = primary == ({fault} if fault else set())
        tests_without_patch = recheck(initial, references[pid], [], settings)[1]
        rows.append({"plate": pid, "injected_family": fault or "none", "baseline": baseline(initial),
                     "review": before["decision"], "exact_family": correct_family,
                     "recheck_without_correction": tests_without_patch["decision"],
                     "verified_recheck": after["decision"], "changed_wells": len(corrections),
                     "blank_median": before["blank"], "corrected_control": before["corrected_control"]})
        for event in corrections:
            changes.append({"plate": pid, **event})
        for version, data in (("initial", initial), ("verified_recheck", revision)):
            for pos, row in data["wells"].items():
                wells.append({"plate": pid, "stage": version, "planned_id": data["manifest"][pos], **row})
        if fault in displayed:
            continue
        frames = []
        for stage, data, evidence in (("as_received", initial, before), ("verified_recheck", revision, after)):
            frames.append({"stage": stage, "review": evidence, "wells": [
                {**row, "planned_id": data["manifest"][pos]} for pos, row in data["wells"].items()]})
        displayed[fault] = {"plate": pid, "scenario": TYPES.get(fault, "Clean comparison"),
                            "original_evidence": before["findings"], "frames": frames}
    injected = [r for r in rows if r["injected_family"] != "none"]
    controls = [r for r in rows if r["injected_family"] == "none"]
    totals = {"settings": settings, "development_plates": len(development), "test_plates": len(rows),
              "fault_plates": len(injected), "clean_plates": len(controls),
              "baseline_detected": sum(r["baseline"] == "HOLD" for r in injected),
              "review_detected": sum(r["review"] == "HOLD" for r in injected),
              "baseline_false_holds": sum(r["baseline"] == "HOLD" for r in controls),
              "review_false_holds": sum(r["review"] == "HOLD" for r in controls),
              "exact_family": sum(r["exact_family"] for r in injected),
              "unresolved_stayed_held": sum(r["recheck_without_correction"] == "HOLD" for r in injected),
              "rechecks_passed": sum(r["verified_recheck"] == "PASS" for r in injected),
              "by_family": [
                  {"name": name, "key": key, "total": sum(r["injected_family"] == key for r in injected),
                   "baseline_holds": sum(r["injected_family"] == key and r["baseline"] == "HOLD" for r in injected),
                   "review_holds": sum(r["injected_family"] == key and r["review"] == "HOLD" for r in injected)}
                  for key, name in TYPES.items()
              ]}
    out.mkdir(parents=True, exist_ok=True)
    write_csv(out/"plate-decisions.csv", rows)
    write_csv(out/"readouts.csv", wells)
    json_file(out/"results.json", totals)
    json_file(out/"replay.json", [displayed[k] for k in (*TYPES, None)])
    json_file(out/"evaluation-ledger.json", ledger)
    json_file(out/"recheck-log.json", changes)
    return totals


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    report = run(parser.parse_args().out)
    print(json.dumps(report, indent=2))
