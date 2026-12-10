"""Build the English case report from measured synthetic UAT exports."""
import argparse
import csv
import json
import shutil
from html import escape
from pathlib import Path

from walkthrough import render_walkthrough

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

REPO = "https://github.com/YanPAN2003/biomedical-ai-portfolio/tree/main/research/clinical-data-uat"


def table(headers, rows):
    header = "".join(f'<th scope="col">{escape(str(value))}</th>' for value in headers)
    body = "".join("<tr>" + "".join(f"<td>{escape(str(value))}</td>" for value in row) + "</tr>" for row in rows)
    return f'<div class="table-scroll" tabindex="0"><table><thead><tr>{header}</tr></thead><tbody>{body}</tbody></table></div>'


def plot(result, output):
    fig, axes = plt.subplots(1, 2, figsize=(10.4, 3.55), layout="constrained")
    fig.patch.set_facecolor("#f5f7fb")
    left, right = axes
    rows = result["rules"]
    positions = range(len(rows))
    left.bar([i-.17 for i in positions], [r["release_1"] for r in rows], .34, color="#778aa4", label="Release 1")
    left.bar([i+.17 for i in positions], [r["release_2"] for r in rows], .34, color="#197488", label="Release 2")
    left.set(xticks=list(positions), xticklabels=[r["rule"] for r in rows], ylim=(0, 7),
             ylabel="Exact query matches", title="A  Defects detected by edit check")
    left.legend(frameon=False, fontsize=8, loc="lower right")
    right.bar([0,1,2], [result["injected"],result["open_partial"],result["open_after"]], color=["#ab6754","#ad865a","#197488"])
    right.set(xticks=[0,1,2], xticklabels=["Initial", "Partial fix", "Full recheck"], ylim=(0, 40),
              ylabel="Open queries", title="B  Query closure in three gate checks")
    right.text(0, result["injected"]+1, "HOLD", ha="center", fontsize=8)
    right.text(1, 2, "HOLD", ha="center", fontsize=8)
    right.text(2, 1, "PASS", ha="center", fontsize=8)
    for ax in axes:
        ax.spines[["top","right"]].set_visible(False)
        ax.grid(axis="y", color="#dde4ed")
        ax.set_axisbelow(True)
    fig.suptitle("Synthetic clinical data | six seeded defect families", fontsize=13, x=.01, ha="left")
    fig.savefig(output/"uat-evidence.png", dpi=165, metadata={"Software":"Matplotlib"})
    plt.close(fig)


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def ai_section(source, output):
    source_file = source/"triage.json"
    if not source_file.exists():
        return ""
    model = read_json(source_file)
    shutil.copyfile(source_file, output/"triage.json")
    return f'''<section class="report-section" id="triage"><h2>Read-only AI triage</h2>
<p>A local {escape(model["model"])} model was asked to reconstruct critical query IDs from three evidence batches over three seeds.
The fixed severity map selected {model["fixed_critical"]} critical queries per complete pass. The model selected {model["critical_detected"]}/{model["critical_expected"]} expected critical queries across all runs, marked {model["wrong_priority"]} other queries as critical, and returned {model["unsupported_count"]} unsupported identifiers.
Median batch time was {model["median_elapsed_s"]:.2f} s. All three runs agreed on {model["unanimous_batches"]}/3 batches.</p>
<p>The release gate uses the deterministic edit checks and verified closure states. The model exercise tests whether an assistant preserves the evidence while summarizing it.</p>
<p class="work-links"><a href="triage.json">Measured model output by batch and seed</a><a href="../qc-agent/">Related MCP audit case</a></p></section>'''


