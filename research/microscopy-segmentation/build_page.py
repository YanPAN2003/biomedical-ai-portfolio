"""Publish auditable plots, failure overlays and the technical portfolio page."""
import argparse
import csv
import json
from html import escape
from pathlib import Path
import shutil

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

LABELS={"clean":"常规","blur":"重度模糊","noise":"高噪声","combined":"联合退化"}
EN={"clean":"Clean","blur":"Blur","noise":"Noise","combined":"Combined"}
REPOSITORY="https://github.com/YanPAN2003/biomedical-ai-portfolio/tree/main/research/microscopy-segmentation"


def rows(path):
    with path.open(encoding="utf-8",newline="") as stream:
        return list(csv.DictReader(stream))


def table(headers,records):
    def cells(items,tag):
        return "".join(f"<{tag}>{escape(str(item))}</{tag}>" for item in items)
    return ('<div class="table-scroll" tabindex="0"><table><thead><tr>'+cells(headers,"th")+"</tr></thead><tbody>"
            +"".join("<tr>"+cells(row,"td")+"</tr>" for row in records)+"</tbody></table></div>")


def plot_summary(summary,training,run,out):
    plt.rcParams.update({"font.family":"DejaVu Sans","font.size":10,"axes.spines.top":False,"axes.spines.right":False})
    fig,axis=plt.subplots(1,3,figsize=(13,4.1),layout="constrained",facecolor="#eff5fa")
    for ax in axis:
        ax.set_facecolor("#f9fbfd")
        ax.grid(axis="y",alpha=.30)
    pos=np.arange(len(summary))
    a,b="#ab7040","#11648c"
    axis[0].bar(pos-.17,[float(row["otsu_dice"]) for row in summary],.34,label="Validation-tuned Otsu",color=a)
    axis[0].bar(pos+.17,[float(row["unet_dice"]) for row in summary],.34,label="Tiny U-Net",color=b)
    axis[0].set(xticks=pos,xticklabels=[EN[row["condition"]] for row in summary],ylim=(0,1.02),
                ylabel="Mean Dice", title="A   Held-out image conditions")
    axis[0].legend(loc="lower left",fontsize=8)
    diff=np.array([float(row["paired_delta"]) for row in summary])
    lo=np.array([float(row["ci_low"]) for row in summary])
    hi=np.array([float(row["ci_high"]) for row in summary])
    axis[1].errorbar(pos,diff,yerr=[diff-lo,hi-diff],fmt="o",capsize=4,color=b)
    axis[1].axhline(0,color="#476078",lw=1)
    axis[1].set(xticks=pos,xticklabels=[EN[row["condition"]] for row in summary],ylabel="U-Net minus Otsu",title="B   Paired Dice difference with 95% CI")
    axis[2].plot([int(row["epoch"]) for row in training],[float(row["validation_dice"]) for row in training],
                 marker="o",ms=4,color=b,label="Validation Dice")
    axis[2].axvline(run["best_epoch"],ls="--",color=a,label=f"Chosen epoch {run['best_epoch']}")
    axis[2].set(xlabel="Epoch",ylabel="Validation Dice",title="C   Checkpoint selection")
    axis[2].legend(loc="lower right",fontsize=8)
    fig.suptitle("Synthetic microscopy segmentation | accuracy, paired uncertainty and training",fontsize=15,fontweight="bold")
    fig.savefig(out/"segmentation-evidence.png",dpi=170)
    plt.close(fig)


def panel(image, truth, prediction):
    rgb=np.repeat((image/255.)[:,:,None],3,axis=2)
    for selection,color in ((truth & ~prediction,[1,.48,.41]),(prediction & ~truth,[.35,.76,1]),
                            (truth & prediction,[.46,.84,.59])):
        rgb[selection]=.46*rgb[selection]+.54*np.array(color)
    return rgb


