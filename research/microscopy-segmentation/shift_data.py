"""Paired synthetic views for the microscopy deployment benchmark."""
import cv2
import numpy as np

from synthetic import SIZE, X, Y, field

SPLITS = {
    "train": range(4000, 4144),
    "validation": range(5000, 5048),
    "calibration": range(6000, 6048),
    "test": range(7000, 7072),
}
VIEWS = {
    "train": ("routine", "development_shift"),
    "validation": ("routine", "development_shift"),
    "calibration": ("routine", "development_shift"),
    "test": ("routine", "combined_holdout"),
}
VIEW_SEEDS = {"routine": 17, "development_shift": 29, "combined_holdout": 47}
SMALL_AREA = 25


def scene(group):
    intensity, mask = field(group)
    rng = np.random.default_rng(79001 + group)
    # Detached small targets ensure that connected-component recall has a
    # meaningful denominator separate from the aggregate pixel overlap.
    placed = 0
    for _ in range(64):
        cx, cy = rng.uniform(5, SIZE - 5, size=2)
        rx, ry = rng.uniform(1.6, 2.6, size=2)
        radius = ((X - cx) / rx) ** 2 + ((Y - cy) / ry) ** 2
        candidate = radius <= 1
        if np.any(mask & (radius <= 4)):
            continue
        mask |= candidate
        intensity += rng.uniform(.26, .48) * candidate + .06 * np.exp(-2 * radius)
        placed += 1
        if placed == 3:
            break
    return intensity, mask


def render_view(group, view):
    source, mask = scene(group)
    rng = np.random.default_rng(112033 + 101 * group + VIEW_SEEDS[view])
    if view == "routine":
        image = cv2.GaussianBlur(source, (0, 0), rng.uniform(.55, .90))
        image += rng.normal(0, .036, source.shape)
    elif view == "development_shift":
        image = cv2.GaussianBlur(source, (0, 0), rng.uniform(.95, 1.40))
        image = .16 + rng.uniform(.78, 1.04) * (image - .16)
        image += rng.normal(0, rng.uniform(.044, .080), source.shape)
    else:
        # Held-out sensor effects: directional defocus, periodic banding,
        # additive shading, and signal-dependent noise in the same image.
        image = cv2.GaussianBlur(source, (0, 0), sigmaX=rng.uniform(1.65, 2.50),
                                 sigmaY=rng.uniform(.55, 1.05))
        image = .16 + rng.uniform(.51, .76) * (image - .16)
        image += rng.uniform(.036, .076) * np.sin(Y * .66 + rng.uniform(0, 6.28))
        image += rng.uniform(-.20, .20) * (X / (SIZE - 1) - .5)
        image += rng.normal(0, .030 + .14 * np.sqrt(np.clip(image, 0, 1)), image.shape)
    return np.rint(np.clip(image, 0, 1) * 255).astype(np.uint8), mask


def split_batch(split, view):
    if view not in VIEWS[split]:
        raise ValueError(f"{view} is unavailable in {split}")
    images, masks = zip(*(render_view(g, view) for g in SPLITS[split]))
    return np.stack(images), np.stack(masks)


def small_components(reference, prediction):
    count, labels, stats, _ = cv2.connectedComponentsWithStats(reference.astype(np.uint8))
    small = [label for label in range(1, count) if stats[label, cv2.CC_STAT_AREA] <= SMALL_AREA]
    recovered = sum(
        np.count_nonzero(prediction & (labels == label)) * 2 >= stats[label, cv2.CC_STAT_AREA]
        for label in small
    )
    return int(recovered), len(small)
