"use strict";
const cases = JSON.parse(document.getElementById("plate-data").textContent);
const element = id => document.getElementById(id);
const canvas = element("plate-view");
const ctx = canvas.getContext("2d");
const scenario = element("plate-scenario");
const well = element("well-select");
const stageButtons = Array.from(document.querySelectorAll("[data-plate-stage]"));
let stage = 0, yaw = -29, tilt = .66, targets = [], gesture;
const plateText = value => window.PortfolioLocale.t(value);
const current = () => cases[Number(scenario.value)];
const frame = () => current().frames[stage];
const issueWells = () => new Set(frame().review.findings.flatMap(issue => issue.wells));
const originalWells = () => new Set(current().original_evidence.flatMap(issue => issue.wells));

function render() {
    const {width, height} = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width*ratio);
    canvas.height = Math.round(height*ratio);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.clearRect(0,0,width,height);
    const scale = Math.min(width/15, height/10);
    const angle = yaw*Math.PI/180;
    const co = Math.cos(angle), si = Math.sin(angle);
    const p = (x,y,z=0) => {
        const depth = x*si + y*co;
        return {x:width*.5+(x*co-y*si)*scale, y:height*.56+depth*scale*tilt-z*scale, depth};
    };
    function polygon(points, fill, outline) {
        ctx.beginPath();
        points.forEach((v,i)=> i ? ctx.lineTo(v.x,v.y) : ctx.moveTo(v.x,v.y));
        ctx.closePath(); ctx.fillStyle=fill; ctx.fill();
        if(outline) {ctx.strokeStyle=outline;ctx.lineWidth=1;ctx.stroke();}
    }
    const corners = [[-6.23,-4.23],[6.23,-4.23],[6.23,4.23],[-6.23,4.23]];
    polygon(corners.map(([x,y])=>p(x,y,-.27)), "#071524");
    for(let i=0;i<4;i++){
        const [x,y]=corners[i], [x2,y2]=corners[(i+1)%4];
        polygon([p(x,y),p(x2,y2),p(x2,y2,-.27),p(x,y,-.27)],"#18334c");
    }
    polygon(corners.map(([x,y])=>p(x,y)), "#203a52", "#6d8aa3");
    const flagged=issueWells(), originals=originalWells();
    targets=frame().wells.map((row,index)=>{
        const x=index%12-5.5, y=Math.floor(index/12)-3.5;
        const bottom=p(x,y), top=p(x,y,.17+row.signal*1.55);
        return {row,bottom,top};
    }).sort((a,b)=>a.bottom.depth-b.bottom.depth);
    const rx=scale*.35, ry=rx*tilt;
    function disk(point, fill, border) {
        ctx.beginPath();ctx.ellipse(point.x,point.y,rx,ry,0,0,Math.PI*2);
        ctx.fillStyle=fill;ctx.fill();
        if(border){ctx.strokeStyle=border;ctx.lineWidth=1.5;ctx.stroke();}
    }
    for(const item of targets){
        const {row,bottom,top}=item;
        const active=well.value===row.well;
        const isFlagged=flagged.has(row.well);
        const restored=stage===1&&originals.has(row.well);
        const color=isFlagged ? ["#e9a57f","#96512c"] : restored ? ["#85dec0","#2a796e"] :
                    row.kind==="blank" ? ["#b1c5db","#4f6b84"] :
                    row.kind==="control" ? ["#c4a5ed","#614d86"] : ["#63bbd4","#236b85"];
        disk(bottom, "#061625", "#4a6883");
        ctx.fillStyle=color[1];
        ctx.fillRect(top.x-rx,top.y,2*rx,bottom.y-top.y);
        disk(top, color[0], active ? "#fff" : isFlagged ? "#ffe3c8" : "#33586d");
        if(active){
            ctx.beginPath();ctx.ellipse(top.x,top.y,rx+3,ry+3,0,0,Math.PI*2);
            ctx.strokeStyle="#ffffff";ctx.lineWidth=1.6;ctx.stroke();
        }
    }
    ctx.fillStyle="#b6cee2";
    ctx.font="11px system-ui, sans-serif";
    ctx.textAlign="center";ctx.textBaseline="middle";
    for(let i=0;i<12;i++){
        const point=p(i-5.5,-4.63);
        ctx.fillText(String(i+1),point.x,point.y);
    }
    for(const [i,label] of Array.from("ABCDEFGH").entries()){
        const point=p(-6.65,i-3.5);
        ctx.fillText(label,point.x,point.y);
    }
}

