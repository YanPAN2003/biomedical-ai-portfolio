"use strict";

(() => {
    const menu=document.getElementById("field-picker");
    const image=document.getElementById("field-example");
    const display={
        worst_dino:["Lowest DINOv2 Dice","DINOv2 Dice 最低"],
        largest_dino_loss:["Largest DINOv2 loss versus OpenCV","DINOv2 相对 OpenCV 最大差距"],
    };
    function language() {
        const index=window.PortfolioLocale.language==="zh"?1:0;
        document.title=index?"显微模型外部迁移复核｜潘彦":"External Microscopy Transfer | Yan Pan";
        for (const option of menu.options) option.textContent=display[option.value][index];
    }
    menu.addEventListener("change",()=>{
        const file=menu.value+".png";
        image.src=file;
        document.getElementById("field-figure-link").href=file;
        document.getElementById("field-id").textContent=menu.selectedOptions[0].dataset.field;
    });
    window.addEventListener("portfolio:language",language);
    language();
})();
