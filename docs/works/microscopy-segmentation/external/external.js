"use strict";

(() => {
    const menu = document.getElementById("field-picker");
    const source = document.getElementById("field-source");
    const overlay = document.getElementById("field-layer");
    const stage = document.getElementById("compare-images");
    const range = document.getElementById("overlay-split");
    const modelGroup = document.getElementById("exhibit-models");
    const buttons = [...modelGroup.querySelectorAll("button")];
    const display = {
        worst_dino: ["Case 1 · Lowest DINOv2 Dice", "示例 1 · DINOv2 重叠最低"],
        largest_dino_loss: ["Case 2 · Largest gap versus OpenCV", "示例 2 · 与 OpenCV 差距最大"],
    };
    let method = "frozen_dino";
    let revision = 0;
    let startX = null;

    function language() {
        const zh = window.PortfolioLocale.language === "zh";
        document.title = zh ? "显微图像分割｜潘彦" : "Microscopy Segmentation | Yan Pan";
        for (const option of menu.options) option.textContent = display[option.value][zh ? 1 : 0];
        modelGroup.setAttribute("aria-label", zh ? "分割方法" : "Segmentation method");
        source.alt = zh ? "原始荧光显微图像" : "Original fluorescence microscopy field";
        overlay.alt = zh ? "同一视野的模型标注" : "Model error overlay on the same microscopy field";
    }

    function split() {
        stage.style.setProperty("--split", range.value + "%");
    }

    async function update() {
        const id = ++revision;
        const name = menu.value;
        const files = [name + "-source.png", name + "-" + method + ".png"];
        for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset.overlay === method));
        stage.setAttribute("aria-busy", "true");
        try {
            await Promise.all(files.map(async file => {
                const img = new Image();
                img.src = file;
                await img.decode();
            }));
            if (id !== revision) return;
            source.src = files[0];
            overlay.src = files[1];
            document.getElementById("field-id").textContent = menu.selectedOptions[0].dataset.field;
            document.getElementById("field-figure-link").href = name + ".png";
            stage.dataset.ready = "true";
        } catch {
            if (id !== revision) return;
            stage.dataset.ready = "false";
            document.getElementById("field-figure-link").href = name + ".png";
        } finally {
            if (id === revision) stage.removeAttribute("aria-busy");
        }
    }

    function moveDivider(event) {
        const box = stage.getBoundingClientRect();
        range.value = Math.round(100 * (event.clientX - box.left) / box.width);
        split();
    }
    range.addEventListener("input", split);
    stage.addEventListener("pointerdown", event => {
        if (!event.isPrimary || event.button !== 0) return;
        startX = event.clientX;
        stage.setPointerCapture(event.pointerId);
        if (event.pointerType === "mouse") moveDivider(event);
    });
    stage.addEventListener("pointermove", event => {
        if (startX !== null && stage.hasPointerCapture(event.pointerId) &&
            (event.pointerType === "mouse" || Math.abs(event.clientX-startX) > 5)) moveDivider(event);
    });
    stage.addEventListener("lostpointercapture", () => { startX = null; });
    menu.addEventListener("change", update);
    for (const button of buttons) button.addEventListener("click", () => {
        method = button.dataset.overlay;
        update();
    });
    menu.disabled = range.disabled = false;
    modelGroup.hidden = false;
    window.addEventListener("portfolio:language", language);
    language();
    split();
    update();
})();
