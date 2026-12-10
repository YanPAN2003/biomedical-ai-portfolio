"""Exercise observable faults, calibration isolation, and the release control."""
import unittest
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory

from benchmark import run
from review import baseline, limits, recheck, review
from synthetic import TYPES, WELLS, evaluation, plate


class ReviewTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.settings = limits([plate("dev", n) for n in range(1, 11)])
        cls.observed, cls.references, cls.ledger = evaluation()

    def test_no_shared_plates_and_exact_fault_families(self):
        training = {plate("dev", n)["plate"] for n in range(1, 11)}
        self.assertFalse(training & self.ledger.keys())
        for data in self.observed:
            fault = self.ledger[data["plate"]]["fault"]
            result = review(data, self.settings)
            self.assertEqual({item["code"] for item in result["findings"]}, {fault} if fault else set())
            self.assertEqual(result["decision"], "HOLD" if fault else "PASS")

    def test_identity_conflict_survives_unchanged_numeric_readout(self):
        data = next(d for d in self.observed if self.ledger[d["plate"]]["fault"] == "identity")
        good = self.references[data["plate"]]
        self.assertEqual([data["wells"][p]["signal"] for p in WELLS], [good["wells"][p]["signal"] for p in WELLS])
        self.assertEqual(baseline(data), "PASS")
        self.assertEqual(review(data, self.settings)["decision"], "HOLD")

    def test_recheck_requires_evidence_change_for_each_fault(self):
        for kind in TYPES:
            with self.subTest(kind=kind):
                data = next(d for d in self.observed if self.ledger[d["plate"]]["fault"] == kind)
                good = self.references[data["plate"]]
                self.assertEqual(recheck(data, good, [], self.settings)[1]["decision"], "HOLD")
                _, result, trace = recheck(data, good, self.ledger[data["plate"]]["changed_wells"], self.settings)
                self.assertEqual(result["decision"], "PASS")
                self.assertTrue(trace)

    def test_incomplete_plate_cannot_be_reviewed(self):
        data = deepcopy(self.observed[0])
        data["wells"].pop("A01")
        with self.assertRaises(ValueError):
            review(data, self.settings)

    def test_replay_data_reproduces(self):
        with TemporaryDirectory() as directory:
            first, second = Path(directory)/"one", Path(directory)/"two"
            self.assertEqual(run(first), run(second))
            self.assertEqual((first/"replay.json").read_bytes(), (second/"replay.json").read_bytes())


if __name__ == "__main__":
    unittest.main()
