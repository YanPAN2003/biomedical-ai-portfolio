"""Compare optical defect maps at a fixed normal-image false alarm budget."""
import argparse
import csv
import json
from pathlib import Path
from time import perf_counter

import cv2
import numpy as np
import onnx
import onnxruntime as ort
import torch
from torch import nn
from torch.nn import functional as F

from field import SIZE, SMALL_PIXELS, SPLITS, load_split

TARGET_FPR = .05


def optical_baseline(image, smooth, trend):
    filtered = cv2.GaussianBlur(image, (0, 0), smooth)
    background = cv2.GaussianBlur(filtered, (0, 0), trend)
    return np.abs(filtered-background)


class DefectNet(nn.Module):
    def __init__(self):
        super().__init__()
        self.features = nn.Sequential(
            nn.Conv2d(1, 12, 5, padding=2), nn.SiLU(),
            nn.Conv2d(12, 16, 3, padding=1), nn.SiLU(),
            nn.Conv2d(16, 16, 3, dilation=2, padding=2), nn.SiLU(),
            nn.Conv2d(16, 12, 3, dilation=2, padding=2), nn.SiLU(), nn.Conv2d(12, 1, 1),
        )

    def forward(self, x):
        center = F.avg_pool2d(x, 15, stride=1, padding=7, count_include_pad=False)
        return self.features((x-center)*5)


@torch.no_grad()
def eager(model, images):
    tensor = torch.from_numpy(images[:, None].copy())
    return torch.cat([model(block).sigmoid()[:, 0] for block in tensor.split(24)]).numpy()


def maximum(maps):
    return maps.reshape(len(maps), -1).max(axis=1)


def normal_gate(maps, masks):
    normal = ~masks.any(axis=(1, 2))
    scores = sorted(maximum(maps[normal]))
    if not scores:
        raise ValueError("Normal-only controls are required for calibration.")
    rank = int(np.ceil((len(scores)+1)*(1-TARGET_FPR)))
    return float(scores[min(rank, len(scores))-1])


def evaluate(maps, masks, gate):
    signals = maximum(maps)
    triggered = signals > gate
    pos = masks.any(axis=(1, 2))
    small = pos & (masks.sum(axis=(1, 2)) <= SMALL_PIXELS)
    peaks = np.array(np.unravel_index(maps.reshape(len(maps), -1).argmax(axis=1), (SIZE, SIZE))).T
    errors = []
    for peak, mask in zip(peaks, masks):
        if not mask.any():
            errors.append(None)
            continue
        centroid = np.argwhere(mask).mean(axis=0)
        errors.append(float(np.linalg.norm(peak-centroid)))
    hit_errors = [e for i, e in enumerate(errors) if e is not None and triggered[i]]
    summary = {
        "positive": int(pos.sum()), "negative": int((~pos).sum()),
        "detected": int((pos & triggered).sum()), "false_alarm": int((~pos & triggered).sum()),
        "small_total": int(small.sum()), "small_detected": int((small & triggered).sum()),
        "location_3px": sum(e <= 3. for e in hit_errors),
        "small_location_3px": sum(bool(small[i]) and bool(triggered[i]) and e <= 3.
                                  for i, e in enumerate(errors) if e is not None),
        "median_detected_error_px": float(np.median(hit_errors)) if hit_errors else None,
    }
    return summary, triggered, peaks, errors


def validation_objective(maps, masks):
    gate = normal_gate(maps, masks)
    stats, *_ = evaluate(maps, masks, gate)
    return (stats["location_3px"], stats["detected"])


def fit(train_x, train_y, val_x, val_y, epochs):
    model = DefectNet()
    optimizer = torch.optim.AdamW(model.parameters(), lr=.003)
    x = torch.from_numpy(train_x[:, None].copy())
    y = torch.from_numpy(train_y[:, None].copy()).float()
    gen = torch.Generator().manual_seed(404)
    best = None
    for epoch in range(epochs):
        model.train()
        for ids in torch.randperm(len(x), generator=gen).split(24):
            opt_y = y[ids]
            pred = model(x[ids])
            loss = F.binary_cross_entropy_with_logits(pred, opt_y, pos_weight=torch.tensor(28.))
            optimizer.zero_grad(set_to_none=True)
            loss.backward()
            optimizer.step()
        model.eval()
        score = validation_objective(eager(model, val_x), val_y)
        if best is None or score > best[0]:
            best = (score, {k: v.clone() for k, v in model.state_dict().items()}, epoch+1)
        print(f"epoch {epoch+1}: validation correctly localized {score[0]} / detected {score[1]}", flush=True)
    model.load_state_dict(best[1])
    return model, best[2]


def time_image(call, images, runs=160):
    for image in images[:20]:
        call(image[None])
    times = []
    for i in range(runs):
        a = perf_counter()
        call(images[i % len(images)][None])
        times.append((perf_counter()-a)*1000)
    return {"p50_ms": float(np.median(times)), "p95_ms": float(np.quantile(times, .95)), "runs": runs}


