import unittest

import numpy as np

from external_benchmark import bootstrap, combine, labels_from_mask, metrics, tiles


class ExternalTransferTests(unittest.TestCase):
    def test_tiles_cover_native_edges_and_preserve_constant_probabilities(self):
        image=np.zeros((520,696),dtype=np.uint8)
        for width in (192,320):
            locations,patches=tiles(image,width)
            self.assertIn((520-width,696-width),locations)
            one=np.ones(patches.shape,dtype=np.float32)
            self.assertTrue(combine(locations,one,image.shape,width,.5).all())
            self.assertFalse(combine(locations,one*0,image.shape,width,.5).any())

    def test_adjacent_colors_remain_distinct_and_half_coverage_is_counted(self):
        encoded=np.zeros((4,4,4),dtype=np.uint8)
        encoded[1:3,1,2]=1
        encoded[1:3,2,2]=2
        labels=labels_from_mask(encoded)
        predicted=np.zeros((4,4),dtype=bool)
        predicted[1,1]=True
        row=metrics(predicted,labels)
        self.assertEqual(row["labelled_nuclei"],2)
        self.assertEqual(row["covered_nuclei"],1)
        self.assertAlmostEqual(row["dice"],.4)

    def test_constant_paired_contrast_is_unchanged_under_plate_resampling(self):
        interval=bootstrap(np.repeat(.25,5),["a","a","b","c","c"])
        self.assertEqual(interval,[.25,.25])
