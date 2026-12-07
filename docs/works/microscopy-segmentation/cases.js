"use strict";
const examples = JSON.parse(document.getElementById("cases").textContent);
const buttons = [...document.querySelectorAll("[data-example]")];
const figure = document.getElementById("example");
const caption = document.getElementById("case-label");

function render(name) {
    const row = examples[name];
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.dataset.example === name));
    figure.src = row.image;
    figure.alt = row.label + "条件下的输入图、真值和两种方法的预测误差";
    caption.textContent = row.label + " · 测试组 " + row.group + " · 基线 Dice " +
        row.otsu_dice.toFixed(3) + " · U-Net Dice " + row.unet_dice.toFixed(3);
}
for (const b of buttons) b.addEventListener("click", () => render(b.dataset.example));
render("combined");
