"use strict";

(() => {
    const E = id => document.getElementById(id);
    const data = JSON.parse(E("cycle-data").textContent);
    const slider = E("cycle-slider");
    const rest = E("cycle-rest"), load = E("cycle-load");
    const loadCeiling = (Math.ceil(Math.max(...data.readouts.flat()) * 10 / 3) + 1) * .3;

    function plot(canvas, last, ceiling, tickLabels) {
        const {width, height} = canvas.getBoundingClientRect();
        const dpi = devicePixelRatio || 1;
        canvas.width = Math.round(width * dpi);
        canvas.height = Math.round(height * dpi);
        const ctx = canvas.getContext("2d");
        ctx.setTransform(dpi, 0, 0, dpi, 0, 0);
        const top = 11, bottom = height - 25, left = 39, right = width - 17;
        const x = i => left + (right - left) * i / last;
        const y = v => bottom - (bottom - top) * v / ceiling;
        function trace(values, color, first = 0, dash = []) {
            if (!values.length) return;
            ctx.beginPath();
            ctx.setLineDash(dash);
            values.forEach((v, i) => i === 0 ? ctx.moveTo(x(first), y(v)) : ctx.lineTo(x(first + i), y(v)));
            ctx.strokeStyle = color;
            ctx.lineWidth = 2;
            ctx.stroke();
        }
        ctx.font = "11px system-ui";
        ctx.fillStyle = "#354e66";
        for (let i = 0; i <= 3; i++) {
            const v = ceiling * i / 3;
            trace(Array(last + 1).fill(v), "#e1ebf2");
            ctx.textAlign = "right";
            ctx.fillText(v.toFixed(1), left - 6, y(v) + 4);
        }
        for (const [i, label] of tickLabels) {
            ctx.textAlign = i === 0 ? "left" : i === last ? "right" : "center";
            ctx.fillText(label, x(i), bottom + 17);
        }
        return {trace, dot(i,v,color,r=4) {
            ctx.beginPath();
            ctx.arc(x(i), y(v), r, 0, Math.PI * 2);
            ctx.fillStyle = color;
            ctx.fill();
        }};
    }

    function show() {
        const cycle = Number(slider.value);
        const value = data.rest[cycle];
        const confirmed = cycle >= data.confirmation;
        const zh = document.documentElement.lang.startsWith("zh");
        let streak = 0;
        for (let i = cycle; i >= 0 && data.rest[i] > data.threshold; i--) streak++;
        E("cycle-number").textContent = cycle;
        E("cycle-error").textContent = value.toFixed(3) + " Ω";
        E("cycle-run").textContent = streak + " / " + data.required;
        E("cycle-status").textContent = confirmed ? (zh ? "已确认漂移" : "Drift confirmed") :
            streak > 0 ? (zh ? "等待确认" : "Awaiting confirmation") : (zh ? "未越界" : "Within limit");
        const history = plot(rest, data.rest.length - 1, 1.2, [0,8,15,17,23,27].map(i=>[i,i]));
        history.trace(Array(data.rest.length).fill(data.threshold), "#b24c29", 0, [4,3]);
        history.trace(data.rest.slice(0, cycle + 1), "#146e79");
        history.dot(cycle,value,confirmed ? "#b24c29" : "#146e79");
        const readouts = data.readouts[cycle];
        const path = plot(load, readouts.length - 1, loadCeiling,
            [[0, zh ? "起始卸载" : "Start"], [4, zh ? "最大载荷" : "Peak load"], [8, zh ? "结束卸载" : "End"]]);
        path.trace(readouts, "#245f8e");
        readouts.forEach((v,i)=>path.dot(i,v,"#245f8e",3));
        for (const [i, j] of data.impulses) {
            if (cycle === i) path.dot(j,readouts[j],"#c75028",5.5);
        }
    }

    for (const button of document.querySelectorAll("[data-cycle]")) {
        button.addEventListener("click", () => { slider.value = button.dataset.cycle; show(); });
    }
    slider.addEventListener("input", show);
    window.addEventListener("portfolio:language", show);
    const observer = new ResizeObserver(show);
    observer.observe(rest);
    observer.observe(load);
    show();
})();
