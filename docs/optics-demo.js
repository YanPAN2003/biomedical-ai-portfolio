"use strict";

(() => {
    const get = id => document.getElementById(id);
    const data = JSON.parse(get("optics-data").textContent);
    const selector = get("optics-choice");
    const zero = [25, 36, 58];
    const colors = {negative: [76, 174, 225], positive: [253, 168, 101]};

    function draw(id, values) {
        const ctx = get(id).getContext("2d");
        for (const [y, row] of values.entries()) {
            for (const [x, phase] of row.entries()) {
                const tone = colors[phase < 0 ? "negative" : "positive"];
                const weight = Math.min(1, Math.abs(phase));
                const channels = zero.map((base, c) => Math.round(base + (tone[c] - base) * weight));
                ctx.fillStyle = "rgb(" + channels.join(",") + ")";
                ctx.fillRect(x, y, 1, 1);
            }
        }
    }

    function show() {
        const selected = data.cases[selector.value];
        const error = selected.phase.map((row, y) => row.map((v, x) => {
            const delta = v - data.reference[y][x];
            return Math.atan2(Math.sin(delta), Math.cos(delta));
        }));
        draw("optics-recovered", selected.phase);
        draw("optics-error", error);
        get("optics-rmse").textContent = selected.rmse.toFixed(4) + " rad";
    }

    draw("optics-target", data.reference);
    selector.addEventListener("change", show);
    get("optics-reference").addEventListener("click", () => {
        selector.value = "180";
        show();
    });
    show();
})();
