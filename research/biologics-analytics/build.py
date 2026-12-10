"""Publish scientific figures and localized interactive reports."""
import argparse
import json
import shutil
from html import escape
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

from benchmark import CASES, save
from sec_stress import save as save_challenge

ROOT = "https://github.com/YanPAN2003/biomedical-ai-portfolio/tree/main/research/biologics-analytics"
CASES_COPY = {
    "intact-mass": {
        "title": ["Intact Mass Review", "完整蛋白质谱证据复核"],
        "field": ["Analytical characterization / Simulated spectra", "分析表征 / 合成质谱"],
        "question": ["Can a single spectral peak support an intact-mass assignment?", "一个质谱峰能否支持完整质量归属？"],
        "controls": [
            ("calibrated", "After calibration", "校准后"), ("raw", "Before calibration", "校准前"),
        ],
        "selector": ["Candidate mass", "候选质量"],
        "methods": [
            ["Generate centroid peaks for two fictitious neutral masses, four decoys and background peaks. The input is a candidate list, so this is a targeted check and does not infer unknown masses.",
             "生成两个虚构中性质量、四个诱饵候选和背景峰的质心数据。输入已经给出候选质量，因此本实验属于定向复核。"],
            ["Estimate a shared ppm offset from three lock masses. Compare measured and predicted m/z at charges 10–16 with a ±7 ppm window. Accept a candidate only when at least three consecutive charge states match.",
             "由三个参考质量估计共享 ppm 偏移。检查 10–16 价电荷状态，对照实测与理论 m/z，容许误差为 ±7 ppm。至少连续三个电荷状态匹配才接受候选。"],
            ["Adjacent charge support is stronger evidence than an isolated peak in this fixture. Intact mass establishes mass consistency. It cannot localize a change or prove chemical identity.",
             "在本数据中，连续电荷态提供比单峰更强的支持。完整质量用于核对质量一致性，化学身份与变化位点仍需独立证据。"],
        ],
    },
    "sensorgram-review": {
        "title": ["Binding Sensorgram Review", "结合传感曲线的模型复核"],
        "field": ["Biophysical assay analysis / Simulated SPR", "生物物理分析 / 合成 SPR"],
        "question": ["When should a plausible affinity estimate be withheld?", "看似合理的亲和力何时应暂缓报告？"],
        "controls": [("reference", "Single-site reference", "单位点参考"), ("distorted", "Mixed-response stress", "混合响应压力对照")],
        "selector": ["Concentration", "浓度"],
        "methods": [
            ["Generate five concentration traces for a single-site reference and a stress case with an added slowly decaying component. The second component is imposed by simulation and is not a physical diagnosis.",
             "为单位点参考与叠加慢衰减组分的压力案例分别生成五组浓度曲线。第二组分由模拟设定，无法据此判断真实实验中的物理成因。"],
            ["Fit a shared association rate, dissociation rate and capacity on four concentrations. Predict 16 nM without refitting. Inspect the residual trace and compare prediction error with the reference.",
             "在四组浓度上联合估计结合速率、解离速率与容量。直接预测留出的 16 nM 数据，检查残差形状并与参考误差比较。"],
            ["The fitted affinity under model misspecification is an apparent number. The simulation tests a review workflow, and does not establish affinity for any actual molecule.",
             "模型设定失配时，拟合只给出表观亲和力。本案例验证复核流程，真实分子的亲和力需用独立实验确定。"],
        ],
    },
    "sec-stability": {
        "title": ["SEC Stability Comparability", "SEC 稳定性与可比性复核"],
        "field": ["Biologics analytical development / Simulated chromatography", "生物制品分析开发 / 合成色谱"],
        "question": ["Can retention drift hide a growing early-eluting peak?", "保留时间漂移会掩盖早洗脱峰增长吗？"],
        "controls": [("shift", "Shift-only control", "仅漂移对照"), ("increase", "Shift + peak growth", "漂移并伴有峰增长")],
        "selector": ["Paired lot", "配对批次"],
        "methods": [
            ["Simulate two arms of 12 lots over five weekly timepoints. Both arms shift in retention time. Only one has a growing early peak. The generator fixes the peak shapes and imposes the drift.",
             "模拟两组各 12 批样本，在五个周时间点测量。两组均出现保留时间漂移，仅一组的早洗脱峰增长。峰形和漂移由生成器设定。"],
            ["Fit a baseline from off-peak windows, then compare fixed integration windows with windows shifted using the monomer apex. Bootstrap the paired end-minus-start changes by lot.",
             "先用峰外窗口估计基线，再对比固定积分窗与按单体峰顶移动后的积分窗。按批次对末期减初期的配对变化做自助重抽样。"],
            ["The readout is early-peak area fraction in a simulated method. Orthogonal evidence would be needed to identify real species. It supplies neither a shelf-life claim nor an acceptance specification.",
             "读数是合成方法下的早峰面积比例。实际组分鉴别需正交证据；该实验的范围是验证分析流程。"],
        ],
    },
}

