"use strict";

for (const section of document.querySelectorAll(".direction")) {
    const controls = section.querySelector(".direction-controls");
    const buttons = [...controls.querySelectorAll("button")];
    const panels = [...section.querySelectorAll(".direction-preview")];

    function select(button) {
        for (const candidate of buttons) {
            candidate.setAttribute("aria-pressed", String(candidate === button));
        }
        for (const panel of panels) panel.hidden = panel.id !== button.dataset.preview;
    }

    for (const [index, button] of buttons.entries()) {
        button.addEventListener("click", () => select(button));
        button.addEventListener("keydown", event => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
            event.preventDefault();
            const offset = event.key === "ArrowLeft" ? -1 : 1;
            const next = event.key === "Home" ? buttons[0] : event.key === "End" ? buttons.at(-1)
                : buttons[(index + offset + buttons.length) % buttons.length];
            select(next);
            next.focus();
        });
    }
    controls.hidden = false;
    section.querySelector(".direction-links").hidden = true;
}
