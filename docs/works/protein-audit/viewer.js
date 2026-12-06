"use strict";

const $ = (id) => document.getElementById(id);
const canvas = $("structure");
const context = canvas.getContext("2d");
const initial = {yaw: 29, pitch: -14, zoom: 115};
const legends = {
    trace: "蓝色：预测 Cα · 灰色：实验 Cα",
    error: "蓝色：位移较小 · 橙色：位移 ≥ 1 Å",
    confidence: "蓝色：pLDDT ≥ 90 · 绿色：70–90 · 橙色：低于 70",
};
let models = [];
let vertices = [];
let gesture = null;

function current() {
    return models[Number($("protein").value)];
}

function project(model, width, height) {
    const center = [0, 1, 2].map((k) => model.reference.reduce((sum,p) => sum + p[k], 0) / model.positions.length);
    const extent = Math.max(...model.reference.map((p) => Math.hypot(...p.map((v,k) => v - center[k]))));
    const scale = Math.min(width,height) * 0.40 * Number($("zoom").value) / 100 / extent;
    const a = Number($("yaw").value) * Math.PI / 180;
    const b = Number($("pitch").value) * Math.PI / 180;
    return (point) => {
        const [x,y,z] = point.map((v,k) => v - center[k]);
        const pz = -x*Math.sin(a) + z*Math.cos(a);
        const px = x*Math.cos(a) + z*Math.sin(a);
        const py = y*Math.cos(b) - pz*Math.sin(b);
        const depth = y*Math.sin(b) + pz*Math.cos(b);
        return {x: width/2 + px*scale, y: height/2 - py*scale, depth: depth/extent};
    };
}

function segments(points, model, reference) {
    let result = [];
    for (let i = 1; i < points.length; i++) {
        if (model.positions[i] - model.positions[i-1] === 1) {
            result.push({a:points[i-1],b:points[i],index:i,reference,depth:(points[i-1].depth+points[i].depth)/2});
        }
    }
    return result;
}

function color(model,line,mode) {
    if (line.reference) return "#a5b9cd";
    const stats = model.metrics[line.index];
    if (mode === "error" && stats.fitted_error_a >= 1) return "#ffad6d";
    if (mode === "confidence" && stats.plddt < 90) return stats.plddt < 70 ? "#ffad6d" : "#7ce6b2";
    return "#65ddf6";
}

function render() {
    if (!models.length) return;
    const model = current();
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width*ratio);
    canvas.height = Math.round(height*ratio);
    context.setTransform(ratio,0,0,ratio,0,0);
    const transform = project(model,width,height);
    vertices = model.prediction.map(transform);
    const lines = segments(vertices,model,false);
    if ($("reference").checked) lines.push(...segments(model.reference.map(transform),model,true));
    lines.sort((a,b) => (a.depth-b.depth) || (Number(b.reference)-Number(a.reference)));
    context.lineJoin = "round";
    context.lineCap = "round";
    const mode = $("scheme").value;
    for (const line of lines) {
        context.globalAlpha = line.reference ? .4 : Math.min(1,Math.max(.48,.78+line.depth*.26));
        context.strokeStyle = color(model,line,mode);
        context.lineWidth = line.reference ? 3.5 : Math.min(3.3,Math.max(1.4,2.2+line.depth));
        context.beginPath();
        context.moveTo(line.a.x,line.a.y);
        context.lineTo(line.b.x,line.b.y);
        context.stroke();
    }
    context.globalAlpha = 1;
    const positionIndex = Number($("position").value);
    const choice = vertices[positionIndex];
    if (choice) {
        context.fillStyle="#f4feff";
        context.strokeStyle="#1090ab";
        context.lineWidth=2.5;
        context.beginPath(); context.arc(choice.x,choice.y,4.2,0,Math.PI*2); context.fill(); context.stroke();
    }
    $("legend").textContent = legends[mode];
}

function updatePosition() {
    if (!models.length) return;
    const row = current().metrics[Number($("position").value)];
    $("plddt").textContent = row.plddt.toFixed(1);
    $("lddt").textContent = row.lddt_ca_100.toFixed(1) + " / 100";
    $("distance").textContent = row.fitted_error_a.toFixed(2) + " Å";
    render();
}

function updateProtein() {
    if (!models.length) return;
    const model = current();
    $("position").replaceChildren(...model.positions.map((pos,i) => new Option(String(pos),String(i))));
    const largest = model.metrics.reduce((best,row,i,all) => row.fitted_error_a>all[best].fitted_error_a?i:best,0);
    $("position").value = String(largest);
    $("overlay-label").textContent = model.pdb + " · " + model.chain + " · " + model.positions.length + " Cα · RMSD " + model.rmsd.toFixed(3) + " Å";
    updatePosition();
}

function rotate(dx,dy) {
    const yaw = Number($("yaw").value) + dx;
    const pitch = Number($("pitch").value) + dy;
    $("yaw").value = ((yaw + 180) % 360 + 360) % 360 - 180;
    $("pitch").value = Math.max(-85,Math.min(85,pitch));
    render();
}

$("protein").addEventListener("change",updateProtein);
$("position").addEventListener("change",updatePosition);
for (const id of ["yaw","pitch","zoom","scheme","reference"]) $(id).addEventListener("input",render);
$("reset").addEventListener("click",() => {
    for (const [name,v] of Object.entries(initial)) $(name).value=v;
    render();
});
canvas.addEventListener("pointerdown",(e) => {
    if (!models.length || !e.isPrimary) return;
    gesture={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,dragged:false};
    canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove",(e) => {
    if (!gesture || !e.isPrimary) return;
    if (Math.hypot(e.clientX-gesture.startX,e.clientY-gesture.startY)>4) gesture.dragged=true;
    if (gesture.dragged) rotate((e.clientX-gesture.x)*.7,(e.clientY-gesture.y)*.7);
    gesture.x=e.clientX; gesture.y=e.clientY;
});
canvas.addEventListener("pointerup",(e) => {
    if (!gesture || !e.isPrimary) return;
    if (!gesture.dragged) {
        const bound=canvas.getBoundingClientRect();
        const x=e.clientX-bound.left,y=e.clientY-bound.top;
        let best=-1,limit=12;
        for (const [i,p] of vertices.entries()) {
            const d=Math.hypot(p.x-x,p.y-y);
            if (d<limit) {best=i;limit=d;}
        }
        if (best>=0) { $("position").value=String(best); updatePosition(); }
    }
    gesture=null;
});
canvas.addEventListener("pointercancel",() => { gesture=null; });
canvas.addEventListener("keydown",(e) => {
    const arrows={ArrowLeft:[-5,0],ArrowRight:[5,0],ArrowUp:[0,-5],ArrowDown:[0,5]};
    if (arrows[e.key] && models.length) { e.preventDefault(); rotate(...arrows[e.key]); }
});
new ResizeObserver(render).observe(canvas);

fetch("viewer-data.json").then(async (response) => {
    if (!response.ok) throw new Error("Coordinates unavailable");
    models=await response.json();
    updateProtein();
    $("status").textContent="仅显示配对成功的 Cα。初始高亮为该参照下位移最大的位置。";
}).catch(() => {
    $("status").textContent="暂时无法加载坐标。可在完整报告中查看静态叠加图。";
});

if (window.parent !== window) {
    const sendHeight = () => {
        const height = Math.ceil(document.body.getBoundingClientRect().height) + 2;
        window.parent.postMessage({type: "structure-viewer-size", height}, window.location.origin);
    };
    new ResizeObserver(sendHeight).observe(document.body);
    sendHeight();
}