def bilingual(en, zh):
    return f'<span class="bio-en" lang="en">{escape(en)}</span><span class="bio-zh" lang="zh-Hans">{escape(zh)}</span>'


def pair(slug, report):
    if slug == "intact-mass":
        return (f'{report["ppm"]:.2f} ppm',
                f'{len(report["accepted"])}/2', f'{report["single_false"]}')
    if slug == "sensorgram-review":
        return (f'{report["surfaces"]["reference"]["rmse"]:.3f} RU',
                f'{report["surfaces"]["distorted"]["rmse"]:.3f} RU',
                f'{report["surfaces"]["distorted"]["apparent_kd"]:.3f} nM')
    row = report["deltas"]["increase"]
    return (f'{row["fixed"]["mean"]:+.3f} pp', f'{row["aligned"]["mean"]:+.3f} pp',
            f'{report["deltas"]["shift"]["aligned"]["mean"]:+.3f} pp')


METRICS = {
    "intact-mass": [("Estimated m/z offset", "估计 m/z 轴偏移"), ("True candidates retained", "保留的真实候选"),
                    ("Decoys with a single hit or more", "出现至少一个峰匹配的诱饵")],
    "sensorgram-review": [("Reference holdout RMSE", "参考留出 RMSE"), ("Stress holdout RMSE", "压力场景留出 RMSE"),
                         ("Stress apparent affinity Kᴅ", "压力场景表观 Kᴅ")],
    "sec-stability": [("Peak growth arm / fixed windows", "峰增长组 / 固定积分窗"),
                      ("Peak growth arm / aligned windows", "峰增长组 / 对齐积分窗"),
                      ("Shift-only arm / aligned windows", "仅漂移组 / 对齐积分窗")],
}

def figure(slug, r, path):
    fig, (a,b) = plt.subplots(1,2,figsize=(9.6,3.2),layout="constrained",facecolor="#edf3f9")
    for ax in (a,b):
        ax.spines[["top","right"]].set_visible(False)
        ax.grid(alpha=.19)
        ax.set_axisbelow(True)
    blue, teal, rust = "#315f9c", "#007d77", "#a34b2b"
    if slug == "intact-mass":
        peaks=np.array(r["peaks"])
        a.vlines(peaks[:,0],0,peaks[:,1],color=blue,lw=.8)
        a.set(xlabel="Observed m/z",ylabel="Relative intensity",title="A  Centroid spectrum")
        for i,item in enumerate(r["calibrated"]):
            b.scatter([m["z"] for m in item["matches"]],[i]*len(item["matches"]),c=teal if item["accepted"] else rust,s=34)
        b.set(yticks=range(len(r["calibrated"])),yticklabels=[v["mass"] for v in r["calibrated"]],
              xticks=range(10,17),xlabel="Charge state",ylabel="Candidate mass (Da)",title="B  Calibrated charge support")
    elif slug == "sensorgram-review":
        u=r["held"]
        for key,c in (("reference",teal),("distorted",rust)):
            surface=r["surfaces"][key]
            y=np.array(surface["measured"][u])
            fit=np.array(surface["prediction"][u])
            a.plot(r["times"],y,color=c,label=key)
            a.plot(r["times"],fit,c=c,ls="--")
            b.plot(r["times"],y-fit,c=c,label=key)
        a.axvline(r["phase_change"],c="#aaa")
        a.legend(loc="upper right",fontsize=7)
        a.set(xlabel="Time (s)",ylabel="Response (RU)",title="A  Held-out 16 nM / trace and fit")
        b.axhline(0,c="#777",lw=.6)
        b.set(xlabel="Time (s)",ylabel="Observed − predicted (RU)",title="B  Prediction residuals")
    else:
        lot=r["lots"][-1]
        for i,v in enumerate(lot["visits"]):
            a.plot(r["x"],np.array(v["trace"])+i*.22,lw=1,label=f"Week {i}")
        a.legend(fontsize=7)
        a.set(xlabel="Retention time (min)",ylabel="Response + offset",title="A  Peak growth and retention drift")
        for i,(arm,method) in enumerate((("shift","fixed"),("shift","aligned"),("increase","fixed"),("increase","aligned"))):
            value=r["deltas"][arm][method]
            m=value["mean"]
            lo,hi=value["interval"]
            b.errorbar(m,i,xerr=[[m-lo],[hi-m]],fmt="o",color=blue if method=="fixed" else teal,capsize=3)
        b.axvline(0,c="#555",lw=.7)
        b.set(yticks=range(4),yticklabels=["Shift / fixed","Shift / aligned","Growth / fixed","Growth / aligned"],
              xlabel="Paired change (percentage points)",title="B  Lot bootstrap 95% intervals")
    fig.savefig(path,dpi=165,metadata={"Software":"Matplotlib"})
    plt.close(fig)


