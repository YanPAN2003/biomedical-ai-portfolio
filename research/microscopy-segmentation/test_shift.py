"""Regressions for holdout isolation, mask metrics, and review thresholds."""
import unittest

import numpy as np

from shift_data import SPLITS, VIEWS, render_view, small_components, split_batch
from shift_benchmark import review, review_cutoffs


class ShiftTests(unittest.TestCase):
    def test_holdout_cannot_enter_development(self):
        groups = [group for split in SPLITS.values() for group in split]
        self.assertEqual(len(groups), len(set(groups)))
        self.assertEqual([key for key, views in VIEWS.items() if "combined_holdout" in views], ["test"])
        for split in ("train", "validation", "calibration"):
            with self.assertRaises(ValueError):
                split_batch(split, "combined_holdout")

    def test_paired_geometry_and_fresh_render(self):
        group = SPLITS["test"].start
        routine, truth = render_view(group, "routine")
        shifted, paired_truth = render_view(group, "combined_holdout")
        np.testing.assert_array_equal(truth, paired_truth)
        self.assertFalse(np.array_equal(routine, shifted))

    def test_small_component_metric_finds_a_missed_component(self):
        truth = np.zeros((24, 24), bool)
        truth[1:4, 1:4] = True
        truth[8:12, 8:12] = True
        truth[13:, 13:] = True
        pred = truth.copy()
        pred[8:12, 8:12] = False
        self.assertEqual(small_components(truth, pred), (1, 2))

    def test_calibration_cutoff_flags_actual_severe_case(self):
        cutoffs = review_cutoffs(np.linspace(0, 1, 50))
        trials = review(np.array([.02, .99, .50]), cutoffs, np.array([.90, .61, .91]))
        self.assertEqual(trials[0]["severe_auto_pass"], 1)
        self.assertEqual(trials[2]["severe_flagged"], 1)
        self.assertEqual(trials[2]["retained_risk"], 0)


if __name__ == "__main__":
    unittest.main()
