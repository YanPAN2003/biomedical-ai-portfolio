"""Render study-level fluorescent structure results for the public portfolio."""
import argparse
import json
import shutil
from html import escape
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
from matplotlib import pyplot as plt
import numpy as np

ROOT = "https://github.com/YanPAN2003/biomedical-ai-portfolio/tree/main/research/protein-multireference"


def table(header, rows):
    head = "".join(f"<th>{escape(str(h))}</th>" for h in header)
    body = "".join("<tr>" + "".join(f"<td>{escape(str(cell))}</td>" for cell in row) + "</tr>" for row in rows)
    return f'<div class="table-scroll" tabindex="0"><table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table></div>'


def chart(data, out):
    base = data["prediction"]
    states = [row for fold in data["state"] for row in fold["rows"] if row["thresholds"]]
    fig, ax = plt.subplots(1, 2, figsize=(11.1, 4.25), layout="constrained")
    fig.patch.set_facecolor("#f5f7fb")
    for axis in ax:
        axis.spines[["top", "right"]].set_visible(False)
        axis.grid(alpha=.18)
        axis.set_axisbelow(True)
    for fold in base:
        ax[0].plot([v["cutoff_a"] for v in fold["thresholds"]],
                   [v["changed"] for v in fold["thresholds"]], "o-", label=fold["held_pdb"])
    ax[0].set(title="A  Reference sensitivity", xlabel="Local residual cutoff (Å)",
              ylabel="Flagged sites changed versus the other study")
    ax[0].legend(frameon=False, ncols=2)
    y = np.arange(len(states))
    ax[1].scatter([row["core"][0] for row in states], y, color="#17748b", marker="o", label="Core")
    ax[1].scatter([row["shell"][0] for row in states], y, color="#9270ac", marker="D", label="Shell")
    ax[1].axvspan(.25, .75, color="#dbe4ef", alpha=.55, label="Intermediate axis range")
    ax[1].set(title="B  Study-held-out state evidence", xlabel="Anchor-axis position, dark 0 to bright 1")
    ax[1].set_yticks(y, [f'{row["pdb"]}/{row["alt"]}' for row in states])
    ax[1].invert_yaxis()
    ax[1].legend(frameon=False, fontsize=8, loc="best")
    fig.suptitle("Fluorescent proteins | archived experimental references", fontsize=14, x=.01, ha="left")
    fig.savefig(out / "reference-evidence.png", dpi=165, metadata={"Software": "Matplotlib"})
    plt.close(fig)


def demo_guide(viewer):
    """Place the two fitted predictions in one camera frame for visual comparison."""
    first, second = (next(m for m in viewer if m["pdb"] == pdb and m["chain"] == "A/A")
                     for pdb in ("1GFL", "1W7S"))
    maps = [{position:i for i,position in enumerate(model["positions"])} for model in (first,second)]
    shared = sorted(maps[0].keys() & maps[1].keys())
    target,moving = (np.array([model["prediction"][indices[p]] for p in shared])
                     for model,indices in zip((first,second),maps))
    a,b = target.mean(axis=0),moving.mean(axis=0)
    u,_,vt = np.linalg.svd((moving-b).T @ (target-a))
    handedness = np.linalg.det(u @ vt)
    rotation = u @ np.diag([1,1,handedness]) @ vt
    translation = a-b @ rotation
    return {"position":158,"references":[first["label"],second["label"]],
            "rotation":rotation.tolist(),"translation":translation.tolist()}


