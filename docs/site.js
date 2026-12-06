"use strict";

const links = document.querySelectorAll("[data-repository], [data-website]");
const host = window.location.hostname;
if (host.endsWith(".github.io")) {
    const account = host.slice(0, -".github.io".length);
    const project = location.pathname.split("/").filter(Boolean)[0];
    const repository = "https://github.com/" + account + "/" + project;
    const website = "https://" + host + "/" + project + "/";
    for (const link of links) {
        const url = link.hasAttribute("data-repository") ? repository : website;
        link.href = url;
        if (!link.textContent.trim()) link.textContent = url;
        link.hidden = false;
    }
    const printedLinks = document.querySelector("[data-public-links]");
    if (printedLinks) printedLinks.hidden = false;
}

document.querySelector("[data-print]")?.addEventListener("click", () => window.print());

const buttons = Array.from(document.querySelectorAll("[data-case]"));
if (buttons.length) {
    initializeCase().catch(() => {
        document.getElementById("area").textContent = "示例结果未加载。刷新页面，或打开附带的结构化结果。";
        const source = document.createElement("a");
        source.href = "example/result.json";
        source.textContent = "查看 JSON";
        document.getElementById("results").append(source);
    });
}

async function initializeCase() {
    const response = await fetch("example/result.json");
    if (!response.ok) throw new Error("Example unavailable");
    const data = await response.json();
    const image = document.getElementById("overlay");
    document.getElementById("spacing").textContent = data.spacing_mm + " mm";
    const render = (name) => {
        const result = data.cases[name];
        for (const button of buttons) {
            button.setAttribute("aria-pressed", String(button.dataset.case === name));
        }
        image.src = "example/" + name + ".svg";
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
