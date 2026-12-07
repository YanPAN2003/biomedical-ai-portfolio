"""Audit a controlled origin mismatch using the portfolio's raster geometry."""
import argparse
import json
from pathlib import Path

import numpy as np

from mask_alignment import Grid, project, score


def raster_pixels(image):
    y, x = np.nonzero(image)
    return set(zip(x.tolist(), y.tolist()))


def audit(group, truth, model_mask):
    rows, cols = truth.shape
    if model_mask.shape != truth.shape:
        raise ValueError("Prediction and reference shapes differ.")
    ref = raster_pixels(truth)
    predicted = raster_pixels(model_mask)
    spacing = .005
    original = Grid(cols, rows, spacing, (0., 0.))
    # Re-index into a padded crop. Raster coordinates change but the physical
    # location of each prediction should stay the same.
    padding = (6, 4)
    crop = Grid(cols + padding[0], rows + padding[1], spacing,
                tuple(-value * spacing for value in padding))
    recoded = {(x + padding[0], y + padding[1]) for x, y in predicted}
    aligned = project(recoded, crop, original)
    if aligned != predicted:
        raise ValueError("Grid projection changed a physically unchanged mask.")
    return {"group": group, "padding_xy_px": list(padding), "spacing_mm": spacing,
            "native_iou": score(ref, predicted)["iou"],
            "before_using_origin_iou": score(ref, recoded)["iou"],
            "after_using_origin_iou": score(ref, aligned)["iou"]}


def main(examples, destination):
    with np.load(examples, allow_pickle=False) as arrays:
        results = [audit(int(group), truth, prediction)
                   for group, truth, prediction in zip(arrays["group"], arrays["truth"], arrays["tiny_unet"])]
    destination.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("examples", type=Path)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    main(args.examples, args.out)
