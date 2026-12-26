"use strict";

for (const section of document.querySelectorAll(".direction")) {
    const controls = section.querySelector(".direction-controls");
    if (!controls) continue;
    const buttons = [...controls.querySelectorAll("button")];
    const panels = [...section.querySelectorAll(".direction-preview")];

    function select(button) {
        for (const candidate of buttons) {
            candidate.setAttribute("aria-pressed", String(candidate === button));
        }
        for (const panel of panels) panel.hidden = panel.id !== button.dataset.preview;
    }

    function choose(button) {
        select(button);
        history.replaceState(null, "", "#" + button.dataset.preview);
    }

    function showLinkedPreview() {
        const button = buttons.find(candidate => "#" + candidate.dataset.preview === location.hash);
        if (!button) return;
        select(button);
        section.scrollIntoView();
    }

    for (const [index, button] of buttons.entries()) {
        button.addEventListener("click", () => choose(button));
        button.addEventListener("keydown", event => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
            event.preventDefault();
            const offset = event.key === "ArrowLeft" ? -1 : 1;
            const next = event.key === "Home" ? buttons[0] : event.key === "End" ? buttons.at(-1)
                : buttons[(index + offset + buttons.length) % buttons.length];
            choose(next);
            next.focus();
        });
    }
    controls.hidden = false;
    const links = section.querySelector(".direction-links");
    if (links) links.hidden = true;
    showLinkedPreview();
    window.addEventListener("hashchange", showLinkedPreview);
}
