"use strict";

(() => {
    const get = id => document.getElementById(id);
    const data = JSON.parse(get("mask-replay-data").textContent);
    const slider = get("mask-offset");
    const moving = get("mask-moving");

    function show() {
        const offset = Number(slider.value);
        const row = data[offset];
        moving.setAttribute("transform", "translate(" + offset + " 0)");
        const offsetLabel = offset + " px · " + row.shift_mm.toFixed(1) + " mm";
        get("mask-offset-value").textContent = offsetLabel;
        slider.setAttribute("aria-valuetext", offsetLabel);
        get("mask-iou").textContent = row.iou.toFixed(3);
        get("mask-area").textContent = row.reference_pixels + " px";
        get("mask-intersection").textContent = row.intersection_pixels + " / " + row.union_pixels + " px";
        get("mask-outside").textContent = row.outside + " px";
    }

    slider.addEventListener("input", show);
    get("mask-reset").addEventListener("click", () => { slider.value = "0"; show(); });
    get("mask-example").addEventListener("click", () => { slider.value = "12"; show(); });
    show();
})();
