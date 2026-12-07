"use strict";

const repository = document.querySelector("[data-repository]");
if (repository) {
    repository.href = "https://github.com/YanPAN2003/biomedical-ai-portfolio";
    repository.hidden = false;
}

const maskCase = document.querySelector("[data-case-root]");
if (maskCase) {
    initializeCase().catch(() => {
        document.getElementById("area").textContent = "示例结果未加载。刷新页面，或打开附带的结构化结果。";
        const source = document.createElement("a");
        source.href = maskCase.dataset.caseRoot + "result.json";
        source.textContent = "查看 JSON";
        document.getElementById("case-results").append(source);
    });
}

async function initializeCase() {
    const base = maskCase.dataset.caseRoot;
    const buttons = Array.from(maskCase.querySelectorAll("[data-case]"));
    const response = await fetch(base + "result.json");
    if (!response.ok) throw new Error("Example unavailable");
    const data = await response.json();
    const image = document.getElementById("overlay");
    document.getElementById("spacing").textContent = data.spacing_mm + " mm";
    const render = (name) => {
        const result = data.cases[name];
        for (const button of buttons) {
            button.setAttribute("aria-pressed", String(button.dataset.case === name));
        }
        image.src = base + name + ".svg";
        image.alt = name === "aligned" ? "参考掩膜与待核验掩膜完全重叠" : "参考掩膜与待核验掩膜部分重叠";
        document.getElementById("offset").textContent =
            result.offset_pixels[0] + " 像素（" + result.origin_shift_mm[0] + " mm）";
        document.getElementById("iou").textContent = result.iou.toFixed(3);
        document.getElementById("area").textContent =
            "两个掩膜各 " + result.reference_pixels + " 像素，重叠 " +
            result.intersection_pixels + " 像素，并集 " + result.union_pixels + " 像素。";
    };
    render("shifted");
    for (const button of buttons) {
        button.disabled = false;
        button.addEventListener("click", () => render(button.dataset.case));
    }
}
