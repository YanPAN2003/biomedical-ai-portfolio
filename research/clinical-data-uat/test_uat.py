import json
import tempfile
import unittest
from copy import deepcopy
from pathlib import Path

from benchmark import run
from quality import CANDIDATE, apply_patch, detect, event, release, resolve, verify_audit
from stress import run as stress_run
from synthetic import generate
from walkthrough import walkthrough_payload


class ClinicalTests(unittest.TestCase):
    def test_evaluation_matches_ledger_with_no_clean_false_alerts(self):
        clean, data, ledger = generate("holdout")
        self.assertEqual(set(detect(data, CANDIDATE)), {row["query_id"] for row in ledger})
        self.assertFalse(detect(clean, CANDIDATE))
        self.assertFalse(set(data["subjects"]) & set(generate("development")[1]["subjects"]))

    def test_stale_revision_is_rejected(self):
        _, data, ledger = generate("development")
        patch = ledger[0]["patch"]
        apply_patch(data, patch)
        with self.assertRaisesRegex(ValueError, "stale"):
            apply_patch(data, patch)

    def test_partial_fix_keeps_critical_query_open(self):
        _, data, ledger = generate("development")
        remaining_id = next(row["query_id"] for row in ledger if row["rule"] == "R03")
        patches = {row["query_id"]: row["patch"] for row in ledger if row["query_id"] != remaining_id}
        _, outstanding, states, log = resolve(deepcopy(data), patches)
        self.assertEqual(set(outstanding), {remaining_id})
        self.assertEqual(states[remaining_id], "OPEN")
        self.assertEqual(release(outstanding, states), "HOLD")
        self.assertEqual(release({}, {remaining_id: "OPEN"}), "HOLD")
        self.assertTrue(verify_audit(log))

    def test_audit_reordering_and_mutation_are_detected(self):
        log = []
        event(log, "OPEN", "Q-1", {"owner": "QA"})
        event(log, "CLOSED_AFTER_RECHECK", "Q-1", {"check": "PASS"})
        self.assertTrue(verify_audit(log))
        self.assertFalse(verify_audit(log[::-1]))
        log[1]["check"] = "HOLD"
        self.assertFalse(verify_audit(log))

    def test_report_outputs_and_hashes_reproduce(self):
        with tempfile.TemporaryDirectory() as work:
            a, b = Path(work)/"a", Path(work)/"b"
            self.assertEqual(run(a), run(b))
            self.assertEqual((a/"audit.jsonl").read_bytes(), (b/"audit.jsonl").read_bytes())

    def test_cover_uses_the_withheld_record_and_preserves_value(self):
        with tempfile.TemporaryDirectory() as work:
            out = Path(work)
            result = run(out)
            rows = json.loads((out/"queries.json").read_text(encoding="utf-8"))
            events = [json.loads(line) for line in (out/"audit.jsonl").read_text(encoding="utf-8").splitlines()]
            cover = walkthrough_payload(result, rows, events)
            self.assertEqual(cover["withheld"], result["partial_open_query_id"])
            self.assertEqual(len(cover["queries"]), 36)
            steps = cover["stages"]
            self.assertEqual([(s["open"], s["gate"]) for s in steps], [(36,"HOLD"),(1,"HOLD"),(0,"PASS")])
            trace = next(row for row in cover["queries"] if row["query_id"] == cover["withheld"])
            self.assertEqual(trace["before"]["value"], trace["after"]["value"])
            self.assertNotEqual(trace["before"]["unit"], trace["after"]["unit"])
            self.assertEqual([row["action"] for row in trace["events"]],
                             ["OPEN", "CORRECTION_APPLIED", "CLOSED_AFTER_RECHECK"])

    def test_hardened_date_rule_closes_known_blind_spots_without_false_alerts(self):
        report = stress_run()
        versions = report["versions"]
        self.assertEqual(versions["r2"]["detected"], 7)
        self.assertEqual([item.split("|")[0] for item in versions["r2"]["missed_ids"]], ["S05", "S06", "S08"])
        self.assertEqual(versions["hardened"]["detected"], 10)
        self.assertEqual(versions["hardened"]["false_alerts"], 0)
        self.assertEqual(report["rows"][0]["hardened"], [])
        self.assertEqual(report["rows"][1]["hardened"], [])
        self.assertEqual(len(report["rows"][8]["hardened"]), 2)


if __name__ == "__main__":
    unittest.main()
