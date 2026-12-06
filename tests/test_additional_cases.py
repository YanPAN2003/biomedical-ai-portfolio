import unittest
from projects.optics import backprop, run as optics_run
from projects.reliability import run as reliability_run
from projects.biotables import quality, run as tables_run
from projects.assay import qc, run as assay_run
from projects.group_split import make_records, run as group_run, split


class OpticsTests(unittest.TestCase):
    def test_zero_distance_identity(self):
        field = [[1+0j, .1j], [.2+0j, -.5j]]
        actual = backprop(field,0)
        self.assertLess(max(abs(a-b) for u,v in zip(field,actual) for a,b in zip(u,v)),1e-12)

    def test_removed_frequencies_raise_phase_error(self):
        full, limited = optics_run()["cases"]
        self.assertLess(full["phase_rmse_rad"], 1e-6)
        self.assertGreater(limited["phase_rmse_rad"], .1)


class ReliabilityTests(unittest.TestCase):
    def test_injected_spikes_and_drift_have_separate_labels(self):
        result = reliability_run()
        self.assertEqual(result["impulses"], [[8,3],[23,6]])
        self.assertEqual(result["sustained_drift_cycle"], 15)
        self.assertAlmostEqual(result["median_hysteresis"], .17)
        self.assertGreater(result["loaded_points_above_rest_threshold"],0)


class TablesTests(unittest.TestCase):
    def test_duplicate_and_unit_are_quarantined(self):
        result = tables_run()
        self.assertEqual(len(result["accepted"]),1)
        self.assertEqual(result["issue_counts"]["duplicate_measurement"],2)
        self.assertEqual(result["issue_counts"]["unexpected_unit"],1)
        self.assertEqual(result["issue_counts"]["unknown_sample"],1)
        self.assertEqual(result["issue_counts"]["missing_or_invalid_reading"],1)

    def test_duplicated_registry_key_is_not_silently_joined(self):
        row = {"sample":"A","batch":"B"}
        result = quality([row,row],[{"sample":"A","value":"1","unit":"mg/L"}])
        self.assertEqual(result["duplicate_registry_keys"], ["A"])
        self.assertFalse(result["accepted"])


class AssayTests(unittest.TestCase):
    def test_processing_can_reverse_mean_order(self):
        result = assay_run()
        a,b = result["groups"].values()
        self.assertGreater(a["raw_group_mean"],b["raw_group_mean"])
        self.assertLess(a["accepted_group_mean"],b["accepted_group_mean"])
        self.assertEqual([x["sample"] for x in result["audit"] if x["flags"]],["A3","B3"])

    def test_all_rejected_group_has_no_valid_mean(self):
        result = qc([.05,.05],{"Q":{"SIM":[1.4,1.5]}})
        self.assertIsNone(result["groups"]["Q"]["accepted_group_mean"])


class GroupSplitTests(unittest.TestCase):
    def test_test_budgets_match_and_group_holdout_is_disjoint(self):
        rows = make_records()
        for grouped in (True,False):
            train,test = split(rows,grouped)
            self.assertEqual((len(train),len(test)), (300,100))
            overlap = {row[0] for row in train} & {row[0] for row in test}
            self.assertEqual(bool(overlap),not grouped)

    def test_leaked_validation_can_exaggerate_performance(self):
        result = group_run()
        self.assertGreater(result["row_split"]["accuracy"]-result["group_split"]["accuracy"],.25)
