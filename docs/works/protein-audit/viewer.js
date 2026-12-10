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
const viewParams = new URLSearchParams(location.search);
const multiReference = viewParams.get("mode") === "multi-reference";
const compact = viewParams.get("compact") === "1";
const guided = multiReference && !compact && viewParams.get("guide") === "1";
document.body.classList.toggle("compact-view", compact);
if (compact) canvas.setAttribute("aria-label", "已拟合的实验与预测 Cα 轨迹。拖动或用方向键旋转。");
const profile = $("profile");
let models = [];
let vertices = [];
let gesture = null;
let guide = null;
let guideStep = null;

function current() {
    return models[Number($("protein").value)];
}

function project(model, width, height) {
    const frame = guide && guide.indices.includes(Number($("protein").value)) ? models[guide.indices[0]] : model;
    const center = [0, 1, 2].map((k) => frame.reference.reduce((sum,p) => sum + p[k], 0) / frame.positions.length);
    const extent = Math.max(...frame.reference.map((p) => Math.hypot(...p.map((v,k) => v - center[k]))));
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
        if (guideStep && guideStep !== "overview" && $("reference").checked) {
            const endpoint = transform(model.reference[positionIndex]);
            context.strokeStyle = "#ffba73";
            context.lineWidth = 2;
            context.beginPath(); context.moveTo(endpoint.x,endpoint.y); context.lineTo(choice.x,choice.y); context.stroke();
            context.fillStyle = "#ffba73";
            context.beginPath(); context.arc(endpoint.x,endpoint.y,3,0,Math.PI*2); context.fill();
            context.font = "600 12px system-ui";
            const x = Math.min(width - 36, Math.max(8, choice.x + 10));
            const y = Math.max(17, choice.y - 10);
            context.fillText(String(guide.position),x,y);
        }
        context.fillStyle="#f4feff";
        context.strokeStyle="#1090ab";
        context.lineWidth=2.5;
        context.beginPath(); context.arc(choice.x,choice.y,4.2,0,Math.PI*2); context.fill(); context.stroke();
    }
    $("legend").textContent = legends[mode];
}

function renderProfile(model, index) {
    if (!multiReference || !profile.clientWidth) return;
    const w = profile.clientWidth, h = 85, ratio = window.devicePixelRatio || 1;
    profile.width = Math.round(w * ratio);
    profile.height = Math.round(h * ratio);
    const ctx = profile.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const max = Math.max(2, ...model.metrics.map(row => row.fitted_error_a));
    const x = i => 12 + (w - 24) * i / (model.metrics.length - 1);
    const y = n => h - 10 - (h - 20) * n / max;
    ctx.strokeStyle = "#596c84";
    ctx.beginPath(); ctx.moveTo(12, y(1)); ctx.lineTo(w - 12, y(1)); ctx.stroke();
    ctx.strokeStyle = "#65ddf6";
    ctx.beginPath();
    model.metrics.forEach((row, i) => {
        const next = [x(i), y(row.fitted_error_a)];
        if (!i || model.positions[i] !== model.positions[i-1] + 1) ctx.moveTo(...next);
        else ctx.lineTo(...next);
    });
    ctx.stroke();
    ctx.fillStyle = "#ffad6d";
    ctx.beginPath(); ctx.arc(x(index), y(model.metrics[index].fitted_error_a), 3.5, 0, Math.PI * 2); ctx.fill();
}

profile.addEventListener("click", e => {
    const model = current();
    if (!model) return;
    const x = e.clientX - profile.getBoundingClientRect().left;
    const idx = Math.max(0, Math.min(model.positions.length - 1,
        Math.round((x - 12)/(profile.clientWidth - 24)*(model.positions.length - 1))));
    manualExplore();
    $("position").value = String(idx);
    updatePosition();
});

function updatePosition() {
    if (!models.length) return;
    const row = current().metrics[Number($("position").value)];
    $("plddt").textContent = row.plddt.toFixed(1);
    $("lddt").textContent = Number.isFinite(row.lddt_ca_100) ? row.lddt_ca_100.toFixed(1) + " / 100" : "无邻居";
    $("distance").textContent = row.fitted_error_a.toFixed(2) + " Å";
    render();
    renderProfile(current(), Number($("position").value));
}

function updateProtein() {
    if (!models.length) return;
    const model = current();
    const saved = Number($("position").selectedOptions[0]?.textContent);
    $("position").replaceChildren(...model.positions.map((pos,i) => new Option(String(pos),String(i))));
    const largest = model.metrics.reduce((best,row,i,all) => row.fitted_error_a>all[best].fitted_error_a?i:best,0);
    const linked = multiReference ? model.positions.indexOf(saved) : -1;
    $("position").value = String(linked >= 0 ? linked : largest);
    $("overlay-label").textContent = model.pdb + " · " + model.chain + " · " + model.positions.length + " Cα · RMSD " + model.rmsd.toFixed(3) + " Å";
    updatePosition();
}

