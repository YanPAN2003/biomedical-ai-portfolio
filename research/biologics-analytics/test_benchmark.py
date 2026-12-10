import unittest

import benchmark as b


class EvidenceTests(unittest.TestCase):
    def test_mass_calibration_and_two_charge_decoy(self):
        report = b.mass_case()
        self.assertEqual(report["accepted"], report["truth"])
        self.assertEqual(report["accepted"], [27500,27532])
        self.assertFalse(any(item["accepted"] for item in report["raw"]))
        decoy = next(item for item in report["calibrated"] if item["mass"] == 27642)
        self.assertEqual(decoy["run"],2)
        self.assertFalse(decoy["accepted"])
        self.assertEqual(b.longest_run([10,12,14]),1)

    def test_binding_fit_uses_no_heldout_concentration(self):
        report = b.binding_case()
        self.assertAlmostEqual(report["surfaces"]["reference"]["apparent_kd"],report["truth_kd"],delta=.15)
        self.assertGreater(report["surfaces"]["distorted"]["rmse"],4*report["surfaces"]["reference"]["rmse"])
        data = b.response(.0018,.016,b.CONCENTRATIONS)
        keep = b.np.arange(len(b.CONCENTRATIONS)) != b.HELD
        initial = b.fit_surface(data,keep)
        data[b.HELD] += 50
        self.assertEqual(initial,b.fit_surface(data,keep))

    def test_alignment_distinguishes_shift_from_peak_growth(self):
        report = b.stability_case()["deltas"]
        self.assertLess(report["increase"]["fixed"]["mean"],0)
        self.assertGreater(report["increase"]["aligned"]["interval"][0],2.5)
        low, high = report["shift"]["aligned"]["interval"]
        self.assertLessEqual(low,0)
        self.assertGreaterEqual(high,0)


if __name__ == "__main__":
    unittest.main()