def stress_section(stress):
    versions = stress["versions"]
    options = "".join(
        f'<option value="{row["id"]}" {"selected" if row["id"] == "S05" else ""}>{row["id"]} · {escape(row["case"])}</option>'
        for row in stress["rows"])
    labels = {"expected": "Expected", "r1": "Release 1", "r2": "Release 2", "hardened": "Hardened R05"}
    summary = table(("Rule set", "Exact matches", "Missed", "False alerts"), [
        (labels[name], f'{row["detected"]}/{row["expected"]}', len(row["missed_ids"]), row["false_alerts"])
        for name, row in versions.items()
    ])
    display = "".join(f'<div><dt>{label}</dt><dd id="uat-stress-{name}">—</dd></div>' for name, label in labels.items())
    payload = json.dumps(stress, ensure_ascii=False).replace("<", "\\u003c")
    return f'''<section class="report-section" id="stress"><h2>Date boundaries and overlapping defects</h2>
<p>Ten independently specified synthetic scenarios test the inclusive ±3-day visit window, invalid date inputs and two defects on the same row or subject. Match exact query IDs within each scenario.</p>
{summary}
<p>Release 2 missed a missing date, unparseable text and a parseable timestamp outside the required date-only format. The original date comparison can evaluate to SQL NULL, which a WHERE clause excludes. A parseable timestamp takes a different path and can pass the window check.</p>
<p>The hardened R05 explicitly checks for missing values and requires calendar normalization to match the stored date. It then checks the original visit window. Exactly 3 days early and late remain valid. The same-row lab case still reports both distinct queries.</p>
<div class="qc-stress-table"><label for="uat-stress-case">Inspect a challenge input</label><select id="uat-stress-case">{options}</select>
<dl>{display}</dl><pre id="uat-stress-input"></pre></div>
<p><a href="stress.json">Challenge inputs and exact matches JSON ↗</a></p>
<script id="uat-stress-data" type="application/json">{payload}</script>
</section>'''


def build(source, output):
    result = read_json(source/"results.json")
    stress = read_json(source/"stress.json")
    if result["uat_total"] != result["uat_passed"]:
        raise ValueError("Cannot publish a failed acceptance run")
    output.mkdir(parents=True, exist_ok=True)
    for filename in ("results.json", "fixture.json", "expected-corrections.json", "queries.csv",
                     "queries.json", "audit.jsonl", "uat.csv", "stress.json"):
        shutil.copyfile(source/filename, output/filename)
    for name in ("replay.js", "walkthrough.js", "walkthrough.css"):
        shutil.copyfile(Path(__file__).with_name(name), output/name)
    events = [json.loads(line) for line in (source/"audit.jsonl").read_text(encoding="utf-8").splitlines()]
    walkthrough = render_walkthrough(result, read_json(source/"queries.json"), events, stress)
    plot(result, output)
    triage = ai_section(source, output)
    rules = table(("Rule","Failure mode","Severity","Seeded","Release 1","Release 2"),
                  [(r["rule"],r["description"],r["severity"],r["injected"],r["release_1"],r["release_2"]) for r in result["rules"]])
    with (source/"uat.csv").open(encoding="utf-8",newline="") as stream:
        acceptance = table(("Case","Test","Acceptance","Observed","Result"),
                           [list(row.values()) for row in csv.DictReader(stream)])
    cohort = result["rows_before"]
    first = result["release_1"]
    second = result["release_2"]
    triage_nav = '<a href="#triage">AI triage</a>' if triage else ""
    html = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Clinical Data Quality and Release UAT | Yan Pan</title><link rel="stylesheet" href="../../locale.css"><script src="../../locale.js" defer></script><link rel="stylesheet" href="../../style.css"><link rel="stylesheet" href="walkthrough.css"><script src="walkthrough.js" defer></script><script src="replay.js" defer></script><link rel="stylesheet" href="../quality-route.css"><script src="../quality-route.js" defer></script></head>
