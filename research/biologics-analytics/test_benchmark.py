import unittest

import benchmark as b
from sec_stress import challenge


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

    def test_stability_gate_catches_visible_failures_but_not_coelution(self):
        scenarios = challenge()["scenarios"]
        self.assertLess(scenarios["curved_baseline"]["accepted_mae"],.1)
        self.assertGreater(scenarios["curved_baseline"]["apex_mae"],5)
        for scenario in ("overlap","unexpected_peak","low_signal"):
            self.assertEqual(scenarios[scenario]["accepted"],0,scenario)
        self.assertEqual(scenarios["coelution"]["accepted"],12)
        self.assertGreater(scenarios["coelution"]["accepted_mae"],2)


if __name__ == "__main__":
    unittest.main()
