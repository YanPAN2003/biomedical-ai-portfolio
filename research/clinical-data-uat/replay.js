"use strict";
const choices = document.querySelector("#query-select");
const notice = document.querySelector("#replay-status");
const trace = document.querySelector("#replay-output");

async function read(file, reader) {
    const response = await fetch(file);
    if (!response.ok) throw new Error("Evidence request failed");
    return response[reader]();
}

Promise.all([read("queries.json", "json"), read("audit.jsonl","text")]).then(([cases, raw]) => {
    const log = raw.trim().split("\n").map(line => JSON.parse(line));
    const keyed = new Map(cases.map(item => [item.query_id, item]));
    choices.replaceChildren(...cases.map(item => new Option(item.query_id, item.query_id)));
    choices.value = document.getElementById("walkthrough")?.dataset.query ?? cases[0].query_id;
    function show() {
        const item = keyed.get(choices.value);
        notice.textContent = [item.title, item.owner, item.state_after].map(window.PortfolioLocale.t).join(" · ");
        trace.textContent = JSON.stringify({query: item, events: log.filter(row => row.query_id === choices.value)}, null, 2);
    }
    choices.addEventListener("change", show);
    document.getElementById("uat-replay-link").addEventListener("click", event => {
        choices.value = event.currentTarget.dataset.queryId;
        show();
    });
    window.addEventListener("portfolio:language", show);
    show();
}).catch(() => {notice.textContent = "Replay data could not be loaded. Download the evidence files below.";});