function showWell() {
    const row=frame().wells.find(item=>item.well===well.value);
    const original=current().frames[0].wells.find(item=>item.well===well.value);
    const item=current().original_evidence.find(issue=>issue.wells.includes(well.value));
    element("well-heading").textContent=row.well+" · "+plateText(row.kind);
    element("well-signal").textContent=row.signal.toFixed(4);
    element("well-original").textContent=original.signal.toFixed(4);
    element("well-planned").textContent=row.planned_id;
    element("well-observed").textContent=row.recorded_id;
    element("well-evidence").textContent=item ?
        (stage ? plateText("Original finding") : plateText("Finding"))+": "+
        plateText({blank:"Blank offset",drift:"Control drift",replicate:"Replicate disagreement",identity:"Identity conflict"}[item.code])+
        " · "+plateText("Observed")+" "+item.metric+" · "+plateText("Expected")+" "+item.expected :
        plateText("No rule flagged this well.");
    render();
}

function selectStage(index) {
    stage=index;
    stageButtons.forEach((button,i)=>button.setAttribute("aria-pressed",String(i===index)));
    const report=frame().review;
    const gate=element("plate-gate");
    gate.textContent=report.decision;
    gate.dataset.decision=report.decision;
    element("plate-metrics").textContent=plateText("Blank median")+" "+report.blank.toFixed(3)+" · "+plateText("Corrected control")+" "+report.corrected_control.toFixed(3);
    const family=current().scenario;
    element("plate-caption").textContent=stage && current().original_evidence.length ?
        plateText("Verified synthetic recheck · the same rules now clear this plate.") :
        family==="Clean comparison" ? plateText("Clean comparison · no rule triggered.") : plateText(family)+" · "+plateText("The plate is held for review.");
    showWell();
}
scenario.addEventListener("change",()=>{
    const alert=current().original_evidence[0];
    well.value=alert ? alert.wells.at(-1) : "A01";
    selectStage(0);
});
well.addEventListener("change",showWell);
stageButtons.forEach((button,i)=>button.addEventListener("click",()=>selectStage(i)));
element("plate-yaw").addEventListener("input",e=>{yaw=Number(e.target.value);render();});
element("plate-reset").addEventListener("click",()=>{
    yaw=-29;tilt=.66;element("plate-yaw").value=String(yaw);render();
});
canvas.addEventListener("pointerdown", e=>{
    gesture={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moved:false};
    canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", e=>{
    if(!gesture) return;
    if(Math.hypot(e.clientX-gesture.startX,e.clientY-gesture.startY)>5) gesture.moved=true;
    if(gesture.moved) {
        yaw=((yaw+(e.clientX-gesture.x)*.68+180)%360+360)%360-180;
        tilt=Math.max(.38,Math.min(.84,tilt+(e.clientY-gesture.y)*.003));
        element("plate-yaw").value=String(Math.round(yaw));render();
    }
    gesture.x=e.clientX;gesture.y=e.clientY;
});
canvas.addEventListener("pointerup",e=>{
    if(gesture && !gesture.moved){
        const rect=canvas.getBoundingClientRect();
        const x=e.clientX-rect.left,y=e.clientY-rect.top;
        const match=[...targets].reverse().find(item=>Math.hypot(x-item.top.x,(y-item.top.y)/tilt)<Math.min(rect.width/15,rect.height/10)*.43);
        if(match){well.value=match.row.well;showWell();}
    }
    gesture=null;
});
canvas.addEventListener("pointercancel",()=>{gesture=null;});
canvas.addEventListener("keydown",e=>{
    if(!["ArrowLeft","ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    yaw=Math.max(-180,Math.min(180,yaw+(e.key==="ArrowLeft"?-8:8)));
    element("plate-yaw").value=String(Math.round(yaw));render();
});
window.addEventListener("portfolio:language", () => selectStage(stage));
new ResizeObserver(render).observe(canvas);
scenario.dispatchEvent(new Event("change"));