DEMO_NAV = (
    ("sec-stability", "integration-demo", "SEC stability", "SEC 稳定性",
     "Did the peak grow or just move?", "色谱峰是增大了，还是只移动了？"),
    ("sensorgram-review", "binding-demo", "SPR binding", "SPR 结合曲线",
     "Does the fitted model predict unseen data?", "拟合模型能否预测没见过的读数？"),
    ("intact-mass", "mass-demo", "Intact mass", "完整蛋白质谱",
     "Do adjacent charges support the mass?", "相邻电荷态能否支持质量归属？"),
)


def demo_nav(active):
    links = []
    for slug, anchor, en, zh, question, question_zh in DEMO_NAV:
        content = f'<strong>{bilingual(en, zh)}</strong><span>{bilingual(question, question_zh)}</span>'
        if slug == active:
            links.append(f'<span class="bio-route" aria-current="page">{content}</span>')
        else:
            links.append(f'<a class="bio-route" href="../{slug}/#{anchor}">{content}</a>')
    return f'<nav class="bio-demo-nav" aria-label="Biologics demos / 生物制品表征演示">{"".join(links)}</nav>'


def report_page(slug, r):
    c=CASES_COPY[slug]
    tr=bilingual
    title=tr(*c["title"])
    stats="".join(f'<div><dt>{tr(*label)}</dt><dd>{value}</dd></div>' for label,value in zip(METRICS[slug],pair(slug,r)))
    featured="increase" if slug=="sec-stability" else c["controls"][0][0]
    buttons="".join(f'<button type="button" data-bio-mode="{key}" aria-pressed="{str(key==featured).lower()}">{tr(en,zh)}</button>'
                    for key,en,zh in c["controls"])
    notes="".join(f'<p>{tr(*line)}</p>' for line in c["methods"])
    if slug == "intact-mass":
        outcome=tr(f'No candidate passed before calibration. After correction, the two true candidates passed and all four decoys were rejected.',
                   '校准前无候选通过。校准后两个真实候选通过，四个诱饵全部被排除。')
    elif slug == "sensorgram-review":
        outcome=tr(f'The reference fit recovered {r["surfaces"]["reference"]["apparent_kd"]} nM against the simulated {r["truth_kd"]} nM. The stress residuals and the biased apparent estimate show why that fit should not be interpreted as binding affinity.',
                   f'参考组拟合为 {r["surfaces"]["reference"]["apparent_kd"]} nM，模拟真值为 {r["truth_kd"]} nM。压力组的残差形状与表观偏差提示该拟合不宜作亲和力解释。')
    else:
        interval=r["deltas"]["increase"]["aligned"]["interval"]
        outcome=tr(f'The growth arm changes direction after alignment. Its aligned 95% paired bootstrap interval runs from {interval[0]:.3f} to {interval[1]:.3f} percentage points. The shift-only arm interval spans zero.',
                   f'峰增长组对齐后的变化方向翻转，配对自助法 95% 区间为 {interval[0]:.3f} 至 {interval[1]:.3f} 个百分点。仅漂移组对齐后区间跨零。')
    challenge_section = render_challenge(r["challenge"]) + "\n" if "challenge" in r else ""
    demo_id = "mass-demo" if slug=="intact-mass" else "binding-demo"
    comparison = ""
    evidence = '<p id="bio-evidence" role="status"></p>'
    if slug == "sensorgram-review":
        comparison = f'''<div class="bio-binding-summary"><p>{tr("Compare prediction error at the same concentration","对照同一浓度下的预测误差")}</p>
<dl><div><dt>{tr("Single-site reference","单位点参考")}</dt><dd id="bio-rmse-reference">—</dd></div>
<div><dt>{tr("Mixed-response stress","混合响应")}</dt><dd id="bio-rmse-distorted">—</dd></div></dl>
<small>{tr("Both modes use the same axis scales at each concentration.","同一浓度下，两种模式使用相同的坐标刻度。")}</small></div>{evidence}'''
        evidence = ""
    dashboard=sec_dashboard(buttons) if slug=="sec-stability" else f'''<section class="bio-console" id="{demo_id}" aria-label="Interactive measured evidence"><div class="bio-controls"><div class="bio-modes">{buttons}</div><label>{tr(*c["selector"])} <select id="bio-choice" disabled></select></label></div>
{comparison}<div class="bio-plots"><figure><figcaption id="bio-a-label"></figcaption><canvas id="bio-a" role="img" aria-labelledby="bio-a-label"></canvas></figure><figure><figcaption id="bio-b-label"></figcaption><canvas id="bio-b" role="img" aria-labelledby="bio-b-label"></canvas></figure></div>
{evidence}</section>'''
    stats_block=f'<dl class="bio-metrics">{stats}</dl>'
    return f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{escape(c["title"][0])} | Yan Pan</title><link rel="stylesheet" href="../../style.css"><link rel="stylesheet" href="../../locale.css"><link rel="stylesheet" href="../biologics.css">
