"""Build the bilingual BBBC039 report from frozen evaluation exports."""
import argparse
import csv
from html import escape
import json
from pathlib import Path
import shutil

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from PIL import Image

from paired_reanalysis import comparison

NAMES={"opencv":"OpenCV","tiny_unet":"Tiny U-Net","frozen_dino":"Frozen DINOv2"}
COLORS=["#6587a3","#077477","#af552f"]
SOURCE="https://bbbc.broadinstitute.org/BBBC039"
CODE="https://github.com/YanPAN2003/biomedical-ai-portfolio/tree/main/research/microscopy-segmentation"


def pair(en,zh):
    return f'<span lang="en" class="external-en">{escape(en)}</span><span lang="zh-Hans" class="external-zh">{escape(zh)}</span>'


def paired_plot(rows,report,out):
    fig,axes=plt.subplots(1,2,figsize=(10.2,3.8),layout="constrained")
    for ax,scale in zip(axes,report["scales"]):
        result=report["summary"][str(scale)]
        positions=list(range(len(NAMES)))
        points=[[float(row["dice"]) for row in rows if row["method"]==name and int(row["scale"])==scale]
                for name in NAMES]
        rng=np.random.default_rng(339)
        # Use the same position jitter per field for every method.
        jitter=rng.uniform(-.12,.12,len(points[0]))
        for x,scores,name,color in zip(positions,points,NAMES,COLORS):
            ax.scatter(x+jitter,scores,s=13,c=color,alpha=.55,edgecolors="none")
            ax.hlines(result[name]["dice"],x-.22,x+.22,colors="#182a3b",linewidth=2.2)
        ax.set(title=f"Native tile {scale} px → 64 px",ylabel="Field-level foreground Dice",
               xticks=positions,xticklabels=list(NAMES.values()),ylim=(-.025,1.025))
        ax.grid(axis="y",alpha=.24)
        ax.set_axisbelow(True)
        ax.spines[["right","top"]].set_visible(False)
    fig.suptitle("BBBC039 official test split | same 50 paired fields",fontsize=13,x=.03,ha="left")
    fig.savefig(out/"field-dice.png",dpi=160)
    plt.close(fig)


def overlay(path,out):
    with np.load(path) as images:
        image=images["image"]
        truth=images["truth"]
        fig,axes=plt.subplots(1,4,figsize=(11,2.9),layout="constrained")
        axes[0].imshow(image,cmap="gray",vmin=0,vmax=255)
        axes[0].set_title("Source image")
        Image.fromarray(image).save(out.with_name(out.stem+"-source.png"),optimize=True)
        for ax,name in zip(axes[1:],NAMES):
            pred=images[name]
            tagged=np.repeat(image[:,:,None]/255*.61,3,axis=2)
            tagged[truth & pred]=[.14,.75,.63]
            tagged[~truth & pred]=[.25,.55,.94]
            tagged[truth & ~pred]=[.95,.42,.30]
            Image.fromarray(np.rint(tagged*255).astype(np.uint8)).save(
                out.with_name(out.stem+"-"+name+".png"),optimize=True)
            ax.imshow(tagged)
            ax.set_title(NAMES[name])
        for ax in axes:
            ax.set_axis_off()
        fig.savefig(out,dpi=150)
        plt.close(fig)


def score_table(summary,scale):
    rows=[]
    for key,label in NAMES.items():
        r=summary[key]
        interval=r.get("plate_ci")
        delta=(f'{r["delta_vs_opencv"]:+.3f} [{interval[0]:+.3f}, {interval[1]:+.3f}]' if interval else "—")
        rows.append(f'<tr><th scope="row">{label}</th><td>{r["dice"]:.3f}</td><td>{r["under_070"]}</td>'
                    f'<td>{r["nuclei_covered"]}/{r["nuclei_total"]}</td><td>{delta}</td></tr>')
    headers=["Method","Mean Dice","Fields below 0.70","Nuclei ≥ 50% covered","Δ vs OpenCV [95% interval]"]
    headers_zh=["方法","平均 Dice","Dice 低于 0.70 的视野","覆盖至少 50% 的参考细胞核","相对 OpenCV 差值［95% 区间］"]
    th="".join(f'<th scope="col">{pair(a,b)}</th>' for a,b in zip(headers,headers_zh))
    return f'<h3>{pair(f"{scale} px tiles",f"{scale} 像素切块")}</h3><div class="table-scroll"><table><thead><tr>{th}</tr></thead><tbody>{"".join(rows)}</tbody></table></div>'