def export_examples(path,out):
    examples={}
    with np.load(path,allow_pickle=False) as data:
        for key in LABELS:
            image,truth,a,b=(data[f"{key}_{field}"] for field in ("image","truth","otsu","unet"))
            a_score,b_score=(float(data[f"{key}_{field}"]) for field in ("otsu_dice","unet_dice"))
            group=int(data[f"{key}_group"])
            fig,axis=plt.subplots(1,4,figsize=(10,2.65),layout="constrained",facecolor="#eff5fa")
            items=((image,"Observed"),(truth,"Ground truth"),(panel(image,truth,a),f"Otsu · {a_score:.3f}"),
                   (panel(image,truth,b),f"U-Net · {b_score:.3f}"))
            for ax,(item,title) in zip(axis,items):
                ax.imshow(item,cmap="gray",vmin=0,vmax=255 if title=="Observed" else 1,interpolation="nearest")
                ax.set_title(title)
                ax.axis("off")
            fig.suptitle(f"{EN[key]} · group {group} · lowest U-Net Dice in this condition",fontweight="bold")
            name=f"failure-{key}.png"
            fig.savefig(out/name,dpi=160)
            plt.close(fig)
            examples[key]={"image":name,"group":group,"otsu_dice":a_score,"unet_dice":b_score,"label":LABELS[key]}
    return examples


