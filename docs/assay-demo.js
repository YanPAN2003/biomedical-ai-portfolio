"use strict";

(() => {
    const get = id => document.getElementById(id);
    const data = JSON.parse(get("assay-demo-data").textContent);
    const modes = [...document.querySelectorAll("[data-assay-mode]")];
    const choices = [...document.querySelectorAll("[data-assay-sample]")];
    const readings = get("assay-readings");
    const reasons = {
        above_calibration: ["Outside calibration range", "超出校准范围"],
        replicate_cv: ["Replicates disagree", "重复读数差异过大"],
        not_assessable: ["Replicates cannot be assessed", "无法评价重复读数"],
    };
    const local = (en,zh) => document.documentElement.lang.startsWith("zh") ? zh : en;
    let mode = "all";
    let sample = choices.find(button => button.getAttribute("aria-pressed") === "true").dataset.assaySample;

    function show() {
        const screening = mode === "qc";
        const key = screening ? "accepted_group_mean" : "raw_group_mean";
        const scale = Math.max(...Object.values(data.groups).flatMap(group => [group.raw_group_mean, group.accepted_group_mean]));
        const max = Math.ceil(scale * 10) / 10;
        for (const name of ["A","B"]) {
            const keyName = name.toLowerCase();
            const value = data.groups[name][key];
            get("assay-" + keyName).style.setProperty("--share", 100 * value / max + "%");
            get("assay-" + keyName + "-mean").textContent = value.toFixed(3);
        }
        get("assay-order").textContent = data.groups.A[key] > data.groups.B[key] ?
            local("Group A has the higher mean.", "A 组均值更高。") : local("Group B has the higher mean.", "B 组均值更高。");
        for (const button of modes) button.setAttribute("aria-pressed", String(button.dataset.assayMode === mode));
        for (const button of choices) button.setAttribute("aria-pressed", String(button.dataset.assaySample === sample));
        const row = data.audit.find(row => row.sample === sample);
        readings.replaceChildren(...row.raw_readings.map(value => {
            const node = document.createElement("span");
            node.textContent = value.toFixed(2);
            node.dataset.exceeds = String(value > data.upper_limit);
            return node;
        }));
        get("assay-cv").textContent = row.cv === null ? "—" : (row.cv * 100).toFixed(1) + "%";
        get("assay-membership").textContent = screening && row.flags.length ?
            local("Excluded from the current mean", "当前未纳入汇总") : local("Included in the current mean", "当前纳入汇总");
        get("assay-reason").textContent = row.flags.length ? row.flags.map(flag => local(...reasons[flag])).join(" · ") :
            local("Passes both checks", "通过两项筛查");
    }
    for (const button of modes) button.addEventListener("click", () => { mode = button.dataset.assayMode; show(); });
    for (const button of choices) button.addEventListener("click", () => { sample = button.dataset.assaySample; show(); });
    window.addEventListener("portfolio:language", show);
    show();
})();
