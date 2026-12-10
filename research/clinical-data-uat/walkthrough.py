"""Build the release review interface from the recorded UAT evidence."""
import json
from html import escape


def walkthrough_payload(result, queries, events):
    grouped = {row["query_id"]: [] for row in queries}
    for event in events:
        grouped[event["query_id"]].append(event)
    records = []
    for query in queries:
        trace = grouped[query["query_id"]]
        if [row["action"] for row in trace] != ["OPEN", "CORRECTION_APPLIED", "CLOSED_AFTER_RECHECK"]:
            raise ValueError("Expected a complete recorded query lifecycle")
        fix = trace[1]
        records.append({**query, "table": fix["table"], "key": fix["key"],
                        "before": fix["expected"], "after": fix["replacement"],
                        "events": [{"action": row["action"], "sequence": row["sequence"],
                                    "hash": row["hash"]} for row in trace]})
    return {
        "rules": result["rules"], "queries": records, "withheld": result["partial_open_query_id"],
        "stages": [{"open": result["injected"], "gate": result["gate_before"]},
                   {"open": result["open_partial"], "gate": result["gate_partial"]},
                   {"open": result["open_after"], "gate": result["gate_after"]}],
    }


def render_walkthrough(result, queries, events, stress):
    data = walkthrough_payload(result, queries, events)
    withheld = next(record for record in data["queries"] if record["query_id"] == data["withheld"])
    active_rule = withheld["rule"]
    rule_controls = "".join(
        f'<button type="button" class="qc-rule" data-rule="{r["rule"]}" aria-pressed="{str(r["rule"] == active_rule).lower()}">'
        f'<span><code>{r["rule"]}</code><span>{escape(r["description"])}</span></span>'
        f'<span class="qc-count"><b>{r["release_1"]}/{r["injected"]}</b><b>{r["release_2"]}/{r["injected"]}</b></span></button>'
        for r in result["rules"]
    )
    stage_names = ("Initial checks", "Partial correction", "Verified recheck")
    stages = "".join(
        f'<button type="button" data-uat-stage="{i}" aria-pressed="{str(i == 1).lower()}">'
        f'<span>{title}</span><strong>{step["open"]}</strong><small>{step["gate"]}</small></button>'
        for i, (title, step) in enumerate(zip(stage_names, data["stages"]))
    )
    payload = json.dumps(data, ensure_ascii=False).replace("<", "\\u003c")
    old = stress["versions"]["r2"]
    new = stress["versions"]["hardened"]
    return f'''<section class="uat-cover" id="walkthrough" data-query="{escape(data["withheld"])}" aria-labelledby="uat-walkthrough-title">
<div class="qc-title"><div><p class="eyebrow">Synthetic release audit</p><h2 id="uat-walkthrough-title">From failed check to release decision</h2></div><a href="#stress">Date and overlap challenge ↗</a></div>
<div class="qc-metrics">
<div><span>Original holdout</span><strong>{result["release_1"]["detected"]}/{result["injected"]} → {result["release_2"]["detected"]}/{result["injected"]}</strong><small>Exact defect matches · release 1 vs. 2</small></div>
<div><span>Edge-case challenge</span><strong>{old["detected"]}/{old["expected"]} → {new["detected"]}/{new["expected"]}</strong><small>Release 2 vs. hardened date check</small></div>
</div>
<div class="qc-grid">
<section class="qc-panel qc-rules"><h3>Rule coverage</h3><p>Choose a rule to inspect its evidence.</p>
<div class="qc-rule-head"><span>Validation rule</span><span>Release 1</span><span>Release 2</span></div>
<div role="group" aria-label="Validation rules">{rule_controls}</div></section>
<section class="qc-panel qc-inspect"><h3>Record and audit trace</h3><label for="uat-query">Query ID</label><select id="uat-query"><option>{escape(data["withheld"])}</option></select>
<p id="uat-query-meta" class="qc-meta"></p>
<div class="qc-diff" data-role="correction-diff"><h4>Correction evidence</h4>
<div class="table-scroll"><table><thead><tr><th scope="col">Field</th><th scope="col">As received</th><th scope="col">Verified source</th></tr></thead>
<tbody id="uat-diff"><tr><th scope="row">unit</th><td>{escape(withheld["before"]["unit"])}</td><td>{escape(withheld["after"]["unit"])}</td></tr></tbody></table></div></div>
<p id="uat-query-state" aria-live="polite"></p><p>Full-run audit event references</p><ol id="uat-events" class="qc-events"></ol>
</section></div>
<section class="qc-panel qc-gate" aria-labelledby="qc-gate-title">
<h3 id="qc-gate-title">Release gate replay</h3><p>Open queries</p><div class="qc-stages" role="group" aria-label="Replay stage">{stages}</div>
<p id="uat-explanation" role="status"></p>
</section>
<p class="qc-links"><a href="#results">Full evaluation ↗</a><a id="uat-replay-link" href="#replay">Inspect the audit events ↗</a></p>
<script id="uat-cover-data" type="application/json">{payload}</script>
</section>'''
