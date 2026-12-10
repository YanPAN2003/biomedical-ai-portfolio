"use strict";

(() => {
    const get = id => document.getElementById(id);
    const setting = get("mems-setting");
    const buttons = [...document.querySelectorAll("[data-mems-mode]")];
    const drawing = get("mems-schematic");
    let mode = "spring";
    const saved = {spring: "4", gap: "3"};
    let report;

    function local(en, zh) {
        return document.documentElement.lang.startsWith("zh") ? zh : en;
    }

    function display() {
        if (!report) return;
        const spring = mode === "spring";
        const key = spring ? "spring_n_m" : "gap_um";
        const rows = spring ? report.stiffness_sweep : report.gap_sweep_at_4_n_m;
        const row = rows.find(row => String(row[key]) === setting.value);
        const gap = spring ? report.baseline_gap_um : row.gap_um;
        const maxGap = Math.max(...report.gap_sweep_at_4_n_m.map(row => row.gap_um));
        const maxMotion = Math.max(...report.stiffness_sweep.map(row => row.displacement_um_per_g));
        get("mems-setting-label").textContent = spring ? local("Spring stiffness", "弹簧刚度") : local("Electrode gap", "电极间隙");
        get("mems-config").textContent = spring ? local("Fixed gap ", "固定间隙 ") + gap + " µm"
            : local("Fixed spring stiffness 4 N/m", "固定刚度 4 N/m");
        get("mems-sensitivity").textContent = row.differential_ff_per_g.toFixed(2);
        get("mems-frequency").textContent = row.frequency_hz.toFixed(0);
        get("mems-motion").textContent = row.displacement_um_per_g.toFixed(3);
        drawing.style.setProperty("--gap", (gap / maxGap * 31 + 7) + "%");
        drawing.style.setProperty("--motion", (row.displacement_um_per_g / maxMotion * 12) + "%");
    }

    function select(next) {
        mode = next;
        const spring = mode === "spring";
        const key = spring ? "spring_n_m" : "gap_um";
        const unit = spring ? "N/m" : "µm";
        const rows = spring ? report.stiffness_sweep : report.gap_sweep_at_4_n_m;
        setting.replaceChildren(...rows.map(row => new Option(row[key] + " " + unit, row[key])));
        setting.value = saved[mode];
        buttons.forEach(button => button.setAttribute("aria-pressed", String(button.dataset.memsMode === mode)));
        display();
    }

    for (const button of buttons) button.addEventListener("click", () => {
        if (report) select(button.dataset.memsMode);
    });
    setting.addEventListener("change", () => { saved[mode] = setting.value; display(); });
    window.addEventListener("portfolio:language", display);
    fetch("result.json").then(response => {
        if (!response.ok) throw Error("Model results unavailable");
        return response.json();
    }).then(value => {
        report = value;
        select(mode);
        setting.disabled = false;
    }).catch(() => {
        get("mems-config").textContent = local("See the static results below.", "请查看下方的静态结果。");
    });
})();