def build(results,out):
    out.mkdir(parents=True,exist_ok=True)
    score,training=rows(results/"summary.csv"),rows(results/"training.csv")
    run=json.loads((results/"run.json").read_text(encoding="utf-8"))
    aux=rows(results/"second_seed.csv")
    second={row["condition"]:row["unet_dice"] for row in aux}
    plot_summary(score,training,run,out)
    examples=export_examples(results/"examples.npz",out)
    vals={row["condition"]:row for row in score}
    clean,combined=vals["clean"],vals["combined"]
    fmt=lambda v:f"{float(v):.3f}"
    compare=table(["条件","对象组","Otsu Dice","U-Net Dice","配对差 (95% CI)","U-Net Dice < 0.70","复核种子 Dice"],
        [(LABELS[row["condition"]],row["n_groups"],fmt(row["otsu_dice"]),fmt(row["unet_dice"]),
          f'{fmt(row["paired_delta"])} [{fmt(row["ci_low"])}, {fmt(row["ci_high"])}]',row["unet_below_0_70"],
          fmt(second[row["condition"]])) for row in score])
    latencies=table(["方法","线程","P50 (ms)","P95 (ms)"],
        [(k,run["threads"] if k=="unet" else run["opencv_threads"],f'{v["p50_ms"]:.3f}',f'{v["p95_ms"]:.3f}') for k,v in run["latency"].items()])
    for name in ("summary.csv","paired_test.csv","training.csv","run.json","second_seed.csv"):
        shutil.copyfile(results/name,out/name)
    data=json.dumps(examples,ensure_ascii=False,separators=(",",":"))
    body=f'''<!doctype html>
<html lang="zh-Hans"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>合成显微图像分割｜潘彦</title><link rel="stylesheet" href="../../locale.css"><script src="../../locale.js" defer></script><link rel="stylesheet" href="../../style.css">
<style>.condition-buttons{{display:flex;gap:7px;flex-wrap:wrap;margin:10px 0}}.condition-buttons button{{background:var(--panel);border:1px solid var(--accent);color:var(--accent);padding:6px 10px;min-height:40px}}.condition-buttons [aria-pressed=true]{{background:var(--accent);color:white}}.method-note{{font-size:13px;color:var(--muted)}}.example-view{{margin:10px 0}}.example-view img{{border:1px solid var(--rule);display:block;width:100%}}</style>
<script src="cases.js" defer></script></head>
<body><a class="skip" href="#main">跳至正文</a><header class="mast wrap"><a class="wordmark" href="../../">潘彦 <span>YAN PAN</span></a>
<nav aria-label="主导航"><a href="../">作品索引</a><a href="{REPOSITORY}">GitHub 代码 ↗</a></nav></header>
<main class="wrap work-article" id="main">
<header class="work-heading report-heading"><p class="eyebrow">02 / 医学图像算法 · 合成数据训练</p><h1>合成显微图像分割</h1>
<p class="abstract">从零训练轻量 U-Net，与 OpenCV 阈值基线在同一批图像上比较。U-Net 的常规与联合退化 Dice 分别为 {fmt(clean["unet_dice"])} 和 {fmt(combined["unet_dice"])}。</p></header>
<div class="report-layout">
<aside class="report-nav"><nav aria-label="报告目录"><a href="#design">实验设计</a><a href="#results">模型评估</a><a href="#failures">失败图例</a><a href="#api">CPU 推理与接口</a><a href="#reproduce">复跑</a></nav></aside>
<div class="report-body">
<section class="report-section" id="design"><h2>实验设计</h2>
<p>生成 64 × 64 合成显微视野。前景是有已知掩膜的椭圆状对象，背景含光照梯度、散焦和亮斑。划分 360 个训练组、72 个验证组、80 个测试组，各组的几何对象互不重叠。</p>
<p>在验证集选择 U-Net 的 checkpoint 和二值化阈值，同时给基线选择平滑、局部背景校正和形态学设置。测试组的同一形态分别施加常规、重度模糊、高噪声和联合退化。重度条件超出训练噪声及模糊范围。</p>
<p class="method-note">本轮是二值前景分割。训练采用 BCE 与 soft Dice 的组合损失。测试汇报每张图像 Dice 的均值，配对差的区间按视野组重抽样。</p></section>
<section class="report-section" id="results"><h2>模型评估</h2>
<figure class="work-figure"><a href="segmentation-evidence.png"><img src="segmentation-evidence.png" alt="四种测试条件的 Dice 与配对区间，以及验证集训练曲线"></a><figcaption>训练过程仅用验证集选择模型。测试分数使用留出的 80 个组。区间只反映测试组抽样变化。</figcaption></figure>
{compare}
<p><strong>联合退化是主要失效条件。</strong> 主训练种子有 {combined["unet_below_0_70"]} / {combined["n_groups"]} 个测试视野的 Dice 低于 0.70，并有 {combined["unet_under_baseline"]} 个视野落后于 Otsu。第二训练种子的联合退化 Dice 为 {fmt(second["combined"])}。两次训练都出现退化，具体幅度存在种子差异。</p>
<p class="work-links"><a href="paired_test.csv">逐组配对数据 CSV</a><a href="training.csv">逐轮训练日志</a><a href="second_seed.csv">第二训练种子</a></p></section>
<section class="report-section" id="failures"><h2>失败图例</h2><p>每个条件展示该条件下 U-Net Dice 最低的测试组。绿色为共同前景，蓝色为误检，暖红色为漏检。</p>
<div class="condition-buttons" role="group" aria-label="成像条件">
{"".join(f'<button type="button" data-example="{key}" aria-pressed="{str(key=="combined").lower()}">{value}</button>' for key,value in LABELS.items())}
</div>
<figure class="example-view"><img id="example" src="failure-combined.png" alt="联合退化下的测试图、真值及两种预测误差"><figcaption id="case-label" aria-live="polite"></figcaption></figure></section>
<section class="report-section" id="api"><h2>CPU 推理与接口</h2>
<p>在 Windows CPU 上预热 12 次，再计时 160 次单图预测。时间计入数组转换和掩膜输出，排除模型加载、HTTP 及网络耗时。结果随硬件和线程变化。</p>
{latencies}
<p>FastAPI 本地端点返回尺寸、阈值、前景数和掩膜。测试逐像素核对 HTTP 结果与直接推理一致，并确认错误形状及超范围像素会被拒绝。</p>
<p class="work-links"><a href="run.json">运行参数、版本与计时</a><a href="{REPOSITORY}/api.py">查看推理接口</a><a href="{REPOSITORY}/test_pipeline.py">查看测试</a></p></section>
<section class="report-section" id="reproduce"><h2>复跑与适用范围</h2>
<p>Python 3.12，CPU 即可。GitHub 提供生成器、模型权重、训练与评估脚本。图像为程序生成，用来验证训练、评估和部署工程。结果不能外推到真实患者或显微镜图像。</p>
<pre><code>python -m unittest -v
python train.py --epochs 12 --seed 42 --threads 4
python -m uvicorn api:app --host 127.0.0.1 --port 8000</code></pre>
<p class="work-links"><a href="{REPOSITORY}">代码、权重、安装与复跑说明 ↗</a><a href="summary.csv">汇总指标 CSV</a></p></section>
</div></div></main><script id="cases" type="application/json">{data}</script></body></html>
'''
    (out/"index.html").write_bytes(body.encode())


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--results",type=Path,default=Path("results"))
    p.add_argument("--out",type=Path,required=True)
    a=p.parse_args()
    build(a.results,a.out)