def signed(values):
    return f'[{values[0]:+.3f}, {values[1]:+.3f}]'


def demo(report):
    tr=pair
    modes="".join(
        f'<button type="button" data-overlay="{key}" aria-pressed="{str(key=="frozen_dino").lower()}">{label}</button>'
        for key,label in NAMES.items()
    )
    return f'''<section class="external-exhibit" id="failure" aria-labelledby="compare-title">
<div class="exhibit-main">
<div class="exhibit-images" id="compare-images" data-ready="false">
<img id="field-source" src="worst_dino-source.png" alt="Original fluorescence microscopy field" width="696" height="520">
<img id="field-layer" src="worst_dino-frozen_dino.png" alt="Model error overlay on the same microscopy field" width="696" height="520">
<div class="exhibit-divider" aria-hidden="true"></div>
<span class="exhibit-label exhibit-left">{tr("Original image","原图")}</span>
<span class="exhibit-label exhibit-right">{tr("Model overlay","模型标注")}</span>
</div>
<label class="exhibit-slider" for="overlay-split">{tr("Drag to compare","拖动对照")} <input type="range" id="overlay-split" min="0" max="100" value="48" disabled></label>
</div>
<div class="exhibit-options">
<h2 id="compare-title">{tr("See what the models missed","看看模型漏掉了什么")}</h2>
<label for="field-picker">{tr("Microscopy example","显微示例")}</label>
<select id="field-picker" disabled><option value="worst_dino" data-field="{escape(report["examples"]["worst_dino"])}">Lowest DINOv2 Dice</option><option value="largest_dino_loss" data-field="{escape(report["examples"]["largest_dino_loss"])}">Largest DINOv2 gap versus OpenCV</option></select>
<div class="exhibit-models" role="group" aria-label="Segmentation method" id="exhibit-models" hidden>{modes}</div>
<ul class="exhibit-key">
<li><i class="correct"></i>{tr("Correct overlap","正确重叠")}</li><li><i class="extra"></i>{tr("Extra foreground","误检")}</li><li><i class="missed"></i>{tr("Missed foreground","漏检")}</li>
</ul>
<p class="exhibit-meta"><a href="worst_dino.png" id="field-figure-link">{tr("View all models side by side ↗","并排查看三个模型 ↗")}</a>
<a href="#results">{tr("See the results across all 50 fields ↘","查看全部 50 个视野的结果 ↘")}</a></p>
<details><summary>{tr("Image source","图像来源")}</summary><p><a href="{SOURCE}">BBBC039v1 · CC0</a> <code id="field-id">{escape(report["examples"]["worst_dino"])}</code></p></details>
</div>
</section>'''


def html(report,synthetic):
    tr=pair
    summary=report["summary"]
    d=synthetic
    dx=d["dice_difference"]
    small=d["coverage_difference"]
    primary=summary["192"]
    secondary=summary["320"]
    u1,o1=primary["tiny_unet"]["dice"],primary["opencv"]["dice"]
    u2,o2=secondary["tiny_unet"]["dice"],secondary["opencv"]["dice"]
    contrast=primary["dino_minus_unet"]
    shift_tables="".join(score_table(summary[str(s)],s) for s in report["scales"])
    counts=", ".join(f'{key}: {val}' for key,val in report["plate_counts"].items())
    return f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>External Microscopy Transfer | Yan Pan</title><link rel="stylesheet" href="../../../locale.css"><link rel="stylesheet" href="../../../style.css"><link rel="stylesheet" href="external.css"><script src="../../../locale.js" defer></script><script src="external.js" defer></script></head>
