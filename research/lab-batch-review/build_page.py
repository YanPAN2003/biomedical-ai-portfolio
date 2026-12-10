"""Publish the English lab review and interactive 3D plate from frozen run outputs."""
import argparse
import json
import shutil
from html import escape
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
from matplotlib import pyplot as plt
from numpy import arange

REPO = "https://github.com/YanPAN2003/biomedical-ai-portfolio/tree/main/research/lab-batch-review"


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def results_figure(result, out):
    rows = result["by_family"]
    x = arange(len(rows))
    fig, ax = plt.subplots(figsize=(9.4, 3.9), layout="constrained")
    fig.patch.set_facecolor("#f4f8fc")
    ax.bar(x-.16, [r["baseline_holds"] for r in rows], .30, color="#889ab2", label="Two-well baseline")
    ax.bar(x+.16, [r["review_holds"] for r in rows], .30, color="#23788f", label="Batch review")
    ax.set(title="Synthetic assay | held-out plates correctly held", ylim=(0, 3.8), ylabel="Plates held (out of 3 per family)",
           xticks=x, xticklabels=["Blank\noffset","Control\ndrift","Replicate\ndisagreement","Sample ID\nconflict"])
    ax.spines[["top","right"]].set_visible(False)
    ax.grid(axis="y",alpha=.24)
    ax.set_axisbelow(True)
    ax.legend(frameon=False,loc="upper right",ncols=2,fontsize=8)
    fig.savefig(out/"review-evidence.png", dpi=165, metadata={"Software":"Matplotlib"})
    plt.close(fig)


def build(source, out):
    result = read(source/"results.json")
    cases = read(source/"replay.json")
    if not (result["review_detected"] == result["exact_family"] == result["unresolved_stayed_held"]
            == result["rechecks_passed"] == result["fault_plates"] and result["review_false_holds"] == 0):
        raise ValueError("Acceptance run did not meet the frozen synthetic regression expectations")
    out.mkdir(parents=True, exist_ok=True)
    for filename in ("plate-decisions.csv","readouts.csv","results.json","replay.json","evaluation-ledger.json","recheck-log.json"):
        shutil.copyfile(source/filename, out/filename)
    for filename in ("plate.css","plate.js"):
        shutil.copyfile(Path(__file__).with_name(filename), out/filename)
    results_figure(result, out)
    choices = "".join(f'<option value="{i}"{" selected" if i == 2 else ""}>{escape(case["scenario"])} · {escape(case["plate"])}</option>'
                      for i, case in enumerate(cases))
    wells = "".join(f'<option>{row["well"]}</option>' for row in cases[0]["frames"][0]["wells"])
    data = json.dumps(cases, ensure_ascii=False, separators=(",",":")).replace("<","\\u003c")
    rows = "".join(f'<tr><td>{escape(row["name"])}</td><td>{row["total"]}</td><td>{row["baseline_holds"]}</td><td>{row["review_holds"]}</td></tr>'
                   for row in result["by_family"])
    total = result["fault_plates"]
    html=f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Laboratory Assay Batch Review | Yan Pan</title><link rel="stylesheet" href="../../locale.css"><script src="../../locale.js" defer></script><link rel="stylesheet" href="../../style.css"><link rel="stylesheet" href="plate.css"><script src="plate.js" defer></script><link rel="stylesheet" href="../quality-route.css"><script src="../quality-route.js" defer></script></head>
