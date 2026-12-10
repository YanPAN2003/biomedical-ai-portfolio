import tempfile
import unittest
from pathlib import Path

import numpy as np

from benchmark import crossed, envelope, first_alarm, generate_grr, observed, run


class MeasurementTests(unittest.TestCase):
    def test_closed_form_balanced_main_effects(self):
        values=np.array([0.,2.])[:,None,None]+np.array([-.5,.5])[None,:,None]+np.array([-.1,.1])[None,None,:]
        result=crossed(values)["components_mm2"]
        self.assertAlmostEqual(result["repeatability"],.02)
        self.assertAlmostEqual(result["interaction"],0.)
        self.assertAlmostEqual(result["operator"],.5)
        self.assertAlmostEqual(result["part"],2.)

    def test_constant_bias_is_invisible_to_repeatability_and_grr(self):
        _,values=generate_grr()
        a=crossed(values)
        b=crossed(values+.16)
        self.assertAlmostEqual(a["gage_pct_study_variation"],b["gage_pct_study_variation"])
        with self.assertRaises(ValueError):
            crossed(values[0])

    def test_rule_requires_same_side_and_resets(self):
        gate={"upper_mm":1,"lower_mm":-1}
        self.assertEqual(first_alarm([2,-2,2,2,0,-2,-2,-2],gate,3),7)
        self.assertIsNone(first_alarm([2,-2,2,0,2,2],gate,3))

    def test_documented_recalibration_reduces_bias_without_retuning_bounds(self):
        level=envelope()
        errors,correction=observed(772410,.160,True)
        self.assertAlmostEqual(correction,.160,delta=.03)
        self.assertGreater(float(errors[20:40].mean()),.12)
        self.assertLess(abs(float(errors[40:].mean())),.03)
        self.assertEqual(first_alarm(errors.mean(axis=1),level,3),22)

    def test_replay_bytes_are_deterministic(self):
        with tempfile.TemporaryDirectory() as directory:
            a,b=Path(directory)/"a",Path(directory)/"b"
            self.assertEqual(run(a),run(b))
            self.assertEqual((a/"replay.json").read_bytes(),(b/"replay.json").read_bytes())


if __name__=="__main__":
    unittest.main()
