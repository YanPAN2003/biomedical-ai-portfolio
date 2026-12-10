"use strict";
const stages = JSON.parse(document.getElementById("uat-cover-data").textContent);
const controls = Array.from(document.querySelectorAll("[data-uat-stage]"));
const stage = document.getElementById("uat-stage");
const play = document.getElementById("uat-play");
let timer;
function showStep(index) {
    const item = stages[index];
    const labels = {"uat-unit": item.unit, "uat-value": item.value, "uat-query-state": item.query_state,
                    "uat-open": item.open, "uat-gate": item.gate,
                    "uat-explanation": item.title + ". " + item.note};
    for (const [id, value] of Object.entries(labels)) document.getElementById(id).textContent = value;
    stage.dataset.gate = item.gate;
    controls.forEach((button, i) => button.setAttribute("aria-pressed", String(index === i)));
}
function stop() {
    window.clearInterval(timer);
    timer = undefined;
    play.textContent = "Play walkthrough";
}
controls.forEach((button, i) => button.addEventListener("click", () => {stop(); showStep(i);}));
play.addEventListener("click", () => {
    if (timer !== undefined) {stop(); return;}
    showStep(0);
    play.textContent = "Pause walkthrough";
    let next = 1;
    timer = window.setInterval(() => {
        showStep(next++);
        if (next === stages.length) stop();
    }, 1700);
});