<body><a class="skip" href="#main">Skip to content</a><header class="mast wrap"><a class="wordmark" href="../../">Yan Pan</a><nav aria-label="Primary"><a href="../">Project index</a><a href="{REPO}">Source on GitHub ↗</a></nav></header>
<main id="main" class="wrap work-article"><header class="work-heading report-heading"><p class="eyebrow">Laboratory quality · Synthetic assay</p>
<h1>Laboratory Assay Batch Review</h1></header>
<section class="plate-cover" id="demo" aria-labelledby="demo-title">
<h2 id="demo-title">Would you release this plate?</h2><p class="plate-intro">Rotate the 96-well plate, select a well and switch to the verified recheck. Each column's height is the measured signal from the synthetic run.</p>
<div class="plate-controls"><label for="plate-scenario">Case <select id="plate-scenario">{choices}</select></label>
<div class="plate-switch" role="group" aria-label="Review stage"><button data-plate-stage="0" type="button" aria-pressed="true">As received</button><button data-plate-stage="1" type="button" aria-pressed="false">Verified recheck</button></div></div>
<div class="plate-scene">
<div class="plate-stage"><canvas id="plate-view" aria-label="Interactive 3D well plate. Drag to rotate, or use the rotation slider or arrow keys. Select a well using the well menu." role="img" tabindex="0"></canvas>
<p class="plate-legend"><span style="--pin:#b1c5db">Blank</span><span style="--pin:#c4a5ed">Control</span><span style="--pin:#63bbd4">Sample</span><span style="--pin:#e9a57f">Flagged</span><span style="--pin:#85dec0">Previously flagged</span></p>
<div class="plate-rotation"><label for="plate-yaw">Rotate <input id="plate-yaw" type="range" min="-180" max="180" value="-29"></label><button type="button" id="plate-reset">Reset view</button></div></div>
<aside class="plate-inspector">
<div class="plate-outcome" role="status"><strong id="plate-gate" data-decision="HOLD">HOLD</strong><p id="plate-caption">Replicate disagreement · the plate is held for review.</p><p id="plate-metrics"></p></div>
<label for="well-select">Inspect well <select id="well-select">{wells}</select></label>
<h3 id="well-heading">Well evidence</h3><dl><div><dt>Signal</dt><dd id="well-signal">—</dd></div><div><dt>Initial signal</dt><dd id="well-original">—</dd></div><div><dt>Planned ID</dt><dd id="well-planned">—</dd></div><div><dt>Recorded ID</dt><dd id="well-observed">—</dd></div></dl>
<p id="well-evidence" role="status"></p></aside></div>
<noscript><p>Interactive rendering requires JavaScript. <a href="readouts.csv">Download the well data</a>.</p></noscript>
<script id="plate-data" type="application/json">{data}</script></section>
<div data-quality-route="lab-batch-review"></div>
<div class="report-layout"><aside class="report-nav"><nav aria-label="Report sections"><a href="#demo">3D plate</a><a href="#problem">Problem</a><a href="#checks">Review checks</a><a href="#results">Results</a><a href="#reproduce">Reproduce</a></nav></aside><div class="report-body">
<section class="report-section" id="problem"><h2>Problem</h2><p>A plate can appear within range at its first two control wells and still contain an unreliable sample result. The case tests whether batch review can detect abnormal controls, inconsistent repeat readings and discrepant sample records before release.</p></section>
<section class="report-section" id="checks"><h2>Review checks</h2><p>Each synthetic plate contains four blanks, four reference controls and 44 paired samples. Limits were set on {result["development_plates"]} development plates. The same {result["test_plates"]} held-out plates were run through a two-well baseline and a review using blank correction, control checks, relative percent difference and planned-vs-recorded IDs.</p>
<p>A missing correction retains HOLD when the checks are rerun. The documented recheck uses synthetic reference measurements and reruns the same rules. In the identity-conflict case, the plate height stays identical because only the identifier changes.</p></section>
<section class="report-section" id="results"><h2>Results</h2>
<p><strong>{result["review_detected"]}/{total} affected plates held</strong> with the full review, compared with <strong>{result["baseline_detected"]}/{total}</strong> with the baseline. The review correctly localized {result["exact_family"]}/{total} fault families. It held {result["review_false_holds"]}/{result["clean_plates"]} clean plates.</p>
<figure class="work-figure"><a href="review-evidence.png"><img src="review-evidence.png" alt="The baseline detects blank offset and control drift. The full review also detects replicate and identity failures."></a><figcaption>Three held-out plates per failure family. The two review methods used identical input.</figcaption></figure>
<div class="table-scroll" tabindex="0"><table><thead><tr><th scope="col">Failure family</th><th scope="col">Seeded</th><th scope="col">Baseline holds</th><th scope="col">Review holds</th></tr></thead><tbody>{rows}</tbody></table></div>
<p>All {result["unresolved_stayed_held"]} affected plates remained on hold when rechecked without correction. After their documented synthetic repairs, {result["rechecks_passed"]}/{total} passed.</p>
<p class="work-links"><a href="readouts.csv" download>Raw and recheck well readings</a><a href="plate-decisions.csv" download>Plate decisions</a><a href="recheck-log.json">Correction log</a><a href="evaluation-ledger.json">Scoring ledger</a><a href="results.json">Evaluation JSON</a></p></section>
<section class="report-section" id="reproduce"><h2>Reproduce</h2><p>Python recreates the generated readouts, quantitative review and rechecks. The results apply to these simulated conditions. The display uses arbitrary optical units.</p><p class="work-links"><a href="{REPO}">English README, source and exact commands ↗</a><a href="replay.json">3D replay source values</a></p></section>
</div></div></main></body></html>'''
    (out/"index.html").write_bytes((html+"\n").encode())


if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--results",type=Path,required=True)
    parser.add_argument("--out",type=Path,required=True)
    options=parser.parse_args()
    build(options.results,options.out)
