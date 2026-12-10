"use strict";

const comparison = JSON.parse(document.getElementById("model-comparison-data").textContent);
const field = document.getElementById("model-field");
const alternative = document.getElementById("model-alternative");

function displayComparison() {
    const group = field.value;
    const method = alternative.value;
    const scores = comparison[group];
    document.getElementById("model-input").src = `model-comparison/${group}-input.png`;
    for (const [panel, key] of [["left", "tiny_unet"], ["right", method]]) {
        document.getElementById("model-" + panel).src = `model-comparison/${group}-${key}.png`;
        document.getElementById("model-" + panel + "-dice").textContent = scores[key].dice;
        document.getElementById("model-" + panel + "-small").textContent = scores[key].small;
    }
    document.getElementById("model-right-name").textContent = alternative.selectedOptions[0].text;
}

field.addEventListener("change", displayComparison);
alternative.addEventListener("change", displayComparison);
displayComparison();
