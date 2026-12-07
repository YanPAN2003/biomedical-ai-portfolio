"""Regression checks for experiment-level separation and reference substitution."""
import json
import unittest

from validate import HERE, static_validation, state_validation


class StudyValidationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        source = json.loads((HERE / "study-sources.json").read_text(encoding="utf-8"))
        cls.meta = {item["pdb"]: item for item in source}
        cls.static, cls.extra, cls.overlays = static_validation(cls.meta)
        cls.states = state_validation(cls.meta)

    def test_chain_repeats_are_not_independent_folds(self):
        self.assertEqual(len(self.static), 4)
        self.assertEqual(sum(len(row["held_chains"]) for row in self.static), 14)
        for row in self.static:
            self.assertTrue(all(self.meta[pdb]["doi"] != self.meta[row["held_pdb"]]["doi"]
                                for pdb in row["source_pdbs"]))
        self.assertEqual([row["held_pdb"] for row in self.extra], ["9PQC"])

    def test_switching_structure_can_change_local_alerts(self):
        gfp = [row for row in self.static if row["accession"] == "P42212"]
        self.assertEqual([row["thresholds"][1]["changed"] for row in gfp], [3, 3])

    def test_state_anchors_exclude_the_whole_test_study(self):
        self.assertEqual(len(self.states), 3)
        for row in self.states:
            for key in ("off_anchor", "on_anchor"):
                self.assertNotEqual(self.meta[row[key][0]]["doi"], row["held_study"])
            self.assertTrue(all(self.meta[r["pdb"]]["doi"] == row["held_study"] for r in row["rows"]))

    def test_intermediate_is_not_forced_to_nearest_state(self):
        result = next(r for fold in self.states for r in fold["rows"] if r["pdb"] == "6T3A")
        self.assertEqual(result["ca_nearest"], "On-like")
        self.assertEqual(result["call"], "Abstain")
        self.assertEqual([row["call"] for row in result["thresholds"]], ["Abstain"] * 9)


if __name__ == "__main__":
    unittest.main()