def benchmark(output, epochs):
    output.mkdir(parents=True, exist_ok=True)
    torch.manual_seed(404)
    torch.set_num_threads(4)
    cv2.setNumThreads(1)
    train_x, train_y = load_split("train", "development")
    val_x, val_y = load_split("validation", "development")
    candidates = [(s, t) for s in (.5, .8, 1.2) for t in (2.8, 4.5, 6.0)]
    params = max(candidates, key=lambda st: validation_objective(
        np.stack([optical_baseline(image, *st) for image in val_x]), val_y))
    base = lambda x: np.stack([optical_baseline(image, *params) for image in x])
    model, epoch = fit(train_x, train_y, val_x, val_y, epochs)
    torch.save(model.state_dict(), output / "weights.pt")
    eager_call = lambda x: eager(model, x)
    cal_x, cal_y = load_split("calibration", "development")
    gates = {"opencv": normal_gate(base(cal_x), cal_y), "light_cnn": normal_gate(eager_call(cal_x), cal_y)}
    shift_x, shift_y = load_split("shift_calibration", "shifted")
    shift_gates = {"opencv": normal_gate(base(shift_x), shift_y),
                   "light_cnn": normal_gate(eager_call(shift_x), shift_y)}
    weights = torch.nn.Sequential(model, nn.Sigmoid())
    torch.onnx.export(weights, torch.zeros(1, 1, SIZE, SIZE), output / "detector.onnx",
                      input_names=["image"], output_names=["map"], opset_version=17, dynamo=False)
    onnx.checker.check_model(str(output / "detector.onnx"))
    settings = ort.SessionOptions()
    settings.intra_op_num_threads = 4
    settings.inter_op_num_threads = 1
    session = ort.InferenceSession(str(output / "detector.onnx"), sess_options=settings,
                                   providers=["CPUExecutionProvider"])
    deployed = lambda x: np.stack([session.run(None, {"image": image[None, None]})[0][0, 0] for image in x])
    summary = {"target_fpr": TARGET_FPR, "model_epoch": epoch, "opencv_sigma": params, "gates": gates, "shift_gates": shift_gates,
               "calibration_normal": int((~cal_y.any(axis=(1, 2))).sum()), "views": {},
               "torch": str(torch.__version__), "onnx_runtime": ort.__version__, "threads": 4}
    csv_rows, illustrations = [], {}
    for view in ("routine", "shifted"):
        x, y = load_split("test", view)
        summary["views"][view] = {}
        maps = {"opencv": base(x), "light_cnn": eager_call(x)}
        deploy_maps = deployed(x)
        delta = float(np.abs(deploy_maps - maps["light_cnn"]).max())
        changed = int(np.count_nonzero((maximum(deploy_maps) > gates["light_cnn"])
                                       != (maximum(maps["light_cnn"]) > gates["light_cnn"])))
        if not np.isfinite(delta) or delta > 1e-4 or changed:
            raise RuntimeError(f"ONNX parity failed on {view}: {delta}, {changed}")
        summary["views"][view]["parity"] = {"max_delta": delta, "decision_changes": changed}
        for label, predictions in maps.items():
            stats, alarms, peaks, errors = evaluate(predictions, y, gates[label])
            if view == "shifted":
                recovery, *_ = evaluate(predictions, y, shift_gates[label])
                summary.setdefault("shift_validation", {})[label] = recovery
            summary["views"][view][label] = stats
            for i, group in enumerate(SPLITS["test"]):
                csv_rows.append([view, group, label, round(float(predictions[i].max()), 8), int(alarms[i]),
                                 int(y[i].sum()), *peaks[i], errors[i],
                                 int(predictions[i].max() > shift_gates[label]) if view == "shifted" else None])
            for kind, indicator in (("miss", y.any(axis=(1, 2)) & ~alarms),
                                    ("false_alarm", ~y.any(axis=(1, 2)) & alarms)):
                candidates = np.flatnonzero(indicator)
                if len(candidates):
                    positives = maximum(predictions[candidates])
                    i = int(candidates[positives.argmin() if kind == "miss" else positives.argmax()])
                    prefix = f"{view}_{label}_{kind}"
                    illustrations.update({prefix+"_image": x[i], prefix+"_mask": y[i], prefix+"_map": predictions[i],
                                          prefix+"_group": np.array(list(SPLITS["test"])[i])})
    summary["latency"] = {name: time_image(fn, x) for name, fn in (
        ("opencv", base), ("pytorch", eager_call), ("onnx_runtime", deployed))}
    (output / "report.json").write_bytes((json.dumps(summary, indent=2)+"\n").encode())
    with (output / "cases.csv").open("w", encoding="utf-8", newline="") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow(["view", "group", "method", "score", "alarm", "truth_pixels", "peak_y", "peak_x", "error_px", "shift_calibrated_alarm"])
        writer.writerows(csv_rows)
    np.savez_compressed(output / "illustrations.npz", **illustrations)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--epochs", type=int, default=10)
    cfg = parser.parse_args()
    if cfg.epochs < 1:
        parser.error("epochs must be positive")
    benchmark(cfg.out, cfg.epochs)