<body><a class="skip" href="#main">{tr("Skip to content","跳至正文")}</a><header class="mast wrap">
<a class="wordmark" href="../../../">{tr("Yan Pan","潘彦")}</a><nav><a href="../../#imaging">{tr("Imaging AI and deployment","影像 AI 与部署")}</a><a href="../">{tr("Synthetic benchmark","合成评测")}</a><a href="{CODE}">{tr("GitHub code","GitHub 代码")}</a></nav></header>
<main class="wrap work-article external-report" id="main">
<header class="work-heading report-heading"><p class="eyebrow">{tr("Public external test / BBBC039v1","公开外部测试 / BBBC039v1")}</p>
<h1>{tr("Microscopy segmentation","显微图像分割")}</h1>
<p class="abstract">{tr("Compare three methods on real fluorescence images. Switch models to see which regions each one found or missed.","在真实荧光图像上切换三种方法，直接看哪些区域被检出、哪些被漏掉。")}</p></header>
{demo(report)}
<div class="external-metrics">
<p><strong>{report["n"]}</strong>{tr("Official external fields","官方外部测试视野")}</p>
<p><strong>{report["plates"]}</strong>{tr("Source plates","来源孔板")}</p>
<p><strong>192 / 320</strong>{tr("Native tile sizes (px)","原图切块宽度（像素）")}</p></div>
<section class="work-section external-section"><h2>{tr("Synthetic starting point","合成测试的起点")}</h2><div>
<p>{tr(f'On the same 72 degraded synthetic fields, DINOv2 minus Tiny U-Net averaged {dx:+.3f} Dice, with a field-paired 95% interval of {signed(d["dice_interval"])}.',
       f'在同一批 72 个组合退化合成视野上，DINOv2 相对 Tiny U-Net 的平均 Dice 差为 {dx:+.3f}，按视野配对的 95% 区间为 {signed(d["dice_interval"])}。')}</p>
<p>{tr(f'DINOv2 covered {d["dino_covered"]}/{d["small_targets"]} small targets versus {d["unet_covered"]}/{d["small_targets"]} for Tiny U-Net. The coverage difference was {small*100:+.1f} percentage points, with a paired field-bootstrap interval {signed(np.array(d["coverage_interval"])*100)}.',
       f'DINOv2 覆盖 {d["dino_covered"]}/{d["small_targets"]} 个小目标，Tiny U-Net 覆盖 {d["unet_covered"]}/{d["small_targets"]} 个。覆盖率差为 {small*100:+.1f} 个百分点，按视野配对重抽样的区间为 {signed(np.array(d["coverage_interval"])*100)}。')}</p></div></section>
<section class="work-section external-section" id="results"><h2>{tr("External transfer","外部迁移结果")}</h2><div>
<figure class="work-figure"><a href="field-dice.png"><img src="field-dice.png" alt="Field-level foreground Dice on 50 BBBC039 images at two tile sizes"></a><figcaption>{tr("Each dot is one field. The horizontal bar is the mean. Every method sees the same fields and tile grid.","每个点是一个视野，横线为均值。各方法使用相同视野和切块网格。")}</figcaption></figure>
{shift_tables}
<p>{tr(f'Tile size changes the ordering. At 192 px, Tiny U-Net and OpenCV averaged {u1:.3f} and {o1:.3f} Dice, respectively. At 320 px, the respective means were {u2:.3f} and {o2:.3f}. Use the sensitivity result to report dependence on preprocessing rather than to select a winner after testing.',
       f'模型排序随切块尺度改变。192 像素切块下，Tiny U-Net 与 OpenCV 的平均 Dice 分别为 {u1:.3f} 和 {o1:.3f}。320 像素切块下分别为 {u2:.3f} 和 {o2:.3f}。尺度敏感性说明结论依赖预处理，应保留两个预先设定的对照。')}</p>
