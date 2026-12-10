"""Build a public case report from measured synthetic MCP audit runs."""
import argparse
import json
import shutil
from html import escape
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.colors import ListedColormap

REPO = "https://github.com/YanPAN2003/biomedical-ai-portfolio/tree/main/research/qc-agent"


def chart(report, records, out):
    cases, seeds = report["cases"], report["seeds"]
    keys = [("rules", seeds[0]), *[("agent", seed) for seed in seeds]]
    by_key = {(r["case_id"], r["engine"], r["seed"]): r for r in records}
    matrix, labels = [], []
    for engine, seed in keys:
        values = [by_key[(case, engine, seed)] for case in cases]
        matrix.append([2 if r["grade"]["exact"] and r["grade"]["complete_tools"] else
                       1 if r["grade"]["complete_tools"] else 0 for r in values])
        labels.append([f'{r["grade"]["true_positive"]}/{r["grade"]["expected"]}' for r in values])
    fig, ax = plt.subplots(figsize=(11.2, 3.6), layout="constrained")
    fig.patch.set_facecolor("#f5f7fb")
    ax.imshow(matrix, cmap=ListedColormap(("#ecd4df", "#e9dfc3", "#c6e4dd")), vmin=0, vmax=2, aspect="auto")
    ax.set_xticks(range(len(cases)), [case.split("-")[1] for case in cases])
    ax.set_yticks(range(len(keys)), ["Fixed rules", *[f"Agent seed {seed}" for seed in seeds]])
    ax.set_xlabel("Held-out case")
    ax.set_title("Microscopy QC | detected / injected faults")
    for axis in ax.spines.values():
        axis.set_visible(False)
    for y, row in enumerate(labels):
        for x, label in enumerate(row):
            ax.text(x, y, label, ha="center", va="center", color="#12243a", fontsize=10)
    fig.text(.01, .01, "Green: exact report and all tools completed · Amber: report error · Pink: incomplete checks",
             ha="left", fontsize=9, color="#334761")
    fig.savefig(out / "audit-evidence.png", dpi=165, metadata={"Software": "Matplotlib"})
    plt.close(fig)


def percentages(stats):
    expected = stats["expected"]
    cited = stats["cited"]
    return (f'{stats["true_positive"]}/{expected}', stats["false_positive"],
            f'{stats["supported"]}/{cited}' if cited else "无引用",
            f'{stats["complete"]}/{stats["n"]}', f'{stats["exact"]}/{stats["n"]}',
            f'{stats["median_elapsed_s"]:.2f}', stats["generated_tokens"])


def table(report):
    headers = ("流程", "异常检出", "误报", "有效引用", "全工具完成", "完全匹配", "中位秒数", "输出 tokens")
    items = [("固定规则", *percentages(report["rules"])), ("本地 Agent", *percentages(report["agent"]))]
    head = "".join(f"<th>{value}</th>" for value in headers)
    rows = "".join("<tr>" + "".join(f"<td>{escape(str(value))}</td>" for value in item) + "</tr>" for item in items)
    return f'<div class="table-scroll" tabindex="0"><table><thead><tr>{head}</tr></thead><tbody>{rows}</tbody></table></div>'


