"""Render synthetic optical inspection evidence, including negative results."""
import argparse
import csv
import json
import shutil
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

from field import render

REPO = "https://github.com/YanPAN2003/biomedical-ai-portfolio/tree/main/research/optical-defects"
METHODS = {"opencv": "OpenCV", "light_cnn": "Light CNN"}


def tables(report):
    labels = ("常规成像", "成像漂移／原门槛", "成像漂移／重校准")
    data = (report["views"]["routine"], report["views"]["shifted"], report["shift_validation"])
    rows = []
    for key, block in zip(labels, data):
        for method in METHODS:
            m = block[method]
            error = "—" if m["median_detected_error_px"] is None else f'{m["median_detected_error_px"]:.2f}'
            values = (key, METHODS[method], f'{m["detected"]}/{m["positive"]}', f'{m["false_alarm"]}/{m["negative"]}',
                      f'{m["location_3px"]}/{m["positive"]}', f'{m["small_location_3px"]}/{m["small_total"]}', error)
            rows.append("<tr>"+"".join(f"<td>{value}</td>" for value in values)+"</tr>")
    head = "".join(f"<th>{label}</th>" for label in ("条件","方法","检出","误报","3 px 内定位","小缺陷 3 px 内定位","检出后误差中位数 px"))
    return '<div class="table-scroll" tabindex="0"><table><thead><tr>'+head+"</tr></thead><tbody>"+"".join(rows)+"</tbody></table></div>"


def plot_metrics(report, out):
    panels = [report["views"]["routine"], report["views"]["shifted"], report["shift_validation"]]
    labels = ["Routine", "Shifted / frozen", "Shifted / recalibrated"]
    fig, axes = plt.subplots(1, 2, figsize=(11, 3.7), layout="constrained")
    fig.patch.set_facecolor("#f5f7fb")
    for ax in axes:
        ax.spines[["right", "top"]].set_visible(False)
        ax.grid(axis="y", color="#d7e1eb")
        ax.set_axisbelow(True)
        ax.set_xticks(np.arange(3), labels)
        ax.set_ylim(0, 105)
    for i, (method, color) in enumerate(zip(METHODS, ("#616b89", "#27768b"))):
        x = np.arange(3) + .3*(i-.5)
        axes[0].bar(x, [100*p[method]["false_alarm"]/p[method]["negative"] for p in panels],
                    .28, label=METHODS[method], color=color)
        axes[1].bar(x, [100*p[method]["location_3px"]/p[method]["positive"] for p in panels],
                    .28, label=METHODS[method], color=color)
    axes[0].axhline(5, linestyle="--", linewidth=1, color="#a44124", label="5% calibration target")
    axes[0].set(title="A  False alarms", ylabel="False alarm rate (% of normals)")
    axes[1].set(title="B  Useful localization", ylabel="Position within 3 px (% of positives)")
    for ax in axes:
        ax.legend(frameon=False, loc="upper left", fontsize=8)
    fig.suptitle("Synthetic optical inspection | 100 normal and 100 defective fields per view", x=.01, ha="left", fontsize=13)
    fig.savefig(out / "inspection-evidence.png", dpi=165, metadata={"Software": "Matplotlib"})
    plt.close(fig)


def plot_failure(results, out):
    keys = ("routine_light_cnn_miss", "shifted_opencv_false_alarm")
    fig, axes = plt.subplots(2, 3, figsize=(8.4, 5), layout="constrained")
    with np.load(results / "illustrations.npz", allow_pickle=False) as data:
        for i, key in enumerate(keys):
            axes[i,0].imshow(data[key+"_image"], cmap="gray", vmin=0, vmax=1)
            group = int(data[key+"_group"])
            axes[i,0].set_title(f"Field {group} · {'miss' if i == 0 else 'false alarm'}")
            axes[i,1].imshow(data[key+"_mask"], cmap="gray", vmin=0, vmax=1)
            axes[i,1].set_title("Reference")
            response = data[key+"_map"]
            axes[i,2].imshow(response,cmap="magma", vmin=0, vmax=max(1.e-8, response.max()))
            y, x = np.unravel_index(response.argmax(), response.shape)
            axes[i,2].scatter(x,y, marker="+", c="#5fe2ff")
            axes[i,2].set_title("Response and peak")
    for ax in axes.flat:
        ax.axis("off")
    fig.savefig(out / "failure-evidence.png", dpi=155, metadata={"Software": "Matplotlib"})
    plt.close(fig)