def build(results, out):
    data = json.loads((results / "folds.json").read_text(encoding="utf-8"))
    out.mkdir(parents=True, exist_ok=True)
    chart(data, out)
    for name in ("folds.json", "viewer-data.json"):
        shutil.copyfile(results / name, out / name)
    guide = demo_guide(json.loads((results/"viewer-data.json").read_text(encoding="utf-8")))
    (out/"guide-data.json").write_text(json.dumps(guide,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    display = {"P42212": "GFP", "Q9U6Y8": "DsRed"}
    states = {"Off-like": "暗态样", "On-like": "亮态样", "Abstain": "无法区分"}
    reported = {"Off": "暗态", "On": "亮态", "Minor conformer": "低占有率构象",
                "10 ns intermediate": "10 ns 中间态"}
    static = [(display[r["accession"]], r["held_pdb"], ", ".join(r["source_pdbs"]), len(r["held_chains"]),
               r["paired_positions"], f'{r["chain_median_rmsd_a"]:.3f}', *(v["changed"] for v in r["thresholds"]))
              for r in data["prediction"]]
    rows = [(f'{r["pdb"]}/{r["alt"]}', reported[r["reported"]], "/".join(k[0] for k in study_keys(study)),
             states.get(r.get("ca_nearest"), "缺覆盖"), states[r["call"]],
             sum(v["call"] == "Abstain" for v in r["thresholds"]))
            for study in data["state"] for r in study["rows"]]
    challenge = next(r for study in data["state"] for r in study["rows"] if r["pdb"] == "6T3A")
    decline = sum(v["call"] == "Abstain" for v in challenge["thresholds"])
    earlier = data["supplemental"][0]
    text = f'''<!doctype html><html lang="zh-Hans"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>荧光蛋白三维结构的多参考验证｜潘彦</title><link rel="stylesheet" href="../../locale.css"><script src="../../locale.js" defer></script><link rel="stylesheet" href="../../style.css"><script src="../protein-audit/embed.js" defer></script></head>
<body><a class="skip" href="#main">跳至正文</a><header class="mast wrap"><a class="wordmark" href="../../">潘彦 <span>YAN PAN</span></a>
<nav aria-label="主导航"><a href="../">作品索引</a><a href="{ROOT}">GitHub 代码 ↗</a></nav></header>
<main class="wrap work-article" id="main"><header class="work-heading report-heading">
<p class="eyebrow">01 / 结构生物信息 · 公开数据复核</p><h1>荧光蛋白三维结构的多参考验证</h1>
<p class="abstract">先看荧光蛋白整体叠加，再切换两条实验链，看看同一个残基的偏差会不会改变。</p></header>
<section id="viewer" aria-label="三维检查">
<div class="hero-structure"><iframe data-structure-viewer src="../protein-audit/viewer.html?mode=multi-reference&amp;guide=1" title="荧光蛋白多参考旋转、残基选择及残差"></iframe></div>
</section>
<div class="report-layout"><aside class="report-nav"><nav aria-label="报告目录"><a href="#problem">问题</a><a href="#viewer">三维对照</a><a href="#results">结果</a><a href="#reproduce">复跑</a></nav></aside><div class="report-body">
<section class="report-section" id="problem"><h2>问题</h2><p>换一个晶体参考，模型上超出局部误差阈值的位置会改变多少？跨实验资料判断构象时，整体最近的端态与局部证据能否一致？</p>
<p>选择实验参考后，三维叠加和逐残基残差会同步更新。两个参考共享所选残基时，切换后保留该位置。直接点击轨迹或残差图也能定位。</p>
<p>固定预测来自 AlphaFold DB。每折以同一蛋白的其他研究定义可比位置，用所有被比较链均有坐标的交集做配对，保留覆盖信息。以链内逐位计算、条目内取中位汇报，同一论文的链共用一个研究单位。</p>
<p>构象部分按论文 DOI 将每项实验研究整组留出，端态锚点只能来自另一研究。分别比较两种局部几何投影，意见冲突或偏离端态规则时保留不判定。替代构象与所属条目同组。</p></section>
<section id="results" class="report-section"><h2>结果</h2><figure class="work-figure"><a href="reference-evidence.png"><img src="reference-evidence.png" alt="不同研究参考导致的阈值标记变化，以及 rsEGFP2 留出研究的两路几何投影"></a>
<figcaption>面板 A 显示切换研究参考后被阈值重新标记的残基数。面板 B 显示两路局部投影，判定还需要满足垂轴残差门槛。</figcaption></figure>
<h3>固定预测与实验参考</h3>
{table(("蛋白","留出研究条目","参照条目","链数","共同位点","链中位 RMSD · Å","0.75 Å 改变","1.00 Å 改变","1.25 Å 改变"),static)}
<p>1 Å 阈值下，GFP 两个研究的标记位点有 3 处差异，DsRed 有 1 处差异。9PQC 作为附加参考独立列示，其 {earlier["paired_positions"]} 个共同位点上的链中位 RMSD 为 {earlier["chain_median_rmsd_a"]:.3f} Å。当前归档未给出 9PQC 的主发表 DOI，因此主要比较的独立研究计数不包含此条目。</p>
<h3>整组留出的构象判定</h3>
{table(("结构","已报道状态","跨研究端态锚点","全局最近端态","双证据默认判定","九组阈值中的不判定数"),rows)}
<p>6T3A 的整体几何更靠近亮态，双证据规则在 {decline} / 9 组门槛下保留不判定。换用另一研究的端态锚点后，已报道亮态的 5DTX 也出现不判定。这里复核的是有限公开结构的几何一致性，部分沉积模型沿用了早期结构精修。</p>
<p class="work-links"><a href="folds.json">全部逐组数据与阈值</a><a href="../protein-audit/">第一项原报告</a><a href="../protein-state/">第二项原报告</a></p></section>
<section class="report-section" id="reproduce"><h2>复跑与数据许可</h2><p>仓库附公开输入快照、实验 DOI、许可、数值校验与失败测试。实验快照遵循 wwPDB CC0 1.0。固定预测遵循 AlphaFold DB CC BY 4.0。</p>
<p class="work-links"><a href="{ROOT}">代码与复跑说明 ↗</a><a href="https://www.wwpdb.org/about/usage-policies">wwPDB 条款</a><a href="https://alphafold.ebi.ac.uk/download">AlphaFold DB 条款</a></p></section>
</div></div></main></body></html>'''
    (out / "index.html").write_bytes((text + "\n").encode())


def study_keys(study):
    return study["off_anchor"], study["on_anchor"]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--results", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    build(args.results, args.out)