<script src="../../locale.js" defer></script><script src="../biologics.js" defer></script></head>
<body><a class="skip" href="#main">{tr("Skip to content","跳至正文")}</a><header class="mast wrap"><a class="wordmark" href="../../">{tr("Yan Pan","潘彦")}</a><nav><a href="../">{tr("Project index","作品索引")}</a><a href="{ROOT}">{tr("Source on GitHub ↗","GitHub 源码 ↗")}</a></nav></header>
<main id="main" class="wrap bio-report" data-study="{slug}" data-title-zh="{escape(c["title"][1])}">
<header class="bio-head"><p class="eyebrow">{tr(*c["field"])}</p><h1>{title}</h1><p>{tr(*c["question"])}</p></header>
{dashboard}
{demo_nav(slug)}
<section class="bio-section" id="results"><h2>{tr("Measured result","测量结果")}</h2><p>{outcome}</p>{stats_block}<figure><a href="evidence.png"><img src="evidence.png" alt="{escape(c["title"][0])} measured plots"></a></figure>
<p><a href="results.json">{tr("Signal, fitted output and exact values (JSON) ↗","信号、拟合输出和精确数值（JSON）↗")}</a></p></section>
<section class="bio-section" id="checks"><h2>{tr("Validation design","验证设计")}</h2>{notes}</section>
{challenge_section}<section class="bio-section" id="reproduce"><h2>{tr("Reproduce","复跑")}</h2><p><a href="{ROOT}">{tr("Generation code, commands, tests and sources ↗","生成代码、命令、测试及参考来源 ↗")}</a></p></section>
</main></body></html>'''


def sec_dashboard(buttons):
    tr=bilingual
    return f'''<section class="bio-console sec-exhibit" id="integration-demo" aria-labelledby="sec-demo-title">
<div class="bio-controls"><div class="bio-modes">{buttons}</div>
<label>{tr("Paired lot","选择批次")} <select id="bio-choice" disabled></select></label></div>
<div class="sec-exhibit-body">
<div class="sec-plot">
<figure><figcaption id="bio-a-label">{tr("Early peak and integration window","早洗脱峰与积分窗")}</figcaption><canvas id="bio-a" role="img" aria-labelledby="bio-a-label"></canvas></figure>
<div class="sec-curve-key"><span>{tr("Week 0","第 0 周")}</span><span>{tr("Selected week","所选周次")}</span></div>
<label class="sec-time" for="sec-week">{tr("Compare with week","比较周次")} <input id="sec-week" type="range" min="1" max="4" value="4"><output id="sec-week-label" for="sec-week">4</output></label>
</div>
<div class="sec-readout">
<h2 id="sec-demo-title">{tr("Same lot, two readings","同一批次，两种读数")}</h2>
<p>{tr("Switch the window to see how much of the peak it captures.","切换积分窗，直接看它截住了多少峰。")}</p>
<div class="sec-windows" role="group" aria-label="Integration window">
<button type="button" data-window="fixed" aria-pressed="true"><span>{tr("Fixed window","固定积分窗")}</span><strong id="sec-fixed-value">—</strong></button>
<button type="button" data-window="aligned" aria-pressed="false"><span>{tr("Track the peak","跟随峰位")}</span><strong id="sec-aligned-value">—</strong></button>
</div>
<p id="bio-evidence" role="status"></p>
<a href="#results">{tr("See all-lot results ↘","查看全部批次结果 ↘")}</a>
</div></div></section>'''


CHALLENGE_LABELS = {
    "shift": ("Retention drift only", "仅保留时间漂移"),
    "curved_baseline": ("Curved baseline", "基线弯曲"),
    "overlap": ("Early peak shifts toward monomer", "早峰向单体峰移动"),
    "unexpected_peak": ("Unexpected separated peak", "出现额外分离峰"),
    "low_signal": ("Low signal recovery", "信号回收偏低"),
    "coelution": ("Exact coelution", "完全共洗脱"),
}


def render_challenge(report):
    tr = bilingual
    scenarios = report["scenarios"]
    options = "".join(f'<option value="{key}">{escape(en)}</option>'
                      for key, (en, _) in CHALLENGE_LABELS.items())
    rows = []
    for key, names in CHALLENGE_LABELS.items():
        result = scenarios[key]
        error = result["accepted_mae"]
        rows.append(f'<tr><th scope="row">{tr(*names)}</th><td>{result["accepted"]}/{result["total"]}</td>'
                    f'<td>{result["apex_mae"]:.3f}</td><td>{f"{error:.3f}" if error is not None else "—"}</td></tr>')
    overlap = scenarios["coelution"]
    return f'''<section class="bio-section sec-stress" id="stress">
