"""Build the static microscopy report from machine-readable experiment outputs."""
import argparse
import csv
import json
import shutil
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

from build_page import REPOSITORY, table
from shift_benchmark import METHODS

NAMES = {"opencv": "OpenCV", "tiny_unet": "Tiny U-Net", "frozen_dino": "DINOv2 + head"}
VIEWS = {"routine": "常规成像", "combined_holdout": "留出的组合退化"}
SCORES = {"foreground_uncertainty": "前景不确定性", "flip_instability": "翻转不一致"}


def chart(report, out):
    colors = ("#5f6b85", "#287996", "#7c5fa3")
    fig, axes = plt.subplots(1, 3, figsize=(12.7, 4.25), layout="constrained")
    fig.patch.set_facecolor("#f5f7fb")
    for ax in axes:
        ax.spines[["top", "right"]].set_visible(False)
        ax.grid(axis="y", color="#dce2eb", linewidth=.7)
        ax.set_axisbelow(True)
    groups = np.arange(2)
    for i, (method, color) in enumerate(zip(METHODS, colors)):
        values = [report["views"][view]["metrics"][method] for view in VIEWS]
        axes[0].bar(groups + (i - 1) * .24, [v["dice"] for v in values], .23, color=color, label=NAMES[method])
        axes[1].bar(groups + (i - 1) * .24, [v["small_recovered"]/v["small_total"] for v in values], .23,
                    color=color)
    for ax, title, label in zip(axes[:2], ["A  Segmentation overlap", "B  Small target recovery"],
                                ["Mean image Dice", "Fraction of small components recovered"]):
        ax.set_xticks(groups, ["Routine", "Held-out shift"])
        ax.set(ylim=(0, 1.03), title=title, ylabel=label)
    axes[0].legend(frameon=False, loc="lower left", fontsize=8)
    holdout = report["views"]["combined_holdout"]["review"]
    for method, color in zip(METHODS[1:], colors[1:]):
        for key, linestyle in zip(SCORES, ("-", "--")):
            rows = [v for v in holdout[method][key] if v["retained_risk"] is not None]
            axes[2].plot([1 - v["reviewed"]/v["n"] for v in rows], [v["retained_risk"] for v in rows],
                         linestyle, marker="o", color=color, markersize=3,
                         label=f"{NAMES[method]} / {'uncertainty' if key.startswith('foreground') else 'flip'}")
    axes[2].set(title="C  Review under held-out shift", xlabel="Fraction automatically accepted",
                ylabel="Fraction with Dice < 0.70", xlim=(-.025, 1.025), ylim=(0, 1.03))
    axes[2].legend(frameon=False, fontsize=7, loc="best")
    fig.suptitle("Synthetic microscopy | paired holdout and review calibration", fontsize=14, x=.01, ha="left")
    fig.savefig(out / "shift-evidence.png", dpi=165, metadata={"Software": "Matplotlib"})
    plt.close(fig)


def gallery(report, result_dir, out):
    cases = {}
    for view, label in VIEWS.items():
        with np.load(result_dir / f"{view}_examples.npz", allow_pickle=False) as bundle:
            for i, group in enumerate(bundle["group"]):
                fig, axes = plt.subplots(1, 5, figsize=(10.2, 2.7), layout="constrained")
                truth = bundle["truth"][i]
                axes[0].imshow(bundle["image"][i], cmap="gray", vmin=0, vmax=255)
                axes[0].set_title("Image")
                axes[1].imshow(truth, cmap="gray", vmin=0, vmax=1)
                axes[1].set_title("Reference")
                for j, method in enumerate(METHODS, start=2):
                    prediction = bundle[method][i]
                    rgb = np.full((*truth.shape, 3), [.08, .13, .20])
                    rgb[prediction & truth] = [.43, .77, .67]
                    rgb[prediction & ~truth] = [.34, .63, .94]
                    rgb[~prediction & truth] = [.95, .52, .39]
                    axes[j].imshow(rgb)
                    axes[j].set_title(NAMES[method])
                for ax in axes:
                    ax.axis("off")
                file = f"shift-{view}-{group}.png"
                fig.savefig(out / file, dpi=140, metadata={"Software": "Matplotlib"})
                plt.close(fig)
                worst = [NAMES[n] for n, g in report["views"][view]["worst_groups"].items() if g == int(group)]
                cases[f"{label} · {group}"] = {"file": file, "description": f"{label}，视野 {group}。最低 Dice：{'、'.join(worst)}。"}
    return cases


