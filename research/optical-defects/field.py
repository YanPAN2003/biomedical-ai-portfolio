"""Generate optical inspection scenes with known defect masks and sensor shift."""
import cv2
import numpy as np

SIZE = 96
X, Y = np.meshgrid(np.arange(SIZE, dtype=np.float32), np.arange(SIZE, dtype=np.float32))
SPLITS = {
    "train": range(10000, 10480),
    "validation": range(11000, 11120),
    "calibration": range(12000, 12160),
    "test": range(13000, 13200),
    "shift_calibration": range(14000, 14160),
}
VIEWS = {"train": ("development",), "validation": ("development",),
         "calibration": ("development",), "test": ("routine", "shifted"),
         "shift_calibration": ("shifted",)}
SMALL_PIXELS = 21


def render(group, view):
    rng = np.random.default_rng(880103 + group)
    rng_effect = np.random.default_rng(9823 + 13 * group + {"routine": 1, "development": 2, "shifted": 3}[view])
    substrate = .48 + .085*np.sin(X*.24 + rng.uniform(0, 6.28)) + .04*np.cos(Y*.19 + rng.uniform(0, 6.28))
    substrate += .025 * np.sin(.36*X + .17*Y)
    truth = np.zeros((SIZE, SIZE), bool)
    if group % 2:
        cx, cy = rng.uniform(11, SIZE-11, 2)
        angle = rng.uniform(0, np.pi)
        u = np.cos(angle)*(X-cx) + np.sin(angle)*(Y-cy)
        v = -np.sin(angle)*(X-cx) + np.cos(angle)*(Y-cy)
        rx, ry = ((rng.uniform(1.5, 2.35), rng.uniform(1.5, 2.35)) if group % 4 == 1
                  else (rng.uniform(5, 10), rng.uniform(1.6, 3)))
        radius = (u/rx)**2 + (v/ry)**2
        truth = radius <= 1.
        sign = -1 if group % 8 in (1, 3) else 1
        substrate += sign*rng.uniform(.18, .34)*(1 - .25*np.minimum(1, radius))*truth
    if view == "shifted":
        sigma_x, sigma_y = rng_effect.uniform(1.55, 2.30), rng_effect.uniform(.9, 1.45)
        field = .85 + .22*(X/SIZE) + .22*np.exp(-((X-64)**2+(Y-32)**2)/(2*29**2))
        drift = .08 + .055*np.sin(Y*.82 + rng_effect.uniform(0, 6.28))
        noise = .030
    elif view == "development":
        sigma_x = sigma_y = rng_effect.uniform(.50, 1.15)
        field = 1. + rng_effect.uniform(-.12, .12)*(X/SIZE - .5)
        drift = rng_effect.uniform(-.05, .05)
        noise = .019
    else:
        sigma_x = sigma_y = .65
        field, drift, noise = 1., 0., .014
    blurred = cv2.GaussianBlur(substrate, (0, 0), sigmaX=sigma_x, sigmaY=sigma_y)
    image = np.clip(blurred*field + drift + rng_effect.normal(0, noise, substrate.shape), 0., 1.)
    return image.astype(np.float32), truth


def load_split(split, view):
    if view not in VIEWS[split]:
        raise ValueError("This optical condition is reserved for held-out evaluation.")
    images, masks = zip(*(render(group, view) for group in SPLITS[split]))
    return np.stack(images), np.stack(masks)
