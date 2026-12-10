"use strict";

(() => {
    const data = JSON.parse(document.getElementById("pulse-data").textContent);
    const canvas = document.getElementById("pulse-chart");
    const ctx = canvas.getContext("2d");
    const buttons = [...document.querySelectorAll("[data-pulse-case]")];
    const full = document.getElementById("pulse-full");
    let active = 0;

    function draw() {
        const {width, height} = canvas.getBoundingClientRect();
        const scale = window.devicePixelRatio || 1;
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        const showAll = full.getAttribute("aria-pressed") === "true";
        const [start, end] = showAll ? [0, data.duration] : [1.84, 2.58];
        const left = 15, right = width - 17, top = 13, bottom = height - 28;
        const x = time => left + (time - start) / (end - start) * (right - left);
        const y = amplitude => bottom - (amplitude + .2) / 1.5 * (bottom - top);
        const item = data.cases[active];

        function line(x1, y1, x2, y2, color, dash = []) {
            ctx.beginPath();
            ctx.setLineDash(dash);
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.strokeStyle = color;
            ctx.stroke();
        }

        ctx.font = "11px system-ui";
        ctx.textAlign = "center";
        ctx.fillStyle = "#344c64";
        const ticks = showAll ? [0, 1, 2, 3, 4, 5, 6] : [1.9, 2.05, 2.21, 2.36, 2.5];
        for (const time of ticks) {
            line(x(time), top, x(time), bottom, "#dbe5ee");
            ctx.fillText(time.toFixed(showAll ? 0 : 2), x(time), height - 10);
        }
        ctx.fillText("s", right, height - 10);
        if (item.missing_seconds) {
            ctx.fillStyle = "#ffe5d9";
            const [from, to] = item.missing_seconds;
            ctx.fillRect(x(from), top, x(to) - x(from), bottom - top);
        }
        for (const truth of data.truth.filter(t => start <= t && t <= end)) {
            line(x(truth), top, x(truth), bottom, "#79529d", [4, 3]);
        }

        ctx.save();
        ctx.beginPath();
        ctx.rect(left, top, right - left, bottom - top);
        ctx.clip();
        ctx.beginPath();
        ctx.setLineDash([]);
        let segment = false;
        for (const [time, value] of item.samples) {
            if (value === null) { segment = false; continue; }
            if (segment) ctx.lineTo(x(time), y(value)); else ctx.moveTo(x(time), y(value));
            segment = true;
        }
        ctx.strokeStyle = "#274866";
        ctx.lineWidth = 1.7;
        ctx.stroke();
        if (item.sample_hz === 12) {
            ctx.fillStyle = "#547894";
            for (const [time, value] of item.samples) {
                if (value === null || time < start || time > end) continue;
                ctx.beginPath();
                ctx.arc(x(time), y(value), 2.4, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        for (const detected of item.detected_seconds.filter(t => start <= t && t <= end)) {
            line(x(detected), top, x(detected), bottom, "#067d72");
            ctx.beginPath();
            ctx.arc(x(detected), bottom - 3, 4, 0, Math.PI * 2);
            ctx.fillStyle = "#067d72";
            ctx.fill();
        }
        ctx.restore();
    }

    function show() {
        const item = data.cases[active];
        const zh = document.documentElement.lang.startsWith("zh");
        buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(i === active)));
        document.getElementById("pulse-event").textContent = item.focus_detection === null ?
            (zh ? "漏检" : "Missed") : item.focus_detection.toFixed(3) + " s";
        document.getElementById("pulse-count").textContent = item.matches + "/" + data.truth.length;
        document.getElementById("pulse-error").textContent = item.mean_error_ms.toFixed(1) + " ms";
        draw();
    }

    for (const [i, button] of buttons.entries()) button.addEventListener("click", () => { active = i; show(); });
    full.addEventListener("click", () => {
        full.setAttribute("aria-pressed", String(full.getAttribute("aria-pressed") !== "true"));
        draw();
    });
    new ResizeObserver(draw).observe(canvas);
    window.addEventListener("portfolio:language", show);
    show();
})();
