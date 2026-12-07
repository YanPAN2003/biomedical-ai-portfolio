"""Fixed synthetic microscopy fields with group-aware paired corruptions."""
import cv2
import numpy as np

SIZE = 64
CONDITIONS = ("clean", "blur", "noise", "combined")
GROUPS = {"train": range(360), "validation": range(1000, 1072), "test": range(2000, 2080)}
PATCH_SEEDS = {"clean": 11, "blur": 23, "noise": 37, "combined": 41, "augment": 57}
Y, X = np.mgrid[:SIZE, :SIZE].astype(np.float32)


def field(group):
    rng = np.random.default_rng(6600 + group)
    truth = np.zeros((SIZE, SIZE), dtype=bool)
    image = np.zeros((SIZE, SIZE), dtype=np.float32)
    for _ in range(rng.integers(3, 8)):
        cx, cy = rng.uniform(5, SIZE - 5, 2)
        rx, ry = rng.uniform(3.0, 8.0, 2)
        angle = rng.uniform(0, np.pi)
        dx, dy = X - cx, Y - cy
        u = (np.cos(angle)*dx + np.sin(angle)*dy)/rx
        v = (-np.sin(angle)*dx + np.cos(angle)*dy)/ry
        radius = u*u + v*v
        object_mask = radius <= 1
        truth |= object_mask
        signal = float(rng.uniform(.23, .60)) * object_mask + .09*np.exp(-radius*2)
        image = np.maximum(image, signal)
    # Unlabeled optical artifacts occupy point-sized spots or diffuse wide lobes.
    for _ in range(rng.integers(3, 9)):
        cx, cy = rng.uniform(0, SIZE, 2)
        s = rng.uniform(.5, 1.35)
        image += rng.uniform(.17, .58)*np.exp(-((X-cx)**2+(Y-cy)**2)/(2*s*s))
    cx, cy = rng.uniform(0, SIZE, 2)
    fog = .13*np.exp(-((X-cx)**2+(Y-cy)**2)/(2*12**2))
    tilt = rng.uniform(-.13, .13)*(X/(SIZE-1)-.5)+rng.uniform(-.13,.13)*(Y/(SIZE-1)-.5)
    return (image + fog + tilt + .16).astype(np.float32), truth


def render(group, condition):
    pristine, truth = field(group)
    rng = np.random.default_rng(42000 + group*101 + PATCH_SEEDS[condition])
    settings = {
        "clean": (.65, .035, 1.), "blur": (2.20, .035, 1.),
        "noise": (.65, .125, 1.), "combined": (2.20, .125, .70),
    }
    blur, noise, contrast = settings.get(condition, (0., 0., 0.))
    if condition == "augment":
        blur, noise, contrast = rng.uniform(.55,1.25),rng.uniform(.03,.07),rng.uniform(.86,1.12)
    blurred = cv2.GaussianBlur(pristine, (0,0), blur)
    image = .16 + contrast*(blurred-.16) + rng.normal(0,noise,pristine.shape)
    return (np.clip(image,0,1)*255).round().astype(np.uint8), truth


def batch(groups, condition):
    images, masks = zip(*(render(g, condition) for g in groups))
    return np.stack(images),np.stack(masks)


def dice(mask, truth):
    mask, truth = np.asarray(mask,dtype=bool),np.asarray(truth,dtype=bool)
    if mask.shape != truth.shape or mask.ndim not in (2,3):
        raise ValueError("Expected two equally shaped masks or batches.")
    total=mask.sum(axis=(-1,-2))+truth.sum(axis=(-1,-2))
    both=(mask&truth).sum(axis=(-1,-2))
    return np.divide(2*both,total,out=np.ones_like(total,dtype=float),where=total!=0)