<h2>{tr("When integration should stop", "什么时候应停止自动积分？")}</h2>
<p>{tr("Stress-test 72 newly simulated lots across six scenarios. Fit co-moving reference peaks and a quadratic baseline. Withhold the result when apex displacement exceeds 0.75 min, total fitted area is below 0.35 on this synthetic scale, either fitted peak area is nonpositive, or the residual RMSE exceeds 0.6% of fitted monomer height.", "在 6 个情景下测试 72 个新生成的合成批次。用共同漂移的参考峰和二次基线拟合。峰位偏移超过 0.75 分钟、总拟合面积低于合成尺度 0.35、任一峰面积非正，或残差 RMSE 超过拟合单体峰高的 0.6% 时，暂缓报告。")}</p>
<div class="bio-console"><div class="bio-controls">
<label>{tr("Challenge scenario", "挑战情景")} <select id="sec-challenge-choice">{options}</select></label>
<label>{tr("Synthetic lot", "合成批次")} <select id="sec-challenge-lot"></select></label></div>
<div class="bio-plots"><figure><figcaption id="sec-model-title"></figcaption><canvas id="sec-model" role="img" aria-labelledby="sec-model-title"></canvas></figure>
<figure><figcaption id="sec-residual-title"></figcaption><canvas id="sec-residual" role="img" aria-labelledby="sec-residual-title"></canvas></figure></div>
<p id="sec-challenge-evidence" role="status"></p></div>
<div class="table-scroll"><table><thead><tr><th>{tr("Scenario", "情景")}</th><th>{tr("Reported / total", "报告数 / 总数")}</th><th>{tr("Apex window MAE (pp)", "峰顶积分窗 MAE（百分点）")}</th><th>{tr("Model MAE among reported (pp)", "模型已报告批次 MAE（百分点）")}</th></tr></thead><tbody>{"".join(rows)}</tbody></table></div>
<p>{tr(f'The exact-coelution control passed {overlap["accepted"]}/{overlap["total"]}, yet its mean absolute error was {overlap["accepted_mae"]:.3f} percentage points. An acceptable residual supports fit adequacy. An indistinguishable co-eluting impurity still requires orthogonal identity evidence.', f'完全共洗脱对照有 {overlap["accepted"]}/{overlap["total"]} 被报告，但平均绝对误差仍达 {overlap["accepted_mae"]:.3f} 个百分点。残差较小只能支持拟合充分性。峰形不可区分的共洗脱杂质仍需正交鉴别证据。')}</p>
<p><a href="stress.json">{tr("All challenge traces, known values and decisions (JSON) ↗", "挑战曲线、真值与判断记录（JSON）↗")}</a></p></section>'''


def build(out):
    save(out)
    for slug in CASES:
        folder=out/slug
        data=json.loads((folder/"results.json").read_text(encoding="utf8"))
        figure(slug,data,folder/"evidence.png")
        if slug == "sec-stability":
            data["challenge"] = save_challenge(folder/"stress.json")
        (folder/"index.html").write_bytes((report_page(slug,data)+"\n").encode())
    for name in ("biologics.js","biologics.css"):
        shutil.copyfile(Path(__file__).with_name(name),out/name)


if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out",type=Path,required=True)
    build(parser.parse_args().out)
