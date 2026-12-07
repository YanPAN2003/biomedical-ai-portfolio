"""Export a trained Tiny U-Net and benchmark fresh CPU inference processes."""
import argparse
import json
import platform
import subprocess
import sys
from pathlib import Path
from time import perf_counter

import numpy as np
import psutil

THREADS = 4
RUNS = 160
WARMUP = 24


def worker(engine, out, threshold):
    process = psutil.Process()
    images = np.load(out / "deployment_images.npy", allow_pickle=False)
    mib = 1024 ** 2
    if engine == "torch":
        import torch
        from model import load_model, tensor_image

        torch.set_num_threads(THREADS)
        torch.set_num_interop_threads(1)
        baseline = process.memory_info().rss
        model, _ = load_model(out / "tiny_unet.pt")

        @torch.inference_mode()
        def forward(image):
            return model(tensor_image(image[None])).sigmoid()[0, 0].numpy()
    else:
        import onnxruntime as ort

        settings = ort.SessionOptions()
        settings.intra_op_num_threads = THREADS
        settings.inter_op_num_threads = 1
        settings.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
        baseline = process.memory_info().rss
        session = ort.InferenceSession(str(out / "tiny_unet.onnx"), sess_options=settings,
                                       providers=["CPUExecutionProvider"])

        def forward(image):
            return session.run(None, {"image": image[None, None].astype(np.float32) / 255})[0][0, 0]

    predictions = np.stack([forward(image) for image in images])
    times = []
    rss = [process.memory_info().rss]
    for step in range(WARMUP + RUNS):
        image = images[step % len(images)]
        start = perf_counter()
        mask = forward(image) >= threshold
        elapsed = (perf_counter() - start) * 1000
        if step >= WARMUP:
            times.append(elapsed)
        rss.append(process.memory_info().rss)
        assert mask.shape == image.shape
    np.save(out / f"{engine}_probabilities.npy", predictions, allow_pickle=False)
    attributes = process.memory_info()
    sampled_peak = max(rss)
    metrics = {
        "p50_ms": float(np.median(times)), "p95_ms": float(np.quantile(times, .95)),
        "rss_before_load_mib": baseline / mib, "sampled_peak_rss_mib": sampled_peak / mib,
        "sampled_rss_growth_mib": max(0, sampled_peak - baseline) / mib,
        "lifetime_peak_working_set_mib": getattr(attributes, "peak_wset", sampled_peak) / mib,
    }
    print(json.dumps(metrics))


def compare(out):
    import onnx
    import onnxruntime
    import torch
    from model import load_model
    from shift_data import split_batch
    from synthetic import SIZE

    torch.set_num_threads(THREADS)
    model, threshold = load_model(out / "tiny_unet.pt")
    images = np.concatenate([split_batch("test", view)[0] for view in ("routine", "combined_holdout")])
    np.save(out / "deployment_images.npy", images, allow_pickle=False)
    torch.onnx.export(torch.nn.Sequential(model, torch.nn.Sigmoid()), torch.zeros(1, 1, SIZE, SIZE),
                      out / "tiny_unet.onnx", input_names=["image"], output_names=["probability"],
                      opset_version=17, dynamo=False)
    onnx.checker.check_model(str(out / "tiny_unet.onnx"))
    stats = {}
    for engine in ("torch", "ort"):
        command = [sys.executable, __file__, "--out", str(out), "--worker", engine, "--threshold", str(threshold)]
        stats[engine] = json.loads(subprocess.check_output(command, text=True))
    eager, ort = [np.load(out / f"{engine}_probabilities.npy") for engine in ("torch", "ort")]
    delta = float(np.abs(eager - ort).max())
    differing = (eager >= threshold) ^ (ort >= threshold)
    stats.update({"cpu": platform.processor(), "platform": platform.system(), "threads": THREADS,
                  "warmup": WARMUP, "runs": RUNS, "images": len(images), "threshold": threshold,
                  "max_probability_difference": delta, "changed_pixels": int(differing.sum()),
                  "total_pixels": int(differing.size), "changed_images": int(differing.any(axis=(1, 2)).sum()),
                  "torch_version": str(torch.__version__), "onnxruntime_version": onnxruntime.__version__})
    (out / "deployment.json").write_text(json.dumps(stats, indent=2) + "\n", encoding="utf-8")
    if not np.isfinite(delta) or delta > 1e-4:
        raise RuntimeError(f"FP32 probability parity failed: {delta}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--worker", choices=("torch", "ort"))
    parser.add_argument("--threshold", type=float)
    args = parser.parse_args()
    if args.worker:
        worker(args.worker, args.out, args.threshold)
    else:
        compare(args.out)