<body><a class="skip" href="#main">Skip to content</a><header class="mast wrap"><a class="wordmark" href="../../">Yan Pan</a><nav aria-label="Primary"><a href="../">Project index</a><a href="{REPO}">Source on GitHub ↗</a></nav></header>
<main class="wrap work-article" id="main"><header class="work-heading report-heading"><p class="eyebrow">Pharma data systems · Synthetic study</p>
<h1>Clinical Data Quality and Release UAT</h1><p class="abstract">An end-to-end acceptance test of clinical data checks, query resolution and a release gate. The expanded checks matched {second["detected"]}/{result["injected"]} injected defects, compared with {first["detected"]}/{result["injected"]} for the baseline release.</p></header>
{walkthrough}
<div data-quality-route="clinical-data-uat"></div>
<div class="report-layout"><aside class="report-nav"><nav aria-label="Report sections"><a href="#walkthrough">Release review</a><a href="#problem">Problem</a><a href="#checks">Checks</a><a href="#results">Results</a><a href="#stress">Stress checks</a><a href="#uat">UAT matrix</a><a href="#replay">Query replay</a>{triage_nav}<a href="#reproduce">Reproduce</a></nav></aside>
<div class="report-body">
<section class="report-section" id="problem"><h2>Problem</h2><p>Checking individual fields can miss inconsistent records across an entire study. This case asks whether a proposed system release can detect known defects, keep unresolved queries open and support an evidence-based release decision.</p><p><a href="#walkthrough">Replay the recorded release gate ↗</a></p></section>
<section class="report-section" id="checks"><h2>Checks</h2><p>The held-out cohort contains {cohort["subjects"]} fictional participants, {cohort["visits"]} visit records, {cohort["labs"]} laboratory rows and {cohort["sites"]} site master records. The generator injects six defect families into separate subjects and writes the ground truth to a separate ledger. SQLite edit checks use the generated tables. The same inputs are used for both releases.</p>
<p>Each query links to a rule, an evidence record and a responsible function. Synthetic corrections specify the expected prior row, so a stale change is rejected. Closure requires a new rule run. A partial-correction control deliberately leaves one critical unit mismatch open.</p></section>
<section class="report-section" id="results"><h2>Results</h2>
<figure class="work-figure"><a href="uat-evidence.png"><img src="uat-evidence.png" alt="Exact matches for six rules in two releases, and open query counts before and after recheck"></a><figcaption>The two releases were tested against the same labeled defects. The release remains on hold with one unresolved critical query.</figcaption></figure>
{rules}<p>Release 2 returned {result["clean_false_alerts"]} false alerts on the clean control. After controlled corrections, {result["closed"]} queries closed on recheck and {result["open_after"]} remained open. The candidate decision changed from <strong>{result["gate_before"]}</strong> to <strong>{result["gate_after"]}</strong>. The partial correction remained <strong>{result["gate_partial"]}</strong>.</p></section>
{stress_section(stress)}
<section class="report-section" id="uat"><h2>User acceptance tests</h2><p><strong>{result["uat_passed"]}/{result["uat_total"]} checks passed.</strong> The matrix records each acceptance condition and its observed output. These results cover the six simulated defect families.</p>{acceptance}
<p class="work-links"><a href="uat.csv" download>UAT matrix CSV</a><a href="results.json">Evaluation JSON</a></p></section>
<section class="report-section" id="replay"><h2>Query and correction replay</h2><p>Choose a recorded query to inspect its evidence, previous and corrected rows, and recorded closure event.</p>
<label for="query-select">Query ID</label> <select id="query-select"><option>Loading evidence</option></select>
<p id="replay-status" role="status"></p><pre id="replay-output" tabindex="0"></pre>
<p class="work-links"><a href="queries.csv" download>Query log CSV</a><a href="audit.jsonl" download>Hash-linked event log</a><a href="fixture.json" download>Generated input</a><a href="expected-corrections.json" download>Scoring ledger</a></p></section>
{triage}
<section class="report-section" id="reproduce"><h2>Reproduce</h2><p>Run the generator, SQLite checks and acceptance tests from a clean clone. The full run uses fictional records and an arbitrary laboratory marker. This is a portfolio simulation of data validation and UAT.</p><p class="work-links"><a href="{REPO}">English README, code and exact commands ↗</a></p></section>
</div></div></main></body></html>'''
    (output/"index.html").write_bytes((html+"\n").encode())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--results", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    build(args.results, args.out)
