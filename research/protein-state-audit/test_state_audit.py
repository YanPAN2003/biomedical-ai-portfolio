import tempfile
import unittest
from pathlib import Path
import numpy as np
from state_audit import decide, descriptors, main, project, read

DATA=Path(__file__).with_name("data")


class StateAuditTests(unittest.TestCase):
    def test_disagreement_and_large_residual_abstain(self):
        self.assertEqual(decide((1.,0.),(0.,0.)),"Abstain")
        self.assertEqual(decide((1.,0.),(1.,.6)),"Abstain")
        self.assertEqual(decide((1.,0.),(1.,.1)),"On-like")

    def test_distances_are_rigid_motion_invariant(self):
        atoms={0:np.array([1.,2.,3.]),1:np.array([4.,2.,2.])}
        turned={key:np.array([value[1],-value[0],value[2]])+10 for key,value in atoms.items()}
        np.testing.assert_allclose(descriptors([(0,1)],atoms),descriptors([(0,1)],turned))

    def test_projection_distinguishes_progress_from_fit(self):
        progress,residual=project(np.array([0.,0.]),np.array([2.,0.]),np.array([2.,1.]))
        self.assertEqual((progress,residual),(1.,.5))

    def test_mixed_crystal_has_distinct_occupancy_coordinates(self):
        a,b=read(DATA/"6T39.json","A"),read(DATA/"6T39.json","B")
        core=[key for key in a if key[1]=="PIA"]
        self.assertEqual(len(core),20)
        self.assertGreater(max(np.linalg.norm(a[k]-b[k]) for k in core),1.)

    def test_fixed_crystal_reference_result(self):
        with tempfile.TemporaryDirectory() as dest:
            checks,method=main(DATA,Path(dest))
        self.assertEqual(method["anchor_positions"],189)
        self.assertEqual(len(checks),9)
        intermediate=next(row for row in checks if row["pdb"]=="6T3A")
        self.assertEqual(intermediate["ca_nearest"],"On-like")
        self.assertEqual(intermediate["dual_call"],"Abstain")
        self.assertGreater(intermediate["core_axis"]-intermediate["shell_axis"],.60)
        transfer=[r for r in checks if r["role"]=="SFX transfer"]
        self.assertTrue(all(r["dual_call"]==r["reported"]+"-like" for r in transfer))
