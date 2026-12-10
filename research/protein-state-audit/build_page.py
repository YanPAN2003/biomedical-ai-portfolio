"""Build a compact public technical report; all shown metrics come from CSV."""
import argparse
import csv
from html import escape
import json
from pathlib import Path
import shutil

REPO="https://github.com/YanPAN2003/biomedical-ai-portfolio/tree/main/research/protein-state-audit"


def rows(path):
    with path.open(encoding="utf-8",newline="") as handle:
        return list(csv.DictReader(handle))


def table(headers,values):
    cells=lambda xs,tag:"".join(f"<{tag}>{escape(str(x))}</{tag}>" for x in xs)
    return ('<div class="table-scroll" tabindex="0"><table><thead><tr>'+cells(headers,"th")+
            "</tr></thead><tbody>"+"".join("<tr>"+cells(row,"td")+"</tr>" for row in values)+"</tbody></table></div>")


def build(results,out):
    out.mkdir(parents=True,exist_ok=True)
    stat=rows(results/"state_scores.csv")
    sweep=rows(results/"sensitivity.csv")
    meta=json.loads((results/"method.json").read_text(encoding="utf-8"))
    target=next(x for x in stat if x["pdb"]=="6T3A")
    num=lambda x:f"{float(x):.3f}"
    labels={"Off-like":"偏暗","On-like":"偏亮","Abstain":"不判定"}
    metrics=table(["结构 / 构象","沉积占有率","Cα 暗 / 亮 RMSD (Å)","发色团 轴 / 残差",
                   "口袋 轴 / 残差","双证据"],
        [(r["pdb"]+" / "+r["alt"], f"{float(r['chromophore_model_occupancy']):.0%}",
          num(r["ca_rmsd_off"])+" / "+num(r["ca_rmsd_on"]),
          num(r["core_axis"])+" / "+num(r["core_residual"]),
          num(r["shell_axis"])+" / "+num(r["shell_residual"]),labels[r["dual_call"]]) for r in stat])
    sensitivity=table(["端态边界","残差上限","端态匹配 / 3","端态不判定","10 ns","低占有率不判定 / 3"],
        [(r["edge"],r["ceiling"],r["transfer_correct"],r["transfer_abstained"],labels[r["intermediate_call"]],
          r["minor_conformers_abstained"]) for r in sweep])
    for name in ("state_evidence.png","state_scores.csv","sensitivity.csv","three_d.json","method.json"):
        shutil.copyfile(results/name,out/name)
    page=f'''<!doctype html>
<html lang="zh-Hans">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>rsEGFP2 多构象验收 · 潘彦</title><link rel="stylesheet" href="../../locale.css"><script src="../../locale.js" defer></script>
<link rel="stylesheet" href="../../style.css"><link rel="stylesheet" href="state.css"><script src="state.js" defer></script></head>
<body><header class="mast wrap"><a class="wordmark" href="../../">潘彦 <span>YAN PAN</span></a>
<nav aria-label="主导航"><a href="../">作品索引</a><a href="../protein-audit/">结构验收</a><a href="{REPO}">GitHub</a></nav></header>
<main class="wrap work-article">
<header class="work-heading report-heading"><p class="eyebrow">计算生物 / 公开时分辨结构研究</p><h1>rsEGFP2 构象验收</h1>
<p class="abstract">10 ns 时点的全局结构与发色团都更接近亮态，蛋白口袋却保留不同的几何特征。双证据规则因此保留「不判定」。</p></header>
<section class="state-layout" aria-labelledby="scene-title">
<div class="scene"><div class="scene-header"><h2 id="scene-title">三维构象叠加</h2><label>视野 <select id="focus"><option value="whole">全蛋白</option><option value="pocket">发色团局部</option></select></label></div>
<canvas id="scene" role="img" aria-label="暗态主链和不同时间或状态的发色团原子位置" tabindex="0"></canvas>
<div class="scene-controls"><label>选择叠加 <select id="overlay-state"><option>6T3A · 10 ns</option><option>5DTX · 亮态锚点</option><option>5O89 · SFX 亮态</option><option>5O8A · SFX 暗态</option><option>6T39 · SFX 主暗态</option></select></label>
<label>旋转 <input id="yaw" type="range" min="-180" max="180" value="28"></label>
<label>俯仰 <input id="pitch" type="range" min="-85" max="85" value="-12"></label></div>
<p id="scene-status">浅灰为暗态 Cα 主链，冷蓝为暗态发色团，橙点为所选发色团。每个点为一个重原子，结构按共同 Cα 位点叠合。</p></div>
<div class="state-metrics"><p class="eyebrow">6T3A / 10 ns 中间结构</p><dl>
<div><dt>全链 Cα 最近端态</dt><dd>亮态</dd></div>
<div><dt>发色团轴（暗 0 → 亮 1）</dt><dd>{num(target["core_axis"])}</dd></div>
<div><dt>口袋轴（暗 0 → 亮 1）</dt><dd>{num(target["shell_axis"])}</dd></div>
<div><dt>双证据判定</dt><dd>不判定</dd></div></dl>
<a href="#evidence">查看证据图与逐项数据 ↓</a></div>
</section>
<div class="report-layout">
<aside class="report-nav"><nav aria-label="报告目录"><a href="#question">研究问题</a><a href="#method">方法</a><a href="#evidence">结果</a><a href="#limits">局限</a><a href="#reproduce">复跑</a></nav></aside>
<div class="report-body">
<section class="report-section" id="question"><h2>研究问题</h2><p>两组亮暗锚点间的公共 Cα RMSD 只有 {meta["ca_anchor_rmsd"]:.3f} Å。在这个尺度下，最近端态的全局比较是否会把真实中间态强行归类？</p>
<p>用 <a href="https://www.rcsb.org/structure/5DTY">5DTY</a> 和 <a href="https://www.rcsb.org/structure/5DTX">5DTX</a> 固定暗、亮两端。用不同 SFX 数据组里的已知端态做转移核对，并用 <a href="https://www.rcsb.org/structure/6T3A">6T3A</a> 的 10 ns 差分精修中间结构和三个低占有率构象做挑战。文献已经描述了中间态。本项目对齐参照并量化了验收规则的表现。</p></section>
<section class="report-section" id="method"><h2>方法</h2><p>固定 {meta["anchor_positions"]} 个公共 Cα。构象按沉积文件的替代标识分开，使用共同位置及同名原子。在两锚点共同定义的近邻壳层中计算 {meta["shell_pairs"]} 个口袋距离，同时用 {meta["core_pairs"]} 个发色团内距离构造另一条轴。两个读数和垂轴残差在相应特征空间里归一化。</p>
<p>轴值接近哪个端点是一项条件，残差小于阈值是另一项。只有两路都接近同一端点（≤0.25 或 ≥0.75）并且各自残差 ≤0.50 才输出端态。轴值允许超出 0–1，表示沿锚点方向外推。</p></section>
<section class="report-section" id="evidence"><h2>结果与证据</h2>
<figure class="work-figure"><a href="state_evidence.png"><img src="state_evidence.png" alt="全局 Cα 判定与发色团、口袋双轴对照，6T3A 的两路结果分离"></a>
<figcaption>左图正值表示更接近亮态，右图圆点是发色团，方点是蛋白口袋。色带指端态轴区间。垂轴残差和最终判定见下表。</figcaption></figure>
{metrics}<p class="work-links"><a href="state_scores.csv" download>逐结构 CSV</a><a href="method.json">距离对、范围与哈希</a></p>
<h3>阈值敏感性</h3><p>默认阈值与 3 条有标签的 SFX 端态一致。九组阈值都保留 10 ns 不判定。端态匹配数和次要构象的拒判数会随阈值改变。</p>
<details><summary>展开九组阈值结果</summary>{sensitivity}</details>
<p class="work-links"><a href="sensitivity.csv" download>阈值扫查 CSV</a></p></section>
<section class="report-section" id="limits"><h2>局限</h2><p>同一晶体中不同占有率的模型彼此相关，且部分 SFX 结构用早期端态启动精修。该比较没有用于估计对新蛋白的正确率。坐标轴与光谱或亮度之间没有在本项目里做校准。6T3A 是作者报道的差分精修结构，表中其原子占有率是模型字段，与实验中间态比例的解释不同。</p>
<p class="work-links"><a href="https://doi.org/10.1038/s41467-020-14537-0">原始时分辨研究</a><a href="https://www.wwpdb.org/about/usage-policies">wwPDB CC0 数据许可</a></p></section>
<section class="report-section" id="reproduce"><h2>复跑</h2><pre><code>python -m unittest -v
python state_audit.py
python plot_state.py</code></pre>
<p class="work-links"><a href="{REPO}">GitHub 冻结输入、完整源码及复跑说明</a><a href="{REPO}/test_state_audit.py">测试断言</a></p></section>
</div></div></main></body></html>
'''
    (out/"index.html").write_bytes(page.encode())


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--results",type=Path,default=Path("results"))
    parser.add_argument("--out",type=Path,required=True)
    args=parser.parse_args()
    build(args.results,args.out)
