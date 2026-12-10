"""Turn one recorded holdout flaw into a small, replayable release walkthrough."""
import json
from html import escape


def walkthrough_payload(result, queries, events):
    query_id = result["partial_open_query_id"]
    query = next(record for record in queries if record["query_id"] == query_id)
    trace = [event for event in events if event["query_id"] == query_id]
    if [row["action"] for row in trace] != ["OPEN", "CORRECTION_APPLIED", "CLOSED_AFTER_RECHECK"]:
        raise ValueError("Expected a complete recorded query lifecycle")
    fix = trace[1]
    before, after = fix["expected"], fix["replacement"]
    if fix["table"] != "labs" or before["unit"] == after["unit"]:
        raise ValueError("The partial control must withhold a laboratory unit correction")
    stages = [
        {"title": "Detect the mismatch", "unit": before["unit"], "value": before["value"],
         "query_state": "OPEN", "open": result["injected"], "gate": result["gate_before"],
         "note": f'Rule {query["rule"]} flagged the recorded unit {before["unit"]}. The study data specifies {after["unit"]}.'},
        {"title": "Keep the release on hold", "unit": before["unit"], "value": before["value"],
         "query_state": "OPEN", "open": result["open_partial"], "gate": result["gate_partial"],
         "note": f'The partial-control run corrected the other {result["injected"]-result["open_partial"]} queries. This record was withheld.'},
        {"title": "Recheck and release", "unit": after["unit"], "value": after["value"],
         "query_state": "CLOSED", "open": result["open_after"], "gate": result["gate_after"],
         "note": "The verified source row restored the intended unit label. A fresh rule run confirmed closure."},
    ]
    return {"query": query, "record": before["id"], "stages": stages}


def render_walkthrough(result, queries, events):
    data = walkthrough_payload(result, queries, events)
    opening = data["stages"][0]
    q = data["query"]
    steps = (
        ("Detect", "Run the edit checks"),
        ("Partial fix", "Leave one query open"),
        ("Recheck", "Verify the corrected record"),
    )
    navigation = "".join(
        f'<button type="button" data-uat-stage="{i}" aria-pressed="{str(i==0).lower()}">'
        f'<span class="uat-step-id">0{i+1}</span><span><strong>{name}</strong><small>{hint}</small></span></button>'
        for i, (name, hint) in enumerate(steps)
    )
    payload = json.dumps(data["stages"], ensure_ascii=False).replace("<", "\\u003c")
    return f'''<section class="uat-cover" id="walkthrough" data-query="{escape(q["query_id"])}" aria-labelledby="uat-walkthrough-title">
<div class="uat-cover-head"><div><p class="eyebrow">Recorded acceptance run</p><h2 id="uat-walkthrough-title">One wrong unit holds the release</h2></div><button type="button" id="uat-play">Play walkthrough</button></div>
<div class="uat-stage-list" role="group" aria-label="Replay stage">{navigation}</div>
<figure class="uat-board">
<canvas id="uat-scene" role="img" aria-label="Synthetic query board. Rotate to inspect the raised open queries."></canvas>
<figcaption><span class="uat-key open">Raised · open query</span><span class="uat-key closed">Flat · closed after recheck</span><label for="uat-angle">Rotate <input id="uat-angle" type="range" min="-180" max="179" value="-33"></label><button type="button" id="uat-inspect">Inspect R03 ↓</button></figcaption>
</figure>
<div class="uat-stage-grid" id="uat-stage" data-gate="{escape(opening["gate"])}">
<article class="uat-panel" id="uat-record" tabindex="-1"><h3>Laboratory record</h3><p class="uat-id">{escape(data["record"])}</p>
<dl><div><dt>Result</dt><dd id="uat-value">{opening["value"]}</dd></div><div><dt>Recorded unit</dt><dd id="uat-unit">{escape(opening["unit"])}</dd></div></dl></article>
<article class="uat-panel"><h3>Query {escape(q["rule"])}</h3><p class="uat-finding">{escape(q["title"])}</p>
<dl><div><dt>Owner</dt><dd>{escape(q["owner"])}</dd></div><div><dt>Status</dt><dd id="uat-query-state">{opening["query_state"]}</dd></div></dl></article>
<article class="uat-panel uat-gate"><h3>Release decision</h3><strong id="uat-gate">{opening["gate"]}</strong>
<dl><div><dt>Open queries</dt><dd id="uat-open">{opening["open"]}</dd></div></dl></article>
</div>
<p id="uat-explanation" class="uat-explanation" role="status">{escape(opening["title"])}. {escape(opening["note"])}</p>
<p class="uat-cover-links"><a href="#results">Full evaluation ↗</a><a href="#replay">Inspect the audit events ↗</a></p>
<script id="uat-cover-data" type="application/json">{payload}</script>
</section>'''
