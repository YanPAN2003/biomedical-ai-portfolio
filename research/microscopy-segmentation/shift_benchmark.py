"""Train and evaluate all three methods on the locked synthetic split."""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

from model import TinyUNet, loss_function, tensor_image
from shift_data import SPLITS, VIEWS, small_components, split_batch
from synthetic import SIZE, dice
from train import best_threshold, fit_baseline, otsu, paired_interval, write_csv

MODEL_ID = "facebook/dinov2-small"
REVISION = "ed25f3a31f01632728cabb09d1542f84ab7b0056"
BUDGETS = (0, .1, .2, .3, .4, .5)
SEVERE = .70
METHODS = ("opencv", "tiny_unet", "frozen_dino")


class PatchHead(nn.Module):
    def __init__(self, channels):
        super().__init__()
        self.decoder = nn.Sequential(nn.Conv2d(channels, 32, 1), nn.GELU(), nn.Conv2d(32, 1, 3, padding=1))

    def forward(self, features):
        return F.interpolate(self.decoder(features), size=(SIZE, SIZE), mode="bilinear", align_corners=False)


class FrozenFeatures:
    def __init__(self, checkpoint):
        from transformers import Dinov2Model

        source = checkpoint or MODEL_ID
        self.encoder = Dinov2Model.from_pretrained(
            source, revision=None if checkpoint else REVISION,
            use_safetensors=True, attn_implementation="eager",
        ).eval().requires_grad_(False)
        self.channels = self.encoder.config.hidden_size

    @torch.no_grad()
    def __call__(self, x):
        x = F.interpolate(x, size=(224, 224), mode="bilinear", align_corners=False, antialias=True)
        x = x.expand(-1, 3, -1, -1)
        mean = x.new_tensor([.485, .456, .406])[None, :, None, None]
        std = x.new_tensor([.229, .224, .225])[None, :, None, None]
        outputs = []
        for batch in ((x - mean) / std).split(12):
            tokens = self.encoder(batch).last_hidden_state[:, 1:]
            outputs.append(tokens.transpose(1, 2).reshape(len(batch), self.channels, 16, 16))
        return torch.cat(outputs)


def view_stack(split):
    pairs = [split_batch(split, view) for view in VIEWS[split]]
    return tuple(np.concatenate(values) for values in zip(*pairs))


@torch.no_grad()
def predict(model, features):
    return torch.cat([model(batch).sigmoid()[:, 0] for batch in features.split(24)]).numpy()


def fit(model, x, target, vx, vy, epochs, seed, label):
    torch.manual_seed(seed)
    generator = torch.Generator().manual_seed(seed)
    optimizer = torch.optim.AdamW(model.parameters(), lr=.002, weight_decay=.0002)
    winner = None
    history = []
    for epoch in range(1, epochs + 1):
        model.train()
        for indices in torch.randperm(len(x), generator=generator).split(20):
            optimizer.zero_grad(set_to_none=True)
            loss = loss_function(model(x[indices]), target[indices])
            loss.backward()
            optimizer.step()
        model.eval()
        threshold, score = best_threshold(predict(model, vx), vy)
        history.append({"epoch": epoch, "dice": score, "threshold": threshold})
        if winner is None or score > winner["dice"]:
            winner = {**history[-1], "weights": {k: v.clone() for k, v in model.state_dict().items()}}
        print(f"{label} epoch {epoch:02d} validation Dice {score:.4f}", flush=True)
    model.load_state_dict(winner["weights"])
    return winner, history


def uncertainty(probability, flipped_back, threshold):
    selected = (probability >= threshold).astype(np.uint8)
    region = np.stack([cv2.dilate(mask, np.ones((5, 5), np.uint8)) for mask in selected]).astype(bool)
    # Empty predictions are always eligible for review.
    denominator = region.sum(axis=(1, 2)).clip(min=1)
    low_margin = ((1 - 2 * np.abs(probability - .5)) * region).sum(axis=(1, 2)) / denominator
    low_margin[~region.any(axis=(1, 2))] = 2
    agreement = dice(selected, flipped_back >= threshold)
    instability = 1 - agreement
    instability[~region.any(axis=(1, 2))] = 2
    return {"foreground_uncertainty": low_margin, "flip_instability": instability}


def review_cutoffs(scores):
    return [None if not budget else float(np.quantile(scores, 1 - budget, method="higher"))
            for budget in BUDGETS]