function guideNote() {
    if (!guide) return;
    const zh = window.PortfolioLocale?.language !== "en";
    const distances = guide.indices.map(i=>{
        const model=models[i];
        return model.metrics[model.positions.indexOf(guide.position)].fitted_error_a.toFixed(2);
    });
    const text = {
        overview: zh ? "灰色是实验结构，蓝色是预测结构。先看整体轮廓，再定位第 158 位。" :
            "Gray is the experimental trace and blue is the prediction. Start with the overall shape, then select residue 158.",
        first: zh ? `第 158 位 · 1GFL：${distances[0]} Å。橙线连接实验与预测位置。` :
            `Residue 158 · 1GFL: ${distances[0]} Å. The orange line connects the experimental and predicted positions.`,
        second: zh ? `同一残基：1GFL 为 ${distances[0]} Å，换成 1W7S 后为 ${distances[1]} Å。` :
            `Same residue: ${distances[0]} Å with 1GFL, ${distances[1]} Å with 1W7S.`,
        manual: zh ? "可继续旋转、换参照，或点击残基查看读数。" :
            "Continue rotating, change the reference, or select a residue to read its values."
    };
    $("guide-note").textContent=text[guideStep || "manual"];
}

function markStep(step) {
    guideStep=step;
    for (const button of $("structure-guide").querySelectorAll("[data-step]")) {
        button.setAttribute("aria-pressed",String(button.dataset.step===step));
    }
    guideNote();
}

function chooseStep(step) {
    const modelIndex=guide.indices[step==="second"?1:0];
    $("protein").value=String(modelIndex);
    $("scheme").value=step==="overview"?"trace":"error";
    if (step==="overview") $("zoom").value=String(initial.zoom);
    else if (!guideStep || guideStep==="overview") $("zoom").value="145";
    $("reference").checked=true;
    markStep(step);
    updateProtein();
    if (step!=="overview") {
        $("position").value=String(current().positions.indexOf(guide.position));
        updatePosition();
    }
}

function initGuide(data) {
    const indices=data.references.map(label=>models.findIndex(model=>model.label===label));
    if (indices.some(i=>i<0 || !models[i].positions.includes(data.position))) return;
    const target=models[indices[1]];
    for (const key of ["reference","prediction"]) {
        target[key]=target[key].map(point=>data.translation.map((shift,axis)=>
            shift+point.reduce((value,x,i)=>value+x*data.rotation[i][axis],0)));
    }
    guide={...data,indices};
    $("structure-guide").hidden=false;
    $("structure-guide").addEventListener("click",event=>{
        const step=event.target.closest("[data-step]")?.dataset.step;
        if (step) chooseStep(step);
    });
    chooseStep("overview");
}

function rotate(dx,dy) {
    const yaw = Number($("yaw").value) + dx;
    const pitch = Number($("pitch").value) + dy;
    $("yaw").value = ((yaw + 180) % 360 + 360) % 360 - 180;
    $("pitch").value = Math.max(-85,Math.min(85,pitch));
    render();
}

function manualExplore() { if (guide && guideStep) markStep(null); }
$("protein").addEventListener("change",()=>{manualExplore();updateProtein();});
$("position").addEventListener("change",()=>{manualExplore();updatePosition();});
window.addEventListener("portfolio:language",guideNote);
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
        if (best>=0) { manualExplore(); $("position").value=String(best); updatePosition(); }
    }
    gesture=null;
});
canvas.addEventListener("pointercancel",() => { gesture=null; });
canvas.addEventListener("keydown",(e) => {
    const arrows={ArrowLeft:[-5,0],ArrowRight:[5,0],ArrowUp:[0,-5],ArrowDown:[0,5]};
    if (arrows[e.key] && models.length) { e.preventDefault(); rotate(...arrows[e.key]); }
});
new ResizeObserver(render).observe(canvas);

new ResizeObserver(() => { if (current()) renderProfile(current(), Number($("position").value)); }).observe(profile);
fetch(multiReference ? "../protein-validation/viewer-data.json" : "viewer-data.json").then(async (response) => {
    if (!response.ok) throw new Error("Coordinates unavailable");
    models=await response.json();
    if (multiReference) {
        $("protein").replaceChildren(...models.map((model,i) => new Option(model.label,String(i))));
        $("reference-label").firstChild.textContent = "实验参考 ";
        $("profile-block").hidden = compact;
    }
    updateProtein();
    $("status").textContent="仅显示配对成功的 Cα。初始高亮为该参照下位移最大的位置。";
    if (guided) {
        fetch("../protein-validation/guide-data.json").then(result=>{
            if (!result.ok) throw new Error("Guide unavailable");
            return result.json();
        }).then(initGuide).catch(()=>{});
    }
}).catch(() => {
    $("status").classList.add("load-error");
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
