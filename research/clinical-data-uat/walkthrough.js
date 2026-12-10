"use strict";

const stages = JSON.parse(document.getElementById("uat-cover-data").textContent);
const controls = Array.from(document.querySelectorAll("[data-uat-stage]"));
const stage = document.getElementById("uat-stage");
const play = document.getElementById("uat-play");
const canvas = document.getElementById("uat-scene");
const ctx = canvas.getContext("2d");
const angle = document.getElementById("uat-angle");
const total = stages[0].open;
const columns = Math.ceil(Math.sqrt(total));
const rows = Math.ceil(total / columns);
const initiallyOpen = "#d77c48";
const closed = "#3aab9e";
const tr = value => window.PortfolioLocale.t(value);
let active = 0, yaw = Number(angle.value), timer, gesture, highlighted;

function renderScene() {
    const {width, height} = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const scale = Math.min(width / 11, height / 7.4);
    const a = yaw * Math.PI / 180;
    const s = Math.sin(a);
    const c = Math.cos(a);
    const project = ([x, y, z]) => ({
        x: width / 2 + (x * c - z * s) * scale,
        y: height * .55 + ((x * s + z * c) * .59 - y) * scale,
    });
    function polygon(vertices, fill, stroke) {
        const points = vertices.map(project);
        const path = new Path2D();
        path.moveTo(points[0].x, points[0].y);
        points.slice(1).forEach(p => path.lineTo(p.x, p.y));
        path.closePath();
        ctx.fillStyle = fill;
        ctx.fill(path);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1;
        ctx.stroke(path);
        return path;
    }
    const item = stages[active];
    const halfX = columns / 2 + .36;
    const halfZ = rows / 2 + .36;
    polygon([[-halfX,-.22,-halfZ],[halfX,-.22,-halfZ],[halfX,-.22,halfZ],[-halfX,-.22,halfZ]],
        "#142d47", "#345a79");
    highlighted = null;
    const cells = Array.from({length: total}, (_, index) => {
        const featured = index === total - 1;
        const isOpen = item.open > 0 && index >= total - item.open;
        return {
            x: index % columns - (columns - 1) / 2,
            z: Math.floor(index / columns) - (rows - 1) / 2,
            height: isOpen ? (featured ? 1.15 : .82) : .17,
            isOpen, featured,
        };
    }).sort((left, right) => (left.x-right.x)*s + (left.z-right.z)*c);
    for (const cell of cells) {
        const {x,z,height:y,isOpen,featured} = cell;
        const l=x-.36, r=x+.36, f=z-.36, b=z+.36;
        const top = isOpen ? initiallyOpen : closed;
        const side = isOpen ? "#8d422e" : "#1d655f";
        const shade = isOpen ? "#a85336" : "#26756d";
        const stroke = featured ? "#f1f7ff" : "#173650";
        const visibleX = s >= 0 ? r : l;
        const visibleZ = c >= 0 ? b : f;
        const wallX = polygon([[visibleX,0,f],[visibleX,0,b],[visibleX,y,b],[visibleX,y,f]], side, stroke);
        const wallZ = polygon([[l,0,visibleZ],[r,0,visibleZ],[r,y,visibleZ],[l,y,visibleZ]], shade, stroke);
        const roof = polygon([[l,y,f],[r,y,f],[r,y,b],[l,y,b]], top, stroke);
        if (featured) highlighted = {roof, wallX, wallZ, point: project([x,y,z])};
    }
    const p = highlighted.point;
    const labelY = Math.max(21, p.y - 34);
    ctx.strokeStyle = "#dceafa";
    ctx.beginPath();
    ctx.moveTo(p.x,p.y);
    ctx.lineTo(p.x,labelY+5);
    ctx.stroke();
    ctx.fillStyle = "#dceafa";
    ctx.font = "600 12px system-ui";
    ctx.textAlign = "center";
    ctx.fillText("R03",p.x,labelY);
}

function showStep(index) {
    active = index;
    const item = stages[index];
    const labels = {"uat-unit": item.unit, "uat-value": item.value, "uat-query-state": item.query_state,
                    "uat-open": item.open, "uat-gate": item.gate,
                    "uat-explanation": item.title + ". " + item.note};
    for (const [id, value] of Object.entries(labels)) document.getElementById(id).textContent = value;
    stage.dataset.gate = item.gate;
    canvas.dataset.openQueries = String(item.open);
    canvas.setAttribute("aria-label", tr("Synthetic query board. Rotate to inspect the raised open queries.") +
        " " + tr("Open queries") + " " + item.open + " · " + tr(item.gate));
    controls.forEach((button, i) => button.setAttribute("aria-pressed", String(index === i)));
    renderScene();
}

function stop() {
    window.clearInterval(timer);
    timer = undefined;
    play.textContent = "Play walkthrough";
}

function rotate(value) {
    yaw = ((value + 180) % 360 + 360) % 360 - 180;
    angle.value = String(Math.round(yaw));
    renderScene();
}

function focusRecord() {
    const record = document.getElementById("uat-record");
    record.focus({preventScroll:true});
    record.scrollIntoView({block:"nearest"});
}

controls.forEach((button, i) => button.addEventListener("click", () => {stop(); showStep(i);}));
play.addEventListener("click", () => {
    if (timer !== undefined) {stop(); return;}
    showStep(0);
    play.textContent = "Pause walkthrough";
    let next = 1;
    timer = window.setInterval(() => {
        showStep(next++);
        if (next === stages.length) {
            window.clearInterval(timer);
            timer = window.setTimeout(stop, 1700);
        }
    }, 1700);
});

angle.addEventListener("input", () => rotate(Number(angle.value)));
document.getElementById("uat-inspect").addEventListener("click", focusRecord);
canvas.addEventListener("pointerdown", event => {
    gesture = {x:event.clientX, startX:event.clientX, startY:event.clientY, moved:false};
    canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("pointermove", event => {
    if (!gesture) return;
    if (Math.hypot(event.clientX-gesture.startX,event.clientY-gesture.startY)>5) gesture.moved=true;
    if (gesture.moved) rotate(yaw + (event.clientX-gesture.x)*.65);
    gesture.x = event.clientX;
});
canvas.addEventListener("pointerup", event => {
    if (gesture && !gesture.moved && highlighted) {
        const rect = canvas.getBoundingClientRect();
        const scale = window.devicePixelRatio || 1;
        const x = (event.clientX-rect.left)*scale, y = (event.clientY-rect.top)*scale;
        const {roof,wallX,wallZ} = highlighted;
        if ([roof,wallX,wallZ].some(path => ctx.isPointInPath(path, x, y))) focusRecord();
    }
    gesture = null;
});
canvas.addEventListener("pointercancel", () => {gesture = null;});
new ResizeObserver(renderScene).observe(canvas);
window.addEventListener("portfolio:language", () => showStep(active));
showStep(0);
