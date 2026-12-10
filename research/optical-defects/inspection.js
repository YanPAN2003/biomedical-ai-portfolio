"use strict";

(() => {
    const get = id => document.getElementById(id);
    const data = JSON.parse(get("inspection-data").textContent);
    const select = get("inspection-case");
    const button = get("inspection-recal");
    const img = get("inspection-image");
    const ctx = get("inspection-overlay").getContext("2d");
    const colors = {opencv:"#32d2fb", light_cnn:"#fd95b6"};
    const local = (en, zh) => document.documentElement.lang.startsWith("zh") ? zh : en;
    let recalibrated = false;

    function draw(fixture) {
        ctx.clearRect(0, 0, 96, 96);
        ctx.fillStyle = "#ffe292";
        for (const [y, x] of fixture.truth) ctx.fillRect(x,y,1,1);
        for (const [method, entry] of Object.entries(fixture.methods)) {
            const [x, y] = entry.peak;
            const r = method === "opencv" ? 6 : 4;
            ctx.strokeStyle = colors[method];
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x - r, y); ctx.lineTo(x + r, y);
            ctx.moveTo(x, y - r); ctx.lineTo(x, y + r);
            ctx.stroke();
        }
    }

    function show() {
        const fixture = data.fixtures[select.value];
        const adapted = recalibrated && fixture.view === "shifted";
        const gates = adapted ? data.shift_gates : data.gates;
        const name = "review-" + select.value + ".png";
        if (img.getAttribute("src") !== name) img.src = name;
        button.disabled = fixture.view !== "shifted";
        button.setAttribute("aria-pressed", String(adapted));
        get("inspection-truth").textContent = local("Field ", "视野 ") + fixture.group + " · " +
            (fixture.truth.length ? local("Reference defect: ", "参考缺陷：") + fixture.truth.length + " px" : local("No reference defect", "无参考缺陷"));
        for (const [method, entry] of Object.entries(fixture.methods)) {
            const alert = adapted ? entry.recalibrated : entry.initial;
            get("inspection-" + method + "-score").textContent = entry.score.toFixed(3) + " / " + gates[method].toFixed(3);
            get("inspection-" + method + "-error").textContent = entry.error === null ? "—" : entry.error.toFixed(1) + " px";
            const status = get("inspection-" + method + "-alert");
            status.textContent = alert ? local("Yes", "有") : local("No", "无");
            status.dataset.alert = String(alert);
        }
        const note = fixture.truth.length ?
            local("A peak can be close to the defect even when its score stays below the alert threshold.",
                "峰值靠近缺陷，仍可能因分数低于门槛而不报警。") :
            local("A peak is always reported for inspection. With no true defect, an alert is a false alarm.",
                "每张图都可以查看响应峰值。无真实缺陷时，报警即为误报。");
        get("inspection-note").textContent = note;
        draw(fixture);
    }

    select.addEventListener("change", show);
    button.addEventListener("click", () => { recalibrated = !recalibrated; show(); });
    window.addEventListener("portfolio:language", show);
    show();
})();
