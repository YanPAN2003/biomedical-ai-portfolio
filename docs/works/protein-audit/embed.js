"use strict";

window.addEventListener("message", (event) => {
    if (event.origin !== window.location.origin || event.data?.type !== "structure-viewer-size") return;
    const height = event.data.height;
    if (!Number.isInteger(height) || height < 350 || height > 900) return;
    const frame = Array.from(document.querySelectorAll("iframe[data-structure-viewer]"))
        .find((candidate) => candidate.contentWindow === event.source);
    if (frame) frame.style.height = height + "px";
});