def build_model_comparison(results, out):
    assets = out / "model-comparison"
    assets.mkdir(exist_ok=True)
    with (results / "combined_holdout.csv").open(encoding="utf-8", newline="") as source:
        measurements = {(row["group"], row["method"]): row for row in csv.DictReader(source)}
    cases = {}
    with np.load(results / "combined_holdout_examples.npz", allow_pickle=False) as examples:
        for i, raw_group in enumerate(examples["group"]):
            group = str(raw_group)
            truth = examples["truth"][i]
            plt.imsave(assets / f"{group}-input.png", examples["image"][i], cmap="gray", vmin=0, vmax=255)
            models = {}
            for method in METHODS:
                prediction = examples[method][i]
                overlay = np.full((*truth.shape, 3), [.06, .095, .15])
                overlay[prediction & truth] = [.43, .79, .68]
                overlay[prediction & ~truth] = [.35, .65, .96]
                overlay[~prediction & truth] = [1, .48, .34]
                plt.imsave(assets / f"{group}-{method}.png", overlay)
                row = measurements[group, method]
                models[method] = {"dice": f"{float(row['dice']):.3f}",
                                  "small": f"{row['small_recovered']}/{row['small_total']}"}
            cases[group] = models
    return cases


def build(results, out):
    out.mkdir(parents=True, exist_ok=True)
    report = json.loads((results / "report.json").read_text(encoding="utf-8"))
    deploy = json.loads((results / "deployment.json").read_text(encoding="utf-8"))
    geometry = json.loads((results / "geometry.json").read_text(encoding="utf-8"))
    for name in ("report.json", "deployment.json", "routine.csv", "combined_holdout.csv", "geometry.json"):
        shutil.copyfile(results / name, out / ("shift-results.json" if name == "report.json" else name))
    chart(report, out)
    cases = gallery(report, results, out)
    comparisons = build_model_comparison(results, out)
    first_group = max(comparisons, key=lambda group: (
        int(comparisons[group]["tiny_unet"]["small"].split("/")[0]) -
        int(comparisons[group]["frozen_dino"]["small"].split("/")[0])
    ))
    first_models = comparisons[first_group]
    fig, axes = plt.subplots(1, 3, figsize=(9, 3), layout="constrained")
    fig.patch.set_facecolor("#122237")
    for ax, key, caption in zip(axes, ("input", "tiny_unet", "frozen_dino"),
                                ("Input field", "Tiny U-Net", "DINOv2 + head")):
        ax.imshow(plt.imread(out / "model-comparison" / f"{first_group}-{key}.png"), interpolation="nearest")
        ax.set_title(caption if key == "input" else f"{caption} · {first_models[key]['small']} small targets",
                     color="#edf6ff", fontsize=10, pad=3)
        ax.axis("off")
    fig.savefig(out / "comparison-preview.png", dpi=135, metadata={"Software": "Matplotlib"})
    plt.close(fig)
    field_options = "".join(f'<option value="{group}" {"selected" if group == first_group else ""}>{group}</option>'
                            for group in comparisons)
    for name in ("model-comparison.css", "model-comparison.js"):
        shutil.copyfile(Path(__file__).with_name(name), out / name)
    summary = []
    review_rows = []
    for view, label in VIEWS.items():
        block = report["views"][view]
        for method, metric in block["metrics"].items():
            paired = "参照"
            if "paired_ci" in metric:
                lo, hi = metric["paired_ci"]
                paired = f'{metric["delta_vs_opencv"]:+.3f} [{lo:+.3f}, {hi:+.3f}]'
            summary.append((label, NAMES[method], f'{metric["dice"]:.3f}', paired,
                            f'{metric["small_recovered"]}/{metric["small_total"]}', f'{metric["foreground_precision"]:.1%}', metric["severe"]))
        for method, values in block["review"].items():
            for key, options in values.items():
                row = options[2]
                risk = "无自动通过样本" if row["retained_risk"] is None else f'{row["retained_risk"]:.1%}'
                review_rows.append((label, NAMES[method], SCORES[key], f'{row["reviewed"]}/{row["n"]}',
                                    f'{row["severe_flagged"]}/{row["severe_total"]}', row["severe_auto_pass"], risk))
    metric_table = table(["条件", "方法", "Dice", "相对 OpenCV 的配对差与 95% 区间", "小目标检出", "前景精确率", "严重失效"], summary)
    review_table = table(["条件", "模型", "复核依据", "实际送审", "严重失效被送审", "严重失效自动通过", "自动通过中的严重错误率"], review_rows)
    latency = table(["CPU 引擎", "P50（ms）", "P95（ms）", "采样峰值 RSS（MiB）", "加载前 RSS（MiB）"],
                    [(nm, f'{deploy[key]["p50_ms"]:.3f}', f'{deploy[key]["p95_ms"]:.3f}',
                      f'{deploy[key]["sampled_peak_rss_mib"]:.1f}', f'{deploy[key]["rss_before_load_mib"]:.1f}')
                     for key, nm in (("torch", "PyTorch"), ("ort", "ONNX Runtime"))])
    combined = report["views"]["combined_holdout"]["metrics"]
    external = ('<p><a href="external/">查看 BBBC039 外部视野与配对复算 ↗</a></p>'
                if (out/"external"/"index.html").exists() else "")
    first = next(iter(cases.values()))
    audit = geometry[0]
    choices = "".join(f'<option value="{label}">{label}</option>' for label in cases)
    data = json.dumps(cases, ensure_ascii=False)
    html = f'''<!doctype html>
<html lang="zh-Hans"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>显微影像分割、失效检测与 CPU 部署｜潘彦</title><link rel="stylesheet" href="../../locale.css"><script src="../../locale.js" defer></script>
<link rel="stylesheet" href="../../style.css"><link rel="stylesheet" href="model-comparison.css"><script src="shift-gallery.js" defer></script><script src="model-comparison.js" defer></script></head>
<body><a class="skip" href="#main">跳至正文</a><header class="mast wrap"><a class="wordmark" href="../../">潘彦 <span>YAN PAN</span></a>
<nav aria-label="主导航"><a href="../">作品索引</a><a href="{REPOSITORY}">GitHub 代码 ↗</a></nav></header>
<main class="wrap work-article" id="main"><header class="work-heading report-heading"><p class="eyebrow">02 / 显微图像算法 · 合成数据</p>
<h1>显微影像分割、失效检测与 CPU 部署</h1><p class="abstract">在同一批合成视野上比较 OpenCV、从零训练的 Tiny U-Net、冻结 DINOv2 加轻量分割头。组合退化同时考察前景重叠、小目标覆盖与人工复核成本。</p>
{external}</header>
<section class="model-comparison" id="compare" aria-labelledby="compare-title">
<h2 id="compare-title">同一个视野，模型各漏了什么？</h2>
<p>切换留出的退化合成视野或对照模型。红色标出漏检，可以同时看整体重叠和小目标检出。</p>
<div class="model-tools">
<label for="model-field">视野 <select id="model-field">{field_options}</select></label>
<label for="model-alternative">对照模型 <select id="model-alternative"><option value="frozen_dino">DINOv2 + head</option><option value="opencv">OpenCV</option></select></label>
</div>
<div class="model-panels">
<figure><img id="model-input" src="model-comparison/{first_group}-input.png" alt="合成显微原图" width="64" height="64"><figcaption>原图</figcaption></figure>
<figure><img id="model-left" src="model-comparison/{first_group}-tiny_unet.png" alt="Tiny U-Net 分割与参考掩膜的差异" width="64" height="64">
<figcaption>Tiny U-Net <span class="model-scores"><span>Dice <b id="model-left-dice">{first_models["tiny_unet"]["dice"]}</b></span><span>小目标 <b id="model-left-small">{first_models["tiny_unet"]["small"]}</b></span></span></figcaption></figure>
<figure><img id="model-right" src="model-comparison/{first_group}-frozen_dino.png" alt="对照模型分割与参考掩膜的差异" width="64" height="64">
<figcaption><span id="model-right-name">DINOv2 + head</span><span class="model-scores"><span>Dice <b id="model-right-dice">{first_models["frozen_dino"]["dice"]}</b></span><span>小目标 <b id="model-right-small">{first_models["frozen_dino"]["small"]}</b></span></span></figcaption></figure>
</div>
<div class="model-cover-foot"><ul class="model-legend"><li><i class="model-hit"></i>正确前景</li><li><i class="model-miss"></i>漏检</li><li><i class="model-extra"></i>误检</li></ul>
<nav aria-label="案例详情"><a href="#review">人工复核 ↘</a><a href="#cpu">CPU 部署 ↘</a></nav></div>
<script id="model-comparison-data" type="application/json">{json.dumps(comparisons)}</script>
</section>
<div class="report-layout"><aside class="report-nav"><nav aria-label="报告目录"><a href="#problem">问题</a><a href="#check">检查</a><a href="#results">结果</a><a href="#review">失效与复核</a><a href="#cpu">CPU 验收</a><a href="#replay">复跑</a></nav></aside><div class="report-body">
<section class="report-section" id="problem"><h2>问题</h2><p>当成像质量变化时，预训练表示能否比任务专用小模型保住更多小目标？置信度信号能否及时把严重失效交给人工复核？</p></section>
<section class="report-section" id="check"><h2>检查</h2><p>144 个训练组、48 个选择组、48 个复核校准组和 72 个终测组。终测中，每个视野都有常规图与组合退化图，二者共享真值。组合退化加入方向性模糊、条纹和信号相关噪声。小目标为至多 25 像素的独立参考区域，覆盖至少一半视为检出。</p>
<p>同一训练预算和切分。常规模型在 64 × 64 上工作，DINOv2 将同一输入上采样后提取冻结特征，轻量头把结果映回原网格。OpenCV 的滤波设置和两个模型的阈值仅在选择集确定。</p>
<p>空间质控单独验收。把视野 {audit["group"]} 的同一预测重新编码到原点不同的合成裁剪网格，直接按像素索引比较的 IoU 为 {audit["before_using_origin_iou"]:.3f}。应用已知网格原点后恢复到原始 IoU {audit["after_using_origin_iou"]:.3f}。终测分割分数使用原始匹配网格。</p><p><a href="geometry.json">空间质控逐例记录</a></p></section>
<section class="report-section" id="results"><h2>结果</h2><figure class="work-figure"><a href="shift-evidence.png"><img src="shift-evidence.png" alt="三种方法的 Dice 和小目标检出率，以及两个深度模型在组合退化下的复核风险曲线"></a>
<figcaption>每个条件 72 个匹配视野。配对区间按视野重抽样，反映该次模型训练在合成终测上的抽样变化。</figcaption></figure>
{metric_table}<p>组合退化下，DINOv2 的平均重叠最高，但 Tiny U-Net 多检出 {combined["tiny_unet"]["small_recovered"] - combined["frozen_dino"]["small_recovered"]} 个小目标。OpenCV 覆盖到的小目标更多，同时前景精确率更低。小目标覆盖率需和过分割指标一起解读。</p><p class="work-links"><a href="routine.csv">常规逐组结果</a><a href="combined_holdout.csv">组合退化逐组结果</a></p></section>
<section class="report-section" id="review"><h2>失效与复核</h2><p>严重失效定义为 Dice 低于 0.70。下表按校准集的 20% 预算读数，终测实际送审比例允许变化。若全部送审，保留风险无分母。</p>{review_table}
<p>校准目标为 20% 时，组合退化使 Tiny U-Net 的两种评分都送审全部视野。DINOv2 的翻转评分送审 {report["views"]["combined_holdout"]["review"]["frozen_dino"]["flip_instability"][2]["reviewed"]} / 72。该结果显示成像漂移会让用开发集定下的复核预算失效。</p>
<label for="shift-case">查看预先按最低 Dice 选出的失败案例</label> <select id="shift-case">{choices}</select>
<figure class="work-figure"><img id="shift-example" src="{first["file"]}" alt="原图、参考掩膜和三种方法的错误叠加"><figcaption><span id="shift-caption" aria-live="polite">{first["description"]}</span> 绿为正确前景，蓝为误检，红为漏检。</figcaption></figure></section>
<section class="report-section" id="cpu"><h2>CPU 部署验收</h2>
<p>同一 Tiny U-Net FP32 权重。单图推理，4 个线程，各自预热 {deploy["warmup"]} 张，计时 {deploy["runs"]} 次。独立进程采样 RSS，包含引擎本身。{deploy["images"]} 张逐像素对照的最大概率误差为 {deploy["max_probability_difference"]:.2e}，阈值化后有 {deploy["changed_pixels"]} / {deploy["total_pixels"]} 像素变化。</p>
{latency}<p class="work-links"><a href="deployment.json">完整部署记录</a><a href="shift-results.json">复核曲线和模型评测数据</a></p></section>
<section class="report-section" id="replay"><h2>复跑与适用范围</h2><p>真实训练与 CPU 推理使用程序生成的图像。结果适用于此合成条件。项目代码提供 2026 年 11 月预印本参考、模型许可、预设协议、失败测试和复跑步骤。</p>
<p class="work-links"><a href="{REPOSITORY}">查看安装、复跑和预期输出 ↗</a><a href="initial-study.html">第一版训练评测与本地 API ↗</a></p></section></div></div></main>
<script id="shift-data" type="application/json">{data}</script></body></html>'''
    path = out / "index.html"
    if path.exists() and not (out / "initial-study.html").exists():
        shutil.copyfile(path, out / "initial-study.html")
    path.write_text(html + "\n", encoding="utf-8")
    (out / "shift-gallery.js").write_text(
        'const data = JSON.parse(document.getElementById("shift-data").textContent);\n'
        'const choices = document.getElementById("shift-case");\n'
        'choices.addEventListener("change", () => {\n'
        '  const selected = data[choices.value];\n'
        '  document.getElementById("shift-example").src = selected.file;\n'
        '  document.getElementById("shift-caption").textContent = selected.description;\n'
        '});\n', encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--results", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    build(args.results, args.out)
