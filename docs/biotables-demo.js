"use strict";

(() => {
    const get = id => document.getElementById(id);
    const data = JSON.parse(get("trace-join-data").textContent);
    const buttons = [...document.querySelectorAll("[data-trace-row]")];
    const accepted = new Map(data.accepted.map(row => [row.source_row, row]));
    const held = new Map(data.quarantined.map(row => [row.source_row, row]));
    const related = get("trace-related"), other = get("trace-other");
    let selected = Number(buttons.find(button => button.getAttribute("aria-pressed") === "true").dataset.traceRow);

    const local = (en, zh) => document.documentElement.lang.startsWith("zh") ? zh : en;
    const causes = {
        unknown_sample: ["Sample ID absent from the registry.", "样本编号未出现在登记表中。"],
        nonunique_registry_key: ["The registry has more than one row for this sample.", "样本编号在登记表中不唯一。"],
        duplicate_measurement: ["The sample ID appears in two measurement rows. Both are held.", "同一编号有两条测量记录，两条均隔离。"],
        unexpected_unit: ["The source unit differs from the expected mg/L.", "原始单位与预期的 mg/L 不一致。"],
        missing_or_invalid_reading: ["The source value is missing or invalid.", "原始读数缺失或无效。"],
    };

    function show() {
        const row = data.input_measurements[selected - 1];
        const candidates = data.input_registry.filter(entry => entry.sample === row.sample);
        const outcome = get("trace-outcome");
        const usable = accepted.get(selected);
        const duplicates = data.input_measurements.flatMap((entry, index) =>
            entry.sample === row.sample && index + 1 !== selected ? [index + 1] : []);
        for (const button of buttons) button.setAttribute("aria-pressed", String(Number(button.dataset.traceRow) === selected));
        get("trace-source").textContent = local("Source row ", "原始行 ") + selected + " · " + row.sample;
        get("trace-value").textContent = row.value === "" ?
            local("Missing value", "读数缺失") + " · " + row.unit : row.value + " " + row.unit;
        get("trace-match").textContent = candidates.length === 1 ? row.sample :
            candidates.length ? local("Multiple registry matches", "登记表中有多个匹配") : local("No registry match", "无登记匹配");
        get("trace-batch").textContent = candidates.length === 1 ? candidates[0].batch : "—";
        outcome.dataset.state = usable ? "linked" : "held";
        get("trace-state").textContent = usable ? local("Accepted", "入库") : local("Quarantined", "隔离");
        get("trace-reason").textContent = usable ?
            local("Linked to ", "已关联到 ") + usable.batch + " · " + usable.value_mg_l + " mg/L" :
            held.get(selected).flags.map(flag => local(...causes[flag])).join(" ");
        related.hidden = duplicates.length === 0;
        if (duplicates.length) {
            other.dataset.row = duplicates[0];
            other.textContent = local("Go to row ", "跳到第 ") + duplicates[0] + local("", " 行");
        }
    }

    buttons.forEach(button => button.addEventListener("click", () => { selected = Number(button.dataset.traceRow); show(); }));
    other.addEventListener("click", () => { selected = Number(other.dataset.row); show(); });
    window.addEventListener("portfolio:language", show);
    show();
})();
