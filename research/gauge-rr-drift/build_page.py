"""Build the bilingual report and 3D cover from deterministic replay files."""
import argparse
import json
import shutil
from html import escape
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

REPO="https://github.com/YanPAN2003/biomedical-ai-portfolio/tree/main/research/gauge-rr-drift"


def tr(en,zh):
    return f'<span class="en" lang="en">{escape(str(en))}</span><span class="zh" lang="zh-Hans">{escape(str(zh))}</span>'


def link(url,en,zh):
    return f'<a href="{url}">{tr(en,zh)}</a>'


def table(headers,rows):
    head="".join(f'<th scope="col">{item}</th>' for item in headers)
    body="".join("<tr>"+"".join(f"<td>{value}</td>" for value in row)+"</tr>" for row in rows)
    return f'<div class="table-scroll" tabindex="0"><table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table></div>'


def plot(report,replay,out):
    components=report["gage"]["components_mm2"]
    keys=("repeatability","operator","interaction")
    names=("Repeat","Operator","Interaction")
    values=[100*components[k]/components["gage"] for k in keys]
    checks=np.array([row["error_mm"] for row in replay["drift"]]).reshape(-1,3).mean(axis=1)
    times=np.arange(1,61)
    fig,axes=plt.subplots(1,2,figsize=(10.5,3.7),layout="constrained",gridspec_kw={"width_ratios":[.86,1.22]})
    fig.patch.set_facecolor("#f4f8fc")
    ax=axes[0]
    ax.bar(names,values,color=["#2e7d92","#76a97c","#a289af"])
    ax.set(title="A · Gauge variance breakdown",ylabel="% of gauge variance",ylim=(0,max(values)+14))
    for i,v in enumerate(values):ax.text(i,v+1,f"{v:.1f}%",ha="center",fontsize=9)
    ax=axes[1]
    ax.axvspan(20.5,40.5,color="#e6ad94",alpha=.25)
    limits=report["limits"]
    ax.axhline(limits["upper_mm"],color="#a35841",linestyle="--",linewidth=1)
    ax.axhline(limits["lower_mm"],color="#a35841",linestyle="--",linewidth=1)
    ax.plot(times,checks,".-",color="#264f77",markersize=3)
    hit=report["first_alarm_check"]
    ax.scatter([hit],[checks[hit-1]],marker="D",color="#b64828",zorder=4,label=f"Alarm · #{hit}")
    ax.set(title="B · Check-standard residuals",xlabel="Check #",ylabel="Mean signed error (mm)",xlim=(1,60))
    ax.legend(frameon=False,fontsize=8,loc="upper right")
    for ax in axes:
        ax.spines[["right","top"]].set_visible(False);ax.set_axisbelow(True);ax.grid(axis="y",alpha=.2)
    fig.savefig(out/"measurement-evidence.png",dpi=168,metadata={"Software":"Matplotlib"})
    plt.close(fig)


