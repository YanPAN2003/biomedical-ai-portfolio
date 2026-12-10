"""Run the release comparison, UAT controls and query lifecycle."""
import argparse
import csv
import json
from copy import deepcopy
from pathlib import Path

from quality import BASELINE, CANDIDATE, apply_patch, detect, fingerprint, release, resolve, verify_audit
from synthetic import RULES, generate


def score(found, expected):
    observed = set(found)
    observed_only = sorted(observed - expected)
    hidden = sorted(expected - observed)
    return {"detected": len(observed & expected), "expected": len(expected), "false_alerts": len(observed_only),
            "missed_ids": hidden, "unexpected_ids": observed_only}


def write_json(path, value):
    path.write_bytes((json.dumps(value, indent=2, sort_keys=True) + "\n").encode())


def write_csv(path, rows):
    if not rows:
        raise ValueError("Cannot serialize an empty evidence table")
    with path.open("w", newline="", encoding="utf-8") as target:
        w = csv.DictWriter(target, fieldnames=list(rows[0]), lineterminator="\n")
        w.writeheader()
        w.writerows(rows)


def run(out):
    clean, seeded, ledger = generate("holdout")
    expected = {row["query_id"] for row in ledger}
    patches = {row["query_id"]: row["patch"] for row in ledger}
    old = detect(seeded, BASELINE)
    candidate = detect(seeded, CANDIDATE)
    controls = detect(clean, CANDIDATE)
    _, remaining, states, log = resolve(deepcopy(seeded), patches)
    partial = dict(patches)
    omitted = next(qid for qid in partial if qid.startswith("R03:"))
    partial.pop(omitted)
    _, still_open, partial_states, _ = resolve(deepcopy(seeded), partial)
    partial_gate = release(still_open, partial_states)
    final_gate = release(remaining, states)
    repeats = deepcopy(seeded)
    stale = patches[omitted]
    apply_patch(repeats, stale)
    try:
        apply_patch(repeats, stale)
    except ValueError:
        rejected = True
    else:
        rejected = False
    corrupted = deepcopy(log)
    corrupted[0]["owner"] = "Altered owner"
    corrected = deepcopy(seeded)
    for patch in patches.values():
        apply_patch(corrected, patch)
    per_rule = []
    for rule, (title, severity, owner) in RULES.items():
        ids = {qid for qid in expected if qid.startswith(rule+":")}
        per_rule.append({"rule": rule, "description": title, "severity": severity, "owner": owner,
                         "injected": len(ids), "release_1": len(ids & old.keys()), "release_2": len(ids & candidate.keys()),
                         "open_after_recheck": sum(qid in remaining for qid in ids)})
    checks = [(
        f"UAT-{i:02}", description, criterion, measured, bool(passed)
    ) for i, (description, criterion, measured, passed) in enumerate([
        *[(r["description"], f"All {r['injected']} injected defects detected",
           f"{r['release_2']}/{r['injected']} exact query matches", r["release_2"] == r["injected"]) for r in per_rule],
        ("Clean cohort false alerts", "0 alerts", str(len(controls)), not controls),
        ("Release gate before correction", "HOLD", release(candidate), release(candidate) == "HOLD"),
        ("A deliberately unresolved critical query", "HOLD; query remains OPEN", f"{partial_gate}; {partial_states[omitted]}",
         partial_gate == "HOLD" and partial_states[omitted] == "OPEN"),
        ("Release gate after approved corrections", "PASS; zero remaining", f"{final_gate}; {len(remaining)} remaining",
         not remaining and final_gate == "PASS" and corrected == clean),
        ("Close only after fresh checks", f"{len(expected)} closures", str(list(states.values()).count("CLOSED")),
         set(states) == expected and all(s == "CLOSED" for s in states.values()) and release({}, {omitted: "OPEN"}) == "HOLD"),
        ("Reject stale corrections", "Second write rejected", "rejected" if rejected else "accepted", rejected),
        ("Detect changed audit evidence", "Original valid; edited log rejected", f"{verify_audit(log)}; {verify_audit(corrupted)}",
         verify_audit(log) and not verify_audit(corrupted)),
        ("Do not trust the baseline blind spot", "Release 1 misses 4 rule families", str(sum(not r["release_1"] for r in per_rule)),
         sum(not r["release_1"] for r in per_rule) == 4 and not (old.keys() - expected)),
    ], 1)]
    uat = [{"id": i, "test": d, "acceptance": c, "observed": o, "status": "PASS" if ok else "FAIL"}
           for i, d, c, o, ok in checks]
    query_rows = [{**item, "state_before": "OPEN", "state_after": states[item["query_id"]]}
                  for item in candidate.values()]
    report = {"cohort": "holdout", "rows_before": {k: len(v) for k, v in seeded.items()},
              "injected": len(expected), "release_1": score(old, expected), "release_2": score(candidate, expected),
              "clean_false_alerts": len(controls), "gate_before": release(candidate), "gate_partial": partial_gate,
              "gate_after": final_gate, "closed": sum(x["state_after"] == "CLOSED" for x in query_rows),
              "partial_open_query_id": omitted, "open_partial": len(still_open), "audit_events": len(log), "audit_head": log[-1]["hash"], "open_after": len(remaining),
              "uat_passed": sum(item["status"] == "PASS" for item in uat), "uat_total": len(uat),
              "fixture_sha256": fingerprint(seeded), "rules": per_rule}
    out.mkdir(parents=True, exist_ok=True)
    for name, value in (("results.json", report), ("fixture.json", seeded), ("expected-corrections.json", ledger),
                        ("queries.json", query_rows)):
        write_json(out/name, value)
    write_csv(out/"uat.csv", uat)
    write_csv(out/"queries.csv", query_rows)
    (out/"audit.jsonl").write_bytes("".join(json.dumps(row, sort_keys=True)+"\n" for row in log).encode())
    if report["uat_passed"] != report["uat_total"]:
        raise RuntimeError("UAT failed; see the exported matrix.")
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    cfg = parser.parse_args()
    report = run(cfg.out)
    print(f"Release 1: {report['release_1']['detected']}/{report['injected']}. "
          f"Release 2: {report['release_2']['detected']}/{report['injected']}. "
          f"UAT: {report['uat_passed']}/{report['uat_total']}.")
