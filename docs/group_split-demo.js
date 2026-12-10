"use strict";

(() => {
    const get = id => document.getElementById(id);
    const data = JSON.parse(get("split-data").textContent);
    const canvas = get("split-grid");
    const ctx = canvas.getContext("2d");
    const select = get("split-subject");
    const buttons = [...document.querySelectorAll("[data-split]")];
    const train = "#72c8ed", test = "#f2a4c7", shared = "#d8a049";
    let mode = "row_split";

    const subjectId = n => String(n + 1).padStart(2, "0");
    const local = (en, zh) => document.documentElement.lang.startsWith("zh") ? zh : en;
    select.replaceChildren(...data.cases.row_split.groups.map((_, i) => new Option(subjectId(i), i)));
    select.value = data.default_subject;

    function draw() {
        const {width} = canvas.getBoundingClientRect();
        const scale = devicePixelRatio || 1, cell = width / 10;
        canvas.width = canvas.height = Math.round(width * scale);
        ctx.setTransform(scale, 0, 0, scale, 0, 0);
        for (const [subject, rows] of data.cases[mode].groups.entries()) {
            const x = subject % 10 * cell, y = Math.floor(subject / 10) * cell;
            const hasShared = rows.some(Boolean) && rows.some(row => !row);
            const selected = subject === Number(select.value);
            ctx.fillStyle = selected ? "#34536f" : "#20384e";
            ctx.fillRect(x + 1.5, y + 1.5, cell - 3, cell - 3);
            if (hasShared || selected) {
                ctx.lineWidth = selected ? 2 : 1;
                ctx.strokeStyle = selected ? "#fff3da" : shared;
                ctx.strokeRect(x + 1.5, y + 1.5, cell - 3, cell - 3);
            }
            for (const [i, row] of rows.entries()) {
                ctx.fillStyle = row ? test : train;
                ctx.beginPath();
                const cx = x + cell * (i % 2 ? .68 : .32), cy = y + cell * (i >= 2 ? .68 : .32);
                ctx.arc(cx, cy, cell * .097, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }

    function show() {
        const run = data.cases[mode];
        const subject = Number(select.value);
        get("split-overlap").textContent = run.overlapping_groups;
        get("split-accuracy").textContent = Math.round(run.accuracy * 100) + "%";
        get("split-records").replaceChildren(...run.groups[subject].map((sample, i) => {
            const line = document.createElement("li");
            const name = document.createElement("strong");
            name.textContent = local("Repeat ", "重复记录 ") + (i + 1);
            const value = document.createElement("span");
            if (sample) {
                const matched = sample.neighbor === subject ?
                    local("same subject", "同一对象") : local("subject ", "对象 ") + subjectId(sample.neighbor);
                value.textContent = local("Test → nearest training record: ", "测试 → 最近训练记录：") + matched +
                    " · " + (sample.correct ? local("correct", "预测正确") : local("incorrect", "预测错误"));
            } else value.textContent = local("Training", "训练");
            line.append(name, value);
            return line;
        }));
        for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset.split === mode));
        draw();
    }

    canvas.addEventListener("click", event => {
        const bounds = canvas.getBoundingClientRect(), cell = bounds.width / 10;
        const col = Math.floor((event.clientX - bounds.left) / cell);
        const row = Math.floor((event.clientY - bounds.top) / cell);
        if (row >= 0 && row < 10 && col >= 0 && col < 10) {
            select.value = 10 * row + col;
            show();
        }
    });
    for (const button of buttons) button.addEventListener("click", () => { mode = button.dataset.split; show(); });
    select.addEventListener("change", show);
    window.addEventListener("portfolio:language", show);
    new ResizeObserver(draw).observe(canvas);
    show();
})();
