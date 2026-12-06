import tempfile
import unittest
from pathlib import Path

import numpy as np

from audit import lddt, position_map, run, scores, superpose


class GeometryTests(unittest.TestCase):
    def setUp(self):
        self.ref = np.array([[0.,0.,0.],[1.,0.,0.],[0.,2.,0.],[0.,0.,3.],[2.,1.,4.]])
        self.positions = np.arange(1,6)

    def test_rotation_and_translation_have_no_error(self):
        transformed=self.ref@np.array([[0,1,0],[-1,0,0],[0,0,1]])+np.array([4,2,-7])
        np.testing.assert_allclose(superpose(self.ref,transformed),self.ref,atol=1e-12)

    def test_mirror_is_invisible_to_distances_but_not_proper_fit(self):
        mirror=self.ref*np.array([-1,1,1])
        metric,*_=scores(self.ref,mirror,self.positions)
        self.assertEqual(metric["lddt_ca"],1.)
        self.assertGreater(metric["rmsd_a"],.4)

    def test_lddt_excludes_self_and_scores_distance_thresholds(self):
        ref=np.array([[0.,0.,0.],[2.,0.,0.]])
        moved=np.array([[0.,0.,0.],[3.5,0.,0.]])
        local,n=lddt(ref,moved,np.array([1,2]))
        np.testing.assert_array_equal(n,[1,1])
        np.testing.assert_allclose(local,[.5,.5])

    def test_mapping_drops_sequence_mismatches(self):
        self.assertEqual(position_map("ACDEA","ACKEA"),{1:1,2:2,4:4,5:5})


class ReferenceTests(unittest.TestCase):
    def test_frozen_input_generates_all_expected_chains(self):
        with tempfile.TemporaryDirectory() as d:
            summary,controls=run(Path(__file__).with_name("data"),Path(d))
        self.assertEqual(len(summary),14)
        self.assertEqual({r["accession"]:r["matched_ca"] for r in summary},{"P42212":224,"Q9U6Y8":217})
        for row in controls:
            if row["scenario"]=="local_shift":
                self.assertGreater(row["lddt_ca"],.95)
                self.assertLess(row["lddt_control_region"],.70)


if __name__=="__main__":
    unittest.main()