def build(results, out):
    report = json.loads((results / "results.json").read_text(encoding="utf-8"))
    records = [json.loads(line) for line in (results / "trace.jsonl").read_text(encoding="utf-8").splitlines()]
    if len(report["seeds"]) < 3 or any(not name.startswith("holdout") for name in report["cases"]):
        raise ValueError("Publication requires full held-out runs.")
    if not any(row["engine"] == "agent" and row["generated_tokens"] for row in records):
        raise ValueError("No measured model runs.")
    out.mkdir(parents=True, exist_ok=True)
    chart(report, records, out)
    for name in ("results.json", "trace.jsonl"):
        shutil.copyfile(results / name, out / name)
    model_records = [i for i, row in enumerate(records) if row["engine"] == "agent"]
    selected = max(model_records, key=lambda i: (any(event["output"]["status"] == "timeout"
                                                       for event in records[i]["trace"]),
                                                 records[i]["grade"]["true_positive"]))
    options = "".join(f'<option value="{i}"{" selected" if i == selected else ""}>{row["case_id"]} · {row["engine"]} · {row["seed"]}</option>'
                      for i, row in enumerate(records))
    agreement = report["agreement_cases"]
    findings = report["agent"]
    omissions = sum(bool(row.get("uncited_observations")) for row in records if row["engine"] == "agent")
    content = f'''<!doctype html>
<html lang="zh-Hans"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>可审计科研质控 Agent｜潘彦</title><link rel="stylesheet" href="../../locale.css"><script src="../../locale.js" defer></script><link rel="stylesheet" href="../../style.css"><script src="replay.js" defer></script><link rel="stylesheet" href="../quality-route.css"><script src="../quality-route.js" defer></script></head>
<body><a class="skip" href="#main">跳至正文</a><header class="mast wrap"><a class="wordmark" href="../../">潘彦 <span>YAN PAN</span></a>
<nav aria-label="主导航"><a href="../">作品索引</a><a href="{REPO}">GitHub 代码 ↗</a></nav></header>
<main class="wrap work-article" id="main"><header class="work-heading report-heading">
<p class="eyebrow">03 / AI Agent · 合成显微数据</p><h1>可审计科研质控 Agent</h1>
<p class="abstract">用真实本地模型调用 MCP 只读工具，逐项核对样本清单、图像库存和掩膜配准。固定规则与模型流程在同一批留出案例上对照。</p></header>
<section class="agent-replay" id="replay" aria-labelledby="agent-replay-title">
<h2 id="agent-replay-title">同一个案例，两种检查流程</h2>
<p>回放已记录的合成数据检查。对照模型与固定规则，看工具返回的异常有没有进入最终报告。</p>
<div class="agent-controls"><label for="run-select">运行记录 <select id="run-select">{options}</select></label>
<button type="button" id="agent-compare" disabled>切换对照流程</button></div>
<dl class="agent-readout"><div><dt>注入异常被检出</dt><dd id="agent-detected">—</dd></div>
<div><dt>工具发现但未引用</dt><dd id="agent-uncited">—</dd></div>
<div><dt>处理结果</dt><dd id="run-summary" role="status">—</dd></div></dl>
<details class="agent-details"><summary>查看工具调用与返回证据</summary><ol id="tool-trace"></ol></details>
<details class="agent-details"><summary>查看最终报告与引用</summary><pre id="report-trace" tabindex="0"></pre></details>
</section>
<div data-quality-route="qc-agent"></div>
<div class="report-layout"><aside class="report-nav"><nav aria-label="报告目录"><a href="#problem">问题</a><a href="#check">检查</a><a href="#results">结果</a><a href="#replay">运行回放</a><a href="#reproduce">复跑</a></nav></aside><div class="report-body">
<section class="report-section" id="problem"><h2>问题</h2><p>当记录缺失、检查超时或来源互相矛盾时，科研 Agent 能否跑完必要的检查，并为每项结论给出可以追溯的证据？</p></section>
<section class="report-section" id="check"><h2>检查</h2><p>用新的合成视野和样本表构造编号重复、图像缺失、单位混用、掩膜错配、可重试超时和来源冲突。两组使用同一个 MCP 工具实现。固定规则按顺序执行，Agent 自主发出工具调用，并提交证据 ID。伪引用、检查不全或工具观察到的异常未被引用时保留待复核。</p>
<p>开发与终测的视野独立生成。每个留出案例运行固定规则一次，Agent 运行三个固定种子。按异常类型、样本标识和生成时登记的真值逐项核对。</p></section>
<section class="report-section" id="results"><h2>结果</h2><figure class="work-figure"><a href="audit-evidence.png"><img src="audit-evidence.png" alt="各留出案例与运行种子的异常检出和工具完整性矩阵"></a><figcaption>单元格为检出数 / 注入异常数，颜色标识流程是否完成检查、清单是否准确。</figcaption></figure>
{table(report)}
<p>模型完成全部检查的次数为 {findings["complete"]} / {findings["n"]}，与预期异常清单完全匹配的次数为 {findings["exact"]} / {findings["n"]}。其中 {omissions} 次运行出现工具已返回异常、模型未引用的情况，由证据核验层记录并触发复核。两行分别是每个案固定规则运行一次和模型运行三次后的累计计数。</p>
<p>本地模型使用 {escape(report["model"])}。三次运行在 {agreement} / {len(report["cases"])} 个案例给出了相同的证据、检查覆盖和复核状态。Agent 共处理 {findings["prompt_tokens"]:,} 个输入 tokens。当地硬件推理无第三方调用账单，未计量电耗。</p>
<p class="work-links"><a href="results.json">实测指标 JSON</a><a href="trace.jsonl">逐条 MCP 轨迹 JSONL</a></p></section>
<section class="report-section" id="reproduce"><h2>复跑</h2><p>在本地运行 Ollama、MCP 与 FastAPI。公开代码包括合成生成器、开发组和盲测协议、失败测试和记录命令。全部样本和运行结果用于工具调用可靠性演示。</p><p class="work-links"><a href="{REPO}">代码、环境与预期输出 ↗</a></p></section>
</div></div></main></body></html>'''
    (out / "index.html").write_text(content + "\n", encoding="utf-8")
    shutil.copyfile(Path(__file__).with_name("replay.js"), out / "replay.js")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--results", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    build(args.results, args.out)