def replay_fixtures(results, report, out):
    with (results / "cases.csv").open(encoding="utf-8", newline="") as source:
        rows = {(row["view"], int(row["group"]), row["method"]): row
                for row in csv.DictReader(source)}
    with np.load(results / "illustrations.npz", allow_pickle=False) as examples:
        defect = int(examples["routine_light_cnn_miss_group"])
        normal = int(examples["shifted_opencv_false_alarm_group"])
    fixtures = {}
    for key, group, view in (("routine-defect", defect, "routine"), ("shifted-defect", defect, "shifted"),
                             ("shifted-clean", normal, "shifted")):
        image, truth = render(group, view)
        plt.imsave(out / f"review-{key}.png", image, cmap="gray", vmin=0, vmax=1,
                   metadata={"Software": "Matplotlib"})
        methods = {}
        for method in METHODS:
            row = rows[view, group, method]
            if int(row["truth_pixels"]) != np.count_nonzero(truth):
                raise ValueError("Regenerated truth mask disagrees with the archived run.")
            methods[method] = {
                "score": float(row["score"]), "initial": bool(int(row["alarm"])),
                "recalibrated": bool(int(row["shift_calibrated_alarm"])) if view == "shifted" else None,
                "peak": [int(row["peak_x"]), int(row["peak_y"])],
                "error": float(row["error_px"]) if row["error_px"] else None,
            }
        fixtures[key] = {"group": group, "view": view, "truth": np.argwhere(truth).tolist(), "methods": methods}
    return json.dumps({"fixtures": fixtures, "gates": report["gates"], "shift_gates": report["shift_gates"]},
                      separators=(",", ":"))


def replay_panel(payload):
    return f'''<section class="inspection-demo" id="inspection-demo" aria-labelledby="inspection-title">
<h2 id="inspection-title">找到可疑位置，系统就一定会报警吗？</h2>
<p>切换同一小缺陷的成像条件，或查看一张漂移后的正常图。十字标记两种方法的峰值位置。</p>
<div class="inspection-controls"><label for="inspection-case">合成视野 <select id="inspection-case">
<option value="shifted-defect">小缺陷 · 成像漂移</option><option value="routine-defect">同一小缺陷 · 常规成像</option>
<option value="shifted-clean">无缺陷 · 成像漂移</option></select></label>
<button type="button" id="inspection-recal" aria-pressed="false">使用重校准门槛</button></div>
<div class="inspection-scene">
<figure><div class="inspection-image"><img id="inspection-image" src="review-shifted-defect.png" alt="合成表面图像">
<canvas id="inspection-overlay" width="96" height="96" aria-hidden="true"></canvas></div>
<figcaption><span>参考缺陷</span><span>OpenCV</span><span>Light CNN</span></figcaption></figure>
<div class="inspection-results">
<p id="inspection-truth"></p>
<table><thead><tr><th scope="col">方法</th><th scope="col">分数 / 门槛</th><th scope="col">峰值误差</th><th scope="col">报警</th></tr></thead>
<tbody><tr><th scope="row">OpenCV</th><td id="inspection-opencv-score"></td><td id="inspection-opencv-error"></td><td id="inspection-opencv-alert"></td></tr>
<tr><th scope="row">Light CNN</th><td id="inspection-light_cnn-score"></td><td id="inspection-light_cnn-error"></td><td id="inspection-light_cnn-alert"></td></tr></tbody></table>
<p id="inspection-note" role="status"></p>
</div></div>
<noscript><a href="#results">查看静态定位证据</a></noscript>
<script id="inspection-data" type="application/json">{payload}</script>
</section>'''


