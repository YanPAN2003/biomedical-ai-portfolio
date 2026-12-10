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
    const tr = value => window.PortfolioLocale.t(value);
    let active = "shifted";
    const render = (name) => {
        active = name;
        const result = data.cases[name];
        for (const button of buttons) {
            button.setAttribute("aria-pressed", String(button.dataset.case === name));
        }
        image.src = base + name + ".svg";
        image.alt = name === "aligned" ? "参考掩膜与待核验掩膜完全重叠" : "参考掩膜与待核验掩膜部分重叠";
        document.getElementById("offset").textContent =
            tr("{offset} 像素（{shift} mm）").replace("{offset}", result.offset_pixels[0]).replace("{shift}", result.origin_shift_mm[0]);
        document.getElementById("iou").textContent = result.iou.toFixed(3);
        document.getElementById("area").textContent =
            tr("两个掩膜各 {reference} 像素，重叠 {intersection} 像素，并集 {union} 像素。")
                .replace("{reference}", result.reference_pixels).replace("{intersection}", result.intersection_pixels)
                .replace("{union}", result.union_pixels);
    };
    render(active);
    window.addEventListener("portfolio:language", () => render(active));
    for (const button of buttons) {
        button.disabled = false;
        button.addEventListener("click", () => render(button.dataset.case));
    }
}