def review(scores, cutoffs, dice_scores):
    severe = dice_scores < SEVERE
    results = []
    for budget, cutoff in zip(BUDGETS, cutoffs):
        held = np.zeros(len(scores), dtype=bool) if cutoff is None else (scores >= cutoff)
        passed = ~held
        results.append({
            "target_review": budget, "cutoff": cutoff, "reviewed": int(held.sum()), "n": len(held),
            "retained_risk": float(severe[passed].mean()) if passed.any() else None,
            "severe_flagged": int((held & severe).sum()), "severe_total": int(severe.sum()),
            "severe_auto_pass": int((passed & severe).sum()),
        })
    return results


def metric_rows(view, images, truth, predictions, out):
    metric = {}
    examples = {}
    groups = list(SPLITS["test"])
    for method, prediction in predictions.items():
        score = dice(prediction, truth)
        recovered = [small_components(a, b) for a, b in zip(truth, prediction)]
        metric[method] = {
            "dice": float(score.mean()), "severe": int((score < SEVERE).sum()),
            "foreground_precision": float((prediction & truth).sum() / max(1, prediction.sum())),
            "small_recovered": sum(p[0] for p in recovered), "small_total": sum(p[1] for p in recovered),
        }
        if method != "opencv":
            delta = score - dice(predictions["opencv"], truth)
            metric[method]["delta_vs_opencv"] = float(delta.mean())
            metric[method]["paired_ci"] = paired_interval(delta, 525)
        examples[method] = int(np.argmin(score))
    rows = [
        {"view": view, "group": group, "method": name, "dice": float(dice(predictions[name][i], truth[i])),
         "small_recovered": count, "small_total": total}
        for i, group in enumerate(groups)
        for name in METHODS for count, total in [small_components(truth[i], predictions[name][i])]
    ]
    write_csv(out / f"{view}.csv", rows)
    indices = sorted(set(examples.values()))
    np.savez_compressed(out / f"{view}_examples.npz", group=np.array(groups)[indices], image=images[indices],
                        truth=truth[indices], **{name: value[indices] for name, value in predictions.items()})
    return metric, examples


def run(out, epochs, checkpoint):
    out.mkdir(parents=True, exist_ok=True)
    torch.set_num_threads(4)
    cv2.setNumThreads(1)
    torch.manual_seed(528)
    train_images, train_masks = view_stack("train")
    val_images, val_masks = view_stack("validation")
    train_x, val_x = tensor_image(train_images), tensor_image(val_images)
    target = torch.from_numpy(train_masks[:, None]).float()
    baseline = fit_baseline(val_images, val_masks)
    unet = TinyUNet()
    encoder = FrozenFeatures(checkpoint)
    probe = PatchHead(encoder.channels)
    models = {"tiny_unet": (unet, lambda x: x), "frozen_dino": (probe, encoder)}
    report = {"group_counts": {name: len(ids) for name, ids in SPLITS.items()},
              "model_id": MODEL_ID, "revision": REVISION, "epochs": epochs, "baseline": baseline,
              "torch": str(torch.__version__), "opencv": str(cv2.__version__), "numpy": str(np.__version__),
              "models": {}, "views": {}}
    cutoffs = {}
    cal_images, _ = view_stack("calibration")
    cal_x = tensor_image(cal_images)
    for name, (model, features) in models.items():
        winner, history = fit(model, features(train_x), target, features(val_x), val_masks, epochs, 528, name)
        torch.save(winner, out / f"{name}.pt")
        report["models"][name] = {k: v for k, v in winner.items() if k != "weights"}
        report["models"][name]["history"] = history
        threshold = winner["threshold"]
        probs = predict(model, features(cal_x))
        flipped = predict(model, features(cal_x.flip(-1)))[:, :, ::-1]
        cutoffs[name] = {key: review_cutoffs(scores) for key, scores in uncertainty(probs, flipped, threshold).items()}

    for view in VIEWS["test"]:
        images, truth = split_batch("test", view)
        x = tensor_image(images)
        masks = {"opencv": np.stack([otsu(im, **baseline) for im in images])}
        curves = {}
        for name, (model, features) in models.items():
            threshold = report["models"][name]["threshold"]
            probs = predict(model, features(x))
            masks[name] = probs >= threshold
            flipped_back = predict(model, features(x.flip(-1)))[:, :, ::-1]
            curves[name] = {key: review(scores, cutoffs[name][key], dice(masks[name], truth))
                            for key, scores in uncertainty(probs, flipped_back, threshold).items()}
        metrics, examples = metric_rows(view, images, truth, masks, out)
        report["views"][view] = {"metrics": metrics, "review": curves,
                                 "worst_groups": {name: list(SPLITS["test"])[idx] for name, idx in examples.items()}}
    (out / "report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--checkpoint", type=Path)
    parser.add_argument("--epochs", type=int, default=12)
    args = parser.parse_args()
    if args.epochs < 1:
        parser.error("positive epoch count required")
    run(args.out, args.epochs, args.checkpoint)