<p>{tr(f'At 192 px, DINOv2 minus Tiny U-Net averaged {contrast["delta"]:+.3f} Dice (plate-cluster interval {signed(contrast["plate_ci"])}). At 320 px the contrast was {secondary["dino_minus_unet"]["delta"]:+.3f}. These runs evaluate the frozen pipelines. A nucleus-specific retraining or method ranking would require a separate protocol.',
       f'在 192 像素切块下，DINOv2 相对 Tiny U-Net 的平均 Dice 差为 {contrast["delta"]:+.3f}，孔板簇区间为 {signed(contrast["plate_ci"])}。320 像素切块下的差值为 {secondary["dino_minus_unet"]["delta"]:+.3f}。本测试评估冻结流程，细胞核专用训练与算法排名需要独立方案。')}</p>
</div></section>
<section class="work-section external-section" id="reproduce"><h2>{tr("Methods and reproduction","方法与复跑")}</h2><div>
<p>{tr("Apply fixed percentile normalization within each field, evaluate overlapping native tiles resized to 64 px, then stitch and score on the original grid. Use the red-channel nucleus labels split into connected regions within each nonzero value. This is foreground segmentation and reference-object coverage, so overlaps do not establish separation of touching nuclei.","在每个视野内做固定百分位归一化，将重叠切块缩至 64 像素，拼接后按原图网格评分。参考标注按红色通道的非零值分别做连通域标记。指标是前景重叠和参考对象覆盖，不能据此判断相邻细胞核是否被正确分开。")}</p>
<p>{tr(f'The paired interval resamples entire source plates, preserving matched fields. Plate counts: {counts}. These intervals describe this dataset and fixed checkpoints.',
       f'配对区间按来源孔板整簇重抽样，保留视野配对。各孔板视野数为 {counts}。区间限于这个数据集和固定权重。')}</p>
<p class="work-links"><a href="field-results.csv">{tr("Field results CSV","逐视野结果 CSV")}</a><a href="report.json">{tr("Exact results and input hashes","结果与输入哈希")}</a><a href="{SOURCE}">BBBC039v1 · CC0</a><a href="{CODE}">{tr("Protocol and commands","协议与复跑命令")}</a></p></div></section>
</main></body></html>'''


def build(source,synthetic,out):
    out.mkdir(parents=True,exist_ok=True)
    report=json.loads((source/"report.json").read_text(encoding="utf-8"))
    with (source/"field-results.csv").open(encoding="utf-8",newline="") as handle:
        rows=list(csv.DictReader(handle))
    fields={row["field"] for row in rows}
    observed={(row["field"],row["scale"],row["method"]) for row in rows}
    expected={(field,str(scale),method) for field in fields
              for scale in report["scales"] for method in NAMES}
    if len(fields)!=report["n"] or len(rows)!=len(observed) or observed!=expected:
        raise ValueError("Field comparisons must have one result per field, scale and method")
    paired_plot(rows,report,out)
    for name in report["examples"]:
        overlay(source/f"{name}.npz",out/f"{name}.png")
    synthetic_summary=comparison(synthetic)
    report["synthetic_reanalysis"]=synthetic_summary
    (out/"report.json").write_bytes((json.dumps(report,sort_keys=True,indent=2)+"\n").encode())
    (out/"index.html").write_bytes((html(report,synthetic_summary)+"\n").encode())
    shutil.copyfile(source/"field-results.csv",out/"field-results.csv")
    for name in ("external.css","external.js"):
        shutil.copyfile(Path(__file__).with_name(name),out/name)


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    for name in ("source","synthetic","out"):
        parser.add_argument("--"+name,type=Path,required=True)
    args=parser.parse_args()
    build(args.source,args.synthetic,args.out)
