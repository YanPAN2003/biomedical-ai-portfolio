"use strict";

(() => {
    const root = document.documentElement;
    const source = root.lang.startsWith("zh") ? "zh" : "en";
    const base = new URL(".", document.currentScript.src);
    const key = "portfolio-language";
    const known = value => value === "en" || value === "zh";
    const normalized = value => value.trim().replace(/\s+/g, " ");
    const excluded = "script,style,pre,code,svg,.language-switch";
    const attributes = ["aria-label", "title", "alt", "placeholder"];
    const textSources = new WeakMap();
    const attributeSources = new WeakMap();
    const catalogs = {};
    let language = source;

    function preference() {
        const explicit = new URLSearchParams(location.search).get("lang");
        if (known(explicit)) return explicit;
        try {
            const stored = localStorage.getItem(key);
            if (known(stored)) return stored;
        } catch {
            // Links also carry the preference when storage is unavailable.
        }
        return null;
    }

    function translate(value) {
        const translation = catalogs[language]?.[normalized(value)];
        return typeof translation === "string"
            ? value.match(/^\s*/)[0] + translation + value.match(/\s*$/)[0]
            : value;
    }

    function translateText(node) {
        if (!node.parentElement || node.parentElement.closest(excluded)) return;
        const record = textSources.get(node);
        const original = record && record.output === node.data ? record.original : node.data;
        const output = translate(original);
        textSources.set(node, {original, output});
        if (node.data !== output) node.data = output;
    }

    function translateAttributes(element) {
        if (element.closest(excluded)) return;
        const records = attributeSources.get(element) || {};
        for (const attr of attributes) {
            const value = element.getAttribute(attr);
            if (!value) continue;
            const original = records[attr]?.output === value ? records[attr].original : value;
            const output = translate(original);
            records[attr] = {original, output};
            if (value !== output) element.setAttribute(attr, output);
        }
        attributeSources.set(element, records);
    }

    function patch(subtree) {
        if (subtree.nodeType === Node.TEXT_NODE) {
            translateText(subtree);
            return;
        }
        if (subtree.nodeType !== Node.ELEMENT_NODE || subtree.closest(excluded)) return;
        const text = document.createTreeWalker(subtree, NodeFilter.SHOW_TEXT);
        while (text.nextNode()) translateText(text.currentNode);
        translateAttributes(subtree);
        for (const element of subtree.querySelectorAll("[aria-label],[title],[alt],[placeholder]")) {
            translateAttributes(element);
        }
    }

    function updateLinks() {
        let useQuery = false;
        try { useQuery = localStorage.getItem(key) !== language; } catch { useQuery = true; }
        for (const link of document.querySelectorAll("a[href]:not([download])")) {
            const href = link.getAttribute("href");
            if (href.startsWith("#")) continue;
            const url = new URL(href, location.href);
            if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname) ||
                !/(?:\/|\.html)$/.test(url.pathname)) continue;
            if (useQuery || link.hasAttribute("data-explicit-language")) url.searchParams.set("lang", language);
            else url.searchParams.delete("lang");
            link.href = url.href;
        }
        for (const frame of document.querySelectorAll("iframe[data-structure-viewer]")) {
            frame.contentWindow?.postMessage({type: "portfolio:language", language}, base.origin);
        }
    }

    function apply(next) {
        language = next;
        root.lang = next === "zh" ? "zh-Hans" : "en";
        root.dataset.language = next;
        const title = document.querySelector("title");
        if (title) patch(title);
        patch(document.body);
        updateLinks();
        for (const button of document.querySelectorAll("[data-language-choice]")) {
            button.setAttribute("aria-pressed", String(button.dataset.languageChoice === next));
        }
        window.dispatchEvent(new CustomEvent("portfolio:language", {detail: next}));
    }

    function choose(next) {
        try { localStorage.setItem(key, next); } catch { /* URL fallback */ }
        const url = new URL(location.href);
        url.searchParams.set("lang", next);
        history.replaceState(history.state, "", url);
        apply(next);
    }

    const embedded = window.parent !== window;
    function addControl() {
        let group = document.querySelector(".language-switch");
        const header = document.querySelector("header.mast");
        if (!group && !embedded && header) {
            group = document.createElement("div");
            group.className = "language-switch";
            group.setAttribute("role", "group");
            group.setAttribute("aria-label", "Language / 语言");
            for (const [choice, label] of [["en", "English"], ["zh", "中文"]]) {
                const button = document.createElement("button");
                button.type = "button";
                button.textContent = label;
                button.lang = choice === "zh" ? "zh-Hans" : "en";
                button.dataset.languageChoice = choice;
                group.append(button);
            }
            header.append(group);
        }
        group?.querySelectorAll("button").forEach(button => {
            const choice = button.dataset.languageChoice || button.id.slice(-2);
            if (!known(choice)) return;
            button.dataset.languageChoice = choice;
            button.addEventListener("click", () => choose(choice));
        });
    }

    const initial = preference();
    if (new URLSearchParams(location.search).has("lang") && initial) {
        try { localStorage.setItem(key, initial); } catch { /* URL fallback */ }
    }
    let inherited;
    window.addEventListener("message", event => {
        const data = event.data;
        if (!embedded || event.source !== window.parent || event.origin !== base.origin ||
            data?.type !== "portfolio:language" || !known(data.language)) return;
        inherited = data.language;
        if (window.PortfolioLocale.ready) apply(inherited);
    });
    window.PortfolioLocale = {
        get language() { return language; },
        t: translate,
        ready: false,
    };
    document.addEventListener("DOMContentLoaded", async () => {
        addControl();
        const gauge = Boolean(document.getElementById("measurement-data"));
        if (!gauge) {
            await Promise.all(["en", "zh"].map(async locale => {
                try {
                    const response = await fetch(new URL("locales/" + locale + ".json", base));
                    if (response.ok) catalogs[locale] = await response.json();
                } catch { /* Keep the source copy readable. */ }
            }));
        }
        window.PortfolioLocale.ready = true;
        const current = inherited || preference() || source;
        if (!embedded && !preference()) {
            try { localStorage.setItem(key, current); } catch { /* URL fallback */ }
        }
        apply(current);
        new MutationObserver(mutations => {
            for (const mutation of mutations) {
                if (mutation.type === "characterData") translateText(mutation.target);
                if (mutation.type === "attributes") translateAttributes(mutation.target);
                for (const added of mutation.addedNodes) patch(added);
            }
        }).observe(document.body, {
            subtree: true, childList: true, characterData: true, attributes: true,
            attributeFilter: attributes,
        });
        for (const frame of document.querySelectorAll("iframe[data-structure-viewer]")) {
            frame.addEventListener("load", updateLinks);
        }
        window.addEventListener("pageshow", event => {
            if (event.persisted) apply(preference() || source);
        });
    });
})();
