"use strict";

const audit = JSON.parse(document.getElementById("uat-cover-data").textContent);
const get = id => document.getElementById(id);
const tr = value => window.PortfolioLocale.t(value);
const defaultQuery = audit.queries.find(query => query.query_id === audit.withheld);
const controls = Array.from(document.querySelectorAll("[data-rule]"));
const stages = Array.from(document.querySelectorAll("[data-uat-stage]"));
const menu = get("uat-query");
let rule = defaultQuery.rule;
let stage = 1;

function cell(tag, value) {
    const node = document.createElement(tag);
    node.textContent = value;
    if (tag === "th") node.scope = "row";
    return node;
}

function displayValue(row, key) {
    if (row === null) return tr("No row");
    if (row[key] === null) return "NULL";
    return String(row[key] ?? "—");
}

function show() {
    const q = audit.queries.find(query => query.query_id === menu.value);
    get("uat-query-meta").textContent = [q.table, tr(q.owner), tr(q.severity)].join(" · ");
    const keys = new Set([...Object.keys(q.before ?? {}), ...Object.keys(q.after ?? {})]);
    const rows = [];
    for (const key of keys) {
        const before = displayValue(q.before, key);
        const after = displayValue(q.after, key);
        const row = document.createElement("tr");
        row.dataset.change = String(before !== after);
        row.append(cell("th", key), cell("td", before), cell("td", after));
        rows.push(row);
    }
    rows.sort((a,b) => Number(b.dataset.change === "true") - Number(a.dataset.change === "true"));
    get("uat-diff").replaceChildren(...rows);
    const open = stage === 0 || (stage === 1 && q.query_id === audit.withheld);
    get("uat-query-state").textContent = tr(open ? "Selected query: open" : "Selected query: closed after recheck");
    get("uat-events").replaceChildren(...q.events.slice(0, open ? 1 : undefined).map(event => {
        const item = document.createElement("li");
        const hash = document.createElement("code");
        hash.title = event.hash;
        hash.textContent = event.hash.slice(0, 10);
        item.append("#" + event.sequence + " · " + tr(event.action) + " ", hash);
        return item;
    }));
    get("uat-replay-link").dataset.queryId = q.query_id;
    stages.forEach((button, i) => button.setAttribute("aria-pressed", String(stage === i)));
    get("uat-explanation").textContent = tr([
        "The candidate detects all seeded queries. Open major and critical findings block release.",
        "The partial run withholds only the R03 correction for VAL-119. One unresolved critical query keeps the release on hold.",
        "The complete run applies the approved corrections and reruns the rules. All selected-cohort queries are closed."
    ][stage]);
}

function selectRule(id) {
    rule = id;
    controls.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.rule === rule)));
    menu.replaceChildren(...audit.queries.filter(query => query.rule === rule).map(query => new Option(query.query_id, query.query_id)));
    if (rule === defaultQuery.rule) menu.value = audit.withheld;
    show();
}

controls.forEach(button => button.addEventListener("click", () => selectRule(button.dataset.rule)));
stages.forEach((button, i) => button.addEventListener("click", () => { stage = i; show(); }));
menu.addEventListener("change", show);
window.addEventListener("portfolio:language", show);
selectRule(rule);

const challenge = JSON.parse(get("uat-stress-data").textContent);
const challengeMenu = get("uat-stress-case");
const finalRules = ["expected","r1","r2","hardened"];
function showChallenge() {
    const sample = challenge.rows.find(row => row.id === challengeMenu.value);
    get("uat-stress-input").textContent = JSON.stringify(sample.input_changes, null, 2);
    for (const label of finalRules) {
        const codes = sample[label].map(query => query.split(":")[0]).join(", ");
        get("uat-stress-" + label).textContent = codes || tr("None");
    }
}
challengeMenu.addEventListener("change", showChallenge);
window.addEventListener("portfolio:language", showChallenge);
showChallenge();