def build(results, out):
    report = json.loads((results / "report.json").read_text(encoding="utf-8"))
    out.mkdir(parents=True, exist_ok=True)
    for name in ("report.json", "cases.csv"):
        shutil.copyfile(results / name, out / name)
    plot_metrics(report, out)
    plot_failure(results, out)
    panel = replay_panel(replay_fixtures(results, report, out))
    for name in ("inspection.css", "inspection.js"):
        shutil.copyfile(Path(__file__).with_name(name), out / name)
    frozen = report["views"]["shifted"]
    adapted = report["shift_validation"]
    latency = report["latency"]
    content = f'''<!doctype html><html lang="zh-Hans"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>合成光学缺陷检测与定位｜潘彦</title><link rel="stylesheet" href="../../locale.css"><script src="../../locale.js" defer></script><link rel="stylesheet" href="../../style.css"><link rel="stylesheet" href="inspection.css"><script src="inspection.js" defer></script></head>
<body><a class="skip" href="#main">跳至正文</a><header class="mast wrap"><a class="wordmark" href="../../">潘彦 <span>YAN PAN</span></a>
<nav aria-label="主导航"><a href="../">作品索引</a><a href="{REPO}">GitHub 代码 ↗</a></nav></header>
<main class="wrap work-article" id="main"><header class="work-heading report-heading"><p class="eyebrow">计算光学 · 合成图像工程</p>
<h1>合成光学缺陷检测与定位</h1><p class="abstract">用正常图像设定相同误报预算，比较 OpenCV 和轻量卷积网络在未知成像漂移下的实际误报、有效定位和整图延迟。</p></header>
{panel}
<div class="report-layout"><aside class="report-nav"><nav aria-label="报告目录"><a href="#problem">问题</a><a href="#checks">检查</a><a href="#results">结果</a><a href="#deployment">整图部署</a><a href="#reproduce">复跑</a></nav></aside><div class="report-body">
<section class="report-section" id="problem"><h2>问题</h2><p>在标准光照下标定的误报门槛，能否直接搬到非均匀照明、方向性失焦和传感器偏移的场景？图像有缺陷时，报警峰值是否真在缺陷附近？</p></section>
<section class="report-section" id="checks"><h2>检查</h2><p>将光学点扩散近似为高斯模糊，并加入周期纹理、照明场和偏移。按独立生成对象划分训练、参数选择、正常图校准与成对终测。基线选择 OpenCV 高斯平滑和背景尺度。轻量网络学习缺陷响应图。两者用独立正常图设置同一个 5% 误报校准目标，固定后读取留出分布。</p>
<p>初次读数发现严重漂移后，补做重校准诊断，用另一批未进入终测的 80 张同类退化正常图重新定阈值，报告同一终测样本上的实际误报和定位变化。</p></section>
<section class="report-section" id="results"><h2>结果</h2>
<figure class="work-figure"><a href="inspection-evidence.png"><img src="inspection-evidence.png" alt="在普通、漂移和重校准条件下的实际误报率和有效定位率"></a>
<figcaption>每个条件均为 100 张正常图与 100 张缺陷图。有效定位指报警峰值距离真值中心不超过 3 像素。</figcaption></figure>
{tables(report)}
<p>沿用原门槛时，组合漂移下 OpenCV 和小 CNN 分别误报 {frozen["opencv"]["false_alarm"]} / 100、{frozen["light_cnn"]["false_alarm"]} / 100。重校准后误报分别为 {adapted["opencv"]["false_alarm"]} / 100、{adapted["light_cnn"]["false_alarm"]} / 100，同时需重新核对缺陷检出与定位，特别是面积不超过 21 像素的小缺陷。</p>
<figure class="work-figure"><a href="failure-evidence.png"><img src="failure-evidence.png" alt="漏检和误报样例的原图、缺陷真值及峰值响应"></a><figcaption>响应图用独立色标标出峰值，是否报警由本方法的校准门槛判断。</figcaption></figure></section>
<section class="report-section" id="deployment"><h2>整图部署</h2><p>96 × 96 单图，分别预热 20 张，计时 160 次。P95 为 OpenCV {latency["opencv"]["p95_ms"]:.3f} ms、PyTorch {latency["pytorch"]["p95_ms"]:.3f} ms、ONNX Runtime {latency["onnx_runtime"]["p95_ms"]:.3f} ms。部署对照遍历 400 张常规或漂移视野，最大概率差 {max(v["parity"]["max_delta"] for v in report["views"].values()):.2e}，报警决策一致。</p>
<p class="work-links"><a href="report.json">完整报告 JSON</a><a href="cases.csv">逐图结果 CSV</a></p></section>
<section class="report-section" id="reproduce"><h2>复跑与适用范围</h2><p>本实验用合成表面和点扩散近似为算法提供可控压力条件。结果不能外推至实体设备。</p><p class="work-links"><a href="{REPO}">生成器、训练、导出与复跑 ↗</a><a href="../optics/">计算光学原案例</a><a href="../reliability/">器件漂移原案例</a></p></section>
</div></div></main></body></html>'''
    (out / "index.html").write_bytes((content+"\n").encode())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--results", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    build(args.results, args.out)
