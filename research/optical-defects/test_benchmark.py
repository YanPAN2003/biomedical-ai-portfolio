"""Guard split isolation, optical correspondence and unbiased alarm accounting."""
import unittest

import numpy as np

from benchmark import evaluate, normal_gate
from field import SIZE, SPLITS, load_split, render


class OpticalTests(unittest.TestCase):
    def test_scene_groups_and_severity_are_isolated(self):
        ids = [item for group in SPLITS.values() for item in group]
        self.assertEqual(len(ids), len(set(ids)))
        for split in ("train", "validation", "calibration"):
            with self.assertRaises(ValueError):
                load_split(split, "shifted")

    def test_corruption_does_not_move_the_ground_truth(self):
        clean, reference = render(13001, "routine")
        shifted, actual = render(13001, "shifted")
        np.testing.assert_array_equal(actual, reference)
        self.assertGreater(reference.sum(), 0)
        self.assertFalse(np.array_equal(clean, shifted))

    def test_flag_at_wrong_location_does_not_count_as_correct(self):
        maps = np.zeros((2, SIZE, SIZE), np.float32)
        actual = np.zeros_like(maps, dtype=bool)
        actual[0, 10:13, 10:13] = True
        maps[0, 25, 25] = .8
        maps[1, 30, 30] = .8
        result, *_ = evaluate(maps, actual, .6)
        self.assertEqual((result["detected"], result["location_3px"], result["false_alarm"]), (1, 0, 1))
        self.assertEqual(result["small_location_3px"], 0)

    def test_gate_only_uses_normal_images(self):
        maps = np.zeros((41, SIZE, SIZE), np.float32)
        truth = np.zeros_like(maps, dtype=bool)
        maps[:40, 10, 10] = np.linspace(.1, .5, 40)
        maps[40, 10, 10] = 1.
        truth[40, 10, 10] = True
        self.assertLessEqual(normal_gate(maps, truth), .50)


if __name__ == "__main__":
    unittest.main()
