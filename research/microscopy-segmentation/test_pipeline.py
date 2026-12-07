import unittest
from pathlib import Path

from fastapi.testclient import TestClient
import numpy as np
import torch

from api import create_app
from model import TinyUNet, load_model, probabilities
from synthetic import CONDITIONS, GROUPS, SIZE, dice, render

WEIGHTS=Path(__file__).with_name("results")/"tiny_unet.pt"


class PipelineTests(unittest.TestCase):
    def test_groups_are_disjoint_and_paired_conditions_keep_truth(self):
        lists=list(GROUPS.values())
        for i,x in enumerate(lists):
            for y in lists[i+1:]:
                self.assertFalse(set(x)&set(y))
        image,truth=render(2000,"clean")
        for name in CONDITIONS[1:]:
            sample,reference=render(2000,name)
            np.testing.assert_array_equal(truth,reference)
            self.assertFalse(np.array_equal(image,sample))
        np.testing.assert_array_equal(image,render(2000,"clean")[0])

    def test_dice_edges(self):
        zeros=np.zeros((4,4),dtype=bool)
        self.assertEqual(dice(zeros,zeros),1.)
        self.assertEqual(dice(zeros,~zeros),0.)
        with self.assertRaises(ValueError):
            dice(zeros,np.zeros((8,8),dtype=bool))

    def test_network_produces_one_mask_at_input_resolution(self):
        torch.set_num_threads(2)
        model=TinyUNet().eval()
        with torch.inference_mode():
            logits=model(torch.zeros(2,1,SIZE,SIZE))
        self.assertEqual(tuple(logits.shape),(2,1,SIZE,SIZE))


@unittest.skipUnless(WEIGHTS.exists(),"Run train.py for checkpoint-backed API verification.")
class DeploymentTests(unittest.TestCase):
    def test_health_and_prediction_parity(self):
        image,_=render(2020,"combined")
        direct,threshold=load_model(WEIGHTS)
        with TestClient(create_app(WEIGHTS)) as client:
            self.assertEqual(client.get("/health").json()["status"],"ready")
            reply=client.post("/segment",json={"pixels":image.flatten().tolist()})
            self.assertEqual(reply.status_code,200)
            actual=np.array(reply.json()["mask"],dtype=np.uint8).reshape(SIZE,SIZE)
            expected=probabilities(direct,image[None])[0]>=threshold
            np.testing.assert_array_equal(actual,expected)
            self.assertEqual(reply.json()["foreground_pixels"],int(expected.sum()))

    def test_rejects_wrong_shape_and_non_uint8(self):
        with TestClient(create_app(WEIGHTS)) as client:
            self.assertEqual(client.post("/segment",json={"pixels":[0]}).status_code,422)
            invalid=[0]*(SIZE*SIZE)
            invalid[-1]=256
            self.assertEqual(client.post("/segment",json={"pixels":invalid}).status_code,422)
            invalid[-1]=4.2
            self.assertEqual(client.post("/segment",json={"pixels":invalid}).status_code,422)
