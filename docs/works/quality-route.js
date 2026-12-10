"use strict";

(() => {
    const target = document.querySelector("[data-quality-route]");
    const routes = [
        ["clinical-data-uat", "walkthrough", "Clinical data release", "临床数据放行", "Trace a flagged record through correction and release.", "追踪一条异常记录从修正到放行。"],
        ["lab-batch-review", "demo", "Laboratory batch review", "实验室批次复核", "Inspect a well and compare the recheck.", "定位异常孔位，再对照复检结果。"],
        ["qc-agent", "replay", "AI evidence review", "AI 工具证据复核", "Compare what each workflow detects and cites.", "对照两种流程检出和引用的证据。"],
    ];
    const nav = document.createElement("nav");
    nav.className = "quality-route";
    nav.setAttribute("aria-label", "Quality assurance demos / 数据质控演示");

    function display() {
        const zh = document.documentElement.lang.startsWith("zh");
        for (const node of nav.children) {
            const route = routes[Number(node.dataset.index)];
            node.firstElementChild.textContent = route[zh ? 3 : 2];
            node.lastElementChild.textContent = route[zh ? 5 : 4];
        }
    }

    for (const [i, [slug, anchor]] of routes.entries()) {
        const active = slug === target.dataset.qualityRoute;
        const node = document.createElement(active ? "span" : "a");
        node.dataset.index = i;
        if (active) node.setAttribute("aria-current", "page");
        else node.href = "../" + slug + "/#" + anchor;
        node.append(document.createElement("strong"), document.createElement("span"));
        nav.append(node);
    }
    target.append(nav);
    display();
    window.addEventListener("portfolio:language", display);
})();
