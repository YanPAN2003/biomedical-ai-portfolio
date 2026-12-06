import tempfile
import unittest
from pathlib import Path
from mask_alignment import Grid, generate, project, score


class GeometryTests(unittest.TestCase):
    def setUp(self):
        self.grid = Grid(8, 5, .8, (0., 0.))
        self.mask = {(1, 2), (2, 2), (3, 2)}

    def test_aligned(self):
        candidate = project(self.mask, self.grid, self.grid)
        self.assertEqual(score(self.mask, candidate)["iou"], 1.)

    def test_shifted_equal_area(self):
        candidate = project(self.mask, Grid(8, 5, .8, (.8, 0.)), self.grid)
        self.assertEqual(candidate, {(2, 2), (3, 2), (4, 2)})
        report = score(self.mask, candidate)
        self.assertEqual(report["reference_pixels"], report["candidate_pixels"])
        self.assertEqual(report["iou"], .5)

    def test_invalid_geometry(self):
        for grid in (Grid(8, 5, .8, (.2, 0.)), Grid(8, 5, .7, (0., 0.))):
            with self.subTest(grid=grid), self.assertRaises(ValueError):
                project(self.mask, grid, self.grid)

    def test_off_frame_coordinate_is_kept(self):
        source = Grid(8, 5, .8, (-1.6, 0.))
        self.assertIn((-1, 2), project(self.mask, source, self.grid))

    def test_generated_examples(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            data = generate(path)["cases"]
            self.assertEqual(data["aligned"]["iou"], 1.)
            self.assertEqual(data["shifted"]["offset_pixels"], [12, 0])
            self.assertGreater(data["shifted"]["iou"], 0.)
            self.assertLess(data["shifted"]["iou"], 1.)
            self.assertEqual(set(x.name for x in path.iterdir()), {"aligned.svg", "shifted.svg", "result.json"})


if __name__ == "__main__":
    unittest.main()
