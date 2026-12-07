"""Test golden faults, retry traces, and evidence validation."""
import asyncio
import unittest

from fastapi.testclient import TestClient

from api import app
from evaluate import grade
from fixtures import CASES, generate
from runner import Audit, parse_ids, run


class AuditTests(unittest.IsolatedAsyncioTestCase):
    async def test_rules_match_independently_injected_faults(self):
        for case_id in CASES:
            with self.subTest(case=case_id):
                _, expected = generate(case_id)
                result = await run(case_id, "rules")
                scored = grade(result, expected)
                self.assertEqual(scored["true_positive"], len(expected))
                self.assertTrue(scored["complete_tools"])
                self.assertTrue(scored["exact"])

    async def test_timeout_keeps_both_the_fault_and_recovery(self):
        result = await run("holdout-08", "rules")
        statuses = [row["output"]["status"] for row in result["trace"] if row["tool"] == "inspect_assets"]
        self.assertEqual(statuses, ["timeout", "ok"])
        self.assertIn("check_timeout", [row["kind"] for row in result["findings"]])
        self.assertIn("missing_image", [row["kind"] for row in result["findings"]])

    async def test_transport_deadline_records_retriable_timeout(self):
        class SlowMCP:
            async def call_tool(self, _name, arguments):
                await asyncio.sleep(1)

        audit = Audit(SlowMCP(), timeout_s=.01)
        event = await audit.call("inspect_assets", {})
        self.assertTrue(event["retryable"])
        self.assertFalse(event["fault_injection"])
        self.assertEqual(event["evidence"][0]["kind"], "check_timeout")
        self.assertFalse(audit.completed)

    def test_unsupported_evidence_cannot_be_published_as_finding(self):
        audit = Audit(None)
        result = audit.report(["made-up"])
        self.assertEqual(result["findings"], [])
        self.assertTrue(result["requires_review"])
        self.assertEqual(result["unsupported_citations"], ["made-up"])

    def test_observed_but_uncited_failures_are_pending_review(self):
        audit = Audit(None)
        audit.completed = {"inspect_manifest", "inspect_assets", "inspect_registration"}
        audit.evidence = {"inspect_assets:missing_image:S11":
                          {"kind": "missing_image", "subject": "S11"}}
        result = audit.report([])
        self.assertTrue(result["requires_review"])
        self.assertEqual(result["uncited_observations"], ["inspect_assets:missing_image:S11"])
        self.assertEqual(result["findings"], [])

    def test_model_output_must_be_structured(self):
        self.assertEqual(parse_ids('{"evidence_ids":["example"]}'), ["example"])
        with self.assertRaises(ValueError):
            parse_ids('{"evidence_ids":"example"}')

    def test_http_report_keeps_conflict_pending(self):
        client = TestClient(app)
        response = client.post("/audit", json={"case_id": "holdout-05"})
        self.assertEqual(response.status_code, 200)
        result = response.json()
        self.assertTrue(result["requires_review"])
        self.assertEqual(result["findings"][0]["kind"], "evidence_conflict")
        self.assertEqual(client.post("/audit", json={"case_id": "does-not-exist"}).status_code, 404)


if __name__ == "__main__":
    unittest.main()