def build(source,out):
    report=json.loads((source/"results.json").read_text(encoding="utf-8"))
    replay=json.loads((source/"replay.json").read_text(encoding="utf-8"))
    if report["first_alarm_check"]!=23 or not report["phases"]["drift"]["sustained_in_window"]:
        raise ValueError("Unexpected replay result")
    out.mkdir(parents=True,exist_ok=True)
    for name in ("results.json","replay.json","gage-readings.csv","reference-checks.csv","monitor-trials.csv"):
        shutil.copyfile(source/name,out/name)
    for name in ("measurement.js","measurement.css"):
        shutil.copyfile(Path(__file__).with_name(name),out/name)
    plot(report,replay,out)
    payload=json.dumps({**replay,"report":report},ensure_ascii=False,separators=(",",":")).replace("<","\\u003c")
    meter=report["gage"]
    p=report["phases"]
    parts=report["study"]
    component_labels=[("repeatability","Repeatability","重复性"),("operator","Between operators","操作者之间"),
                      ("interaction","Part × operator","样件与操作者交互"),("part","Between parts","样件之间")]
    variances=table([tr("Source","来源"),tr("Variance (mm²)","方差（mm²）"),tr("Share of total variance","总方差占比")],
        [(tr(en,zh),f'{meter["components_mm2"][key]:.6f}',f'{100*meter["components_mm2"][key]/meter["components_mm2"]["total"]:.2f}%')
         for key,en,zh in component_labels])
    levels={"stable":tr("Stable","无漂移"),"mild":tr("Mild shift","轻微偏移"),"strong":tr("Strong shift","明显偏移")}
    outcome=table([tr("Condition","条件"),tr("Rule","规则"),tr("Runs","试验数"),tr("False alarms","误报"),
                   tr("Detected after shift","偏移后检出"),tr("Median delay (checks)","延迟中位数（次）")],
        [(levels[row["condition"]],tr("One point","单点") if row["rule"]=="single" else tr("Three consecutive","连续三点"),
          row["runs"],row["false_alarms"],row["detected"] if row["condition"]!="stable" else "—",
          f'{row["median_lag"]:.0f}' if row["median_lag"] is not None else "—") for row in report["monitor_trials"]])
    tabs="".join(f'<button type="button" data-mode="{key}" aria-pressed="{str(key=="gage").lower()}">{tr(en,zh)}</button>'
                 for key,en,zh in (("gage","Repeatability","重复性"),("before","Before drift","漂移前"),("drift","During drift","漂移中"),
                                   ("after","After adjustment","校准后")))
    bias_mm = report["constant_bias_challenge"]["bias_mm"]
    recovery_check = min(row["check"] for row in replay["drift"] if row["phase"] == "after")
    milestones = "".join(
        f'<button type="button" data-jump="{check}" data-phase="{phase}">'
        f'{tr(f"{label} · {check}", f"第 {check} 次 · {cn}")}</button>'
        for check, phase, label, cn in (
            (report["onset_check"], "drift", "Shift begins", "偏移开始"),
            (report["first_alarm_check"], "drift", "Alarm", "触发告警"),
            (recovery_check, "after", "After adjustment", "校准后首次检查")
        )
    )
    text=f'''<!doctype html><html lang="en" data-language="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Measurement System Analysis and Drift Verification | Yan Pan</title><link rel="stylesheet" href="../../locale.css"><script src="../../locale.js" defer></script><link rel="stylesheet" href="../../style.css"><link rel="stylesheet" href="measurement.css"><script src="measurement.js" defer></script></head>
<body><a class="skip" href="#main">{tr("Skip to content","跳至正文")}</a>
<header class="mast wrap ms-mast"><a class="wordmark" href="../../">{tr("Yan Pan","潘彦")}</a>
<nav>{link("../","Project index","作品索引")}{link(REPO,"Source on GitHub ↗","GitHub 源码 ↗")}</nav>
<div class="language-switch" role="group" aria-label="Language / 语言"><button type="button" id="lang-en" aria-pressed="true">English</button><button type="button" id="lang-zh" aria-pressed="false">中文</button></div></header>
<main id="main" class="wrap work-article"><header class="work-heading report-heading"><p class="eyebrow">{tr("Measurement systems · Synthetic experiment","测量系统 · 合成实验")}</p>
<h1>{tr("Measurement System Analysis and Drift Verification","测量系统分析与漂移验证")}</h1></header>
<section class="ms-cover" id="demo" aria-labelledby="visual-title">
<h2 id="visual-title">{tr("Can a consistent gauge still be wrong?","读数很稳定，测量还会错吗？")}</h2>
<p>{tr("Add a fixed bias to all repeat readings and watch the points rise together. Then use the reference checks to see when a separate drift scenario was detected and corrected.","给所有重复读数加上同一个偏差，观察测点怎样整体升高。再查看独立的参考件漂移案例，了解何时发现偏移、校准后有何变化。")}</p>
<div class="ms-controls" role="group" aria-label="View / 视图">{tabs}</div>
<div class="ms-stage"><div class="ms-canvas"><canvas id="measurement-view" role="img" tabindex="0" aria-label="Interactive 3D measurement error"></canvas>
<p class="ms-legend"><span id="bias-legend" class="ms-dot" style="--tone:#ffffa8" hidden>{tr("Original reading (selected point)","原始读数（所选测点）")}</span><span class="ms-dot" style="--tone:#7dd4eb">REF-A / O1</span><span class="ms-dot" style="--tone:#a7d9aa">REF-B / O2</span><span class="ms-dot" style="--tone:#d8aeef">REF-C / O3</span><span class="ms-dot" style="--tone:#ffb184">{tr("Check mean outside limits","检查均值越界")}</span></p>
<div class="ms-camera"><label for="measurement-yaw">{tr("Rotate","旋转")} <input id="measurement-yaw" type="range" min="-180" max="180" value="-24"></label><button type="button" id="measurement-reset">{tr("Reset view","重置视角")}</button></div></div>
<aside class="ms-panel"><p class="eyebrow">{tr("Measurement decision","测量判定")}</p><h3 id="phase-name">{tr("Bias detected","检出系统偏移")}</h3><span id="phase-status" data-state="alarm" role="status"></span><p id="phase-metric"></p>
<div class="ms-bias" id="bias-controls" hidden><p>{tr("Mean signed error","平均有符号误差")} <output id="bias-mean" aria-live="polite"></output></p>
<button type="button" id="bias-demo" aria-pressed="false">{tr(f"Apply {bias_mm:+.3f} mm bias", f"施加 {bias_mm:+.3f} mm 偏差")}</button></div>
<label for="measurement-select">{tr("Inspect reading","检查读数")} <select id="measurement-select"></select></label>
<p id="measurement-point"></p><output id="point-value"></output><p id="station-label"></p><p id="point-status" role="status"></p>
</aside></div>
<div class="ms-milestones" role="group" aria-label="Reference check timeline / 参考件检查时间线"><span>{tr("Jump to a reference check","跳转至参考件检查")}</span>{milestones}</div><noscript><p>{tr("Enable JavaScript for the 3D view. The figures and downloads below remain available.","开启 JavaScript 可使用三维视图，下方图表和数据可直接查看。")}</p></noscript>
<script type="application/json" id="measurement-data">{payload}</script></section>
<div class="report-layout"><aside class="report-nav"><nav aria-label="Report / 报告">{link("#demo","3D demonstration","三维演示")}{link("#problem","Problem","问题")}{link("#methods","Checks","检查")}{link("#results","Results","结果")}{link("#reproduce","Reproduce","复跑")}</nav></aside><div class="report-body">
<section class="report-section" id="problem"><h2>{tr("Problem","问题")}</h2><p>{tr("Repeat readings can agree while all of them are systematically high. This case separates measurement variation from bias against a known reference.","重复读数可以很一致，同时整体偏高。本案例分别检验测量变差，以及相对已知参考值的系统偏移。")}</p></section>
<section class="report-section" id="methods"><h2>{tr("Checks","检查")}</h2>
<p>{tr(f"Each of {parts['operators']} operators measured the same {parts['parts']} parts {parts['repeats']} times. A crossed ANOVA separates repeatability, operator effects, part-by-operator interactions and part variation.",
       f"{parts['operators']} 名操作者分别对相同的 {parts['parts']} 件样件测量 {parts['repeats']} 次。交叉 ANOVA 分解重复性、操作者、两者交互及样件差异。")}</p>
<p>{tr("Control limits were frozen using independent stable checks. The replay's correction came from 12 separate synthetic reference triplets under drift. After correction, the original limits were reused.",
       "用独立的稳定检查冻结控制限。漂移阶段用另外 12 组模拟参考件读数估计校正量，校正后仍沿用原控制限。")}</p>
<p class="work-links">{link("https://www.itl.nist.gov/div898/handbook/mpc/section4/mpc4.htm","NIST method reference","NIST 方法参考")}</p></section>
<section class="report-section" id="results"><h2>{tr("Results","结果")}</h2>
<p>{tr(f"Gauge R&R was {meter['gage_pct_study_variation']:.2f}% of study variation and {meter['gage_pct_contribution']:.2f}% of total variance. Adding the same +0.160 mm to every R&R reading left the study-variation percentage unchanged.",
       f"Gauge R&R 占研究变差的 {meter['gage_pct_study_variation']:.2f}%，占总方差的 {meter['gage_pct_contribution']:.2f}%。所有读数统一加上 0.160 mm 后，研究变差占比没有改变。")}</p>
<figure class="work-figure"><a href="measurement-evidence.png"><img src="measurement-evidence.png" alt="Gauge variation components and check-standard drift trace"></a>
<figcaption>{tr("Left: repeatability, operator and interaction contributions within the gauge. Right: mean error over time, with frozen control limits and the recorded alarm.",
"左图是测量系统内部的重复性、操作者与交互变差占比。右图是随时间变化的平均误差，标出冻结的控制限和实际告警。")}</figcaption></figure>
{variances}
<p>{tr(f"Bias began at check {report['onset_check']}; the sustained rule alarmed at check {report['first_alarm_check']}. Mean error fell from {p['drift']['mean_mm']:+.3f} mm during drift to {p['after']['mean_mm']:+.3f} mm after adjustment. The corrected window retained {p['after']['outside_checks']}/{p['after']['checks']} individual limit excursion.",
       f"偏移从第 {report['onset_check']} 次开始，连续三点规则在第 {report['first_alarm_check']} 次告警。校正使平均误差从 {p['drift']['mean_mm']:+.3f} mm 降至约零。校正后仍有 {p['after']['outside_checks']}/{p['after']['checks']} 次单点越界。")}</p>
{outcome}
<p>{tr("Delay is measured only for successful detections. A premature first alarm counts as a false alarm. The simulation does not define production limits or certify a measurement system.",
       "延迟仅对成功检出计算。提前触发的首次告警计为误报。仿真结果不代表生产控制限或实际测量系统认证。")}</p>
<p class="work-links">{link("gage-readings.csv","Gauge R&R readings","Gauge R&R 读数")}{link("reference-checks.csv","Reference checks","参考件检查")}{link("monitor-trials.csv","Matched scenario runs","配对场景记录")}{link("results.json","Result JSON","结果 JSON")}</p></section>
<section class="report-section" id="reproduce"><h2>{tr("Reproduce","复跑")}</h2><p>{tr("The repository includes the fixed-seed generator, crossed ANOVA calculation, monitor, regression tests and 3D replay exports.",
"仓库提供固定随机种子的生成器、交叉 ANOVA、漂移监测、回归测试和三维回放数据。")}</p>
<p class="work-links">{link(REPO,"README and exact commands ↗","README 与复跑命令 ↗")}</p></section>
</div></div></main></body></html>'''
    (out/"index.html").write_bytes((text+"\n").encode())


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--results",type=Path,required=True)
    parser.add_argument("--out",type=Path,required=True)
    args=parser.parse_args()
    build(args.results,args.out)
