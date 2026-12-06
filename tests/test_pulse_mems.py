import unittest
from projects.pulse import TRUTH, detect, match, sample
from projects.mems import model


class PulseTests(unittest.TestCase):
    def test_matching_does_not_count_duplicates(self):
        result = match([1.0], [.97, 1.02])
        self.assertEqual((result["matches"], result["false_detections"]), (1, 1))

    def test_dropout_cannot_be_treated_as_local_peak(self):
        self.assertEqual(detect([(0., .1), (.1, .9), (.2, None)]), [])
        result = match(TRUTH, detect(sample(100, (2.05, 2.36))))
        self.assertEqual(result["misses"], 1)


class MemsTests(unittest.TestCase):
    def test_stiffness_and_gap_scaling(self):
        mass, area, gap = 1.5e-8, 2.5e-7, 3e-6
        baseline = model(mass, area, gap, 1)
        stiff = model(mass, area, gap, 4)
        wide = model(mass, area, 2 * gap, 1)
        self.assertAlmostEqual(stiff["frequency_hz"] / baseline["frequency_hz"], 2.)
        self.assertAlmostEqual(stiff["displacement_um_per_g"] / baseline["displacement_um_per_g"], .25)
        self.assertAlmostEqual(wide["differential_ff_per_g"] / baseline["differential_ff_per_g"], .25)

    def test_rejects_zero_gap(self):
        with self.assertRaises(ValueError):
            model(1e-8, 2e-7, 0., 4.)
