"use strict";
const get=(id)=>document.getElementById(id);
const canvas=get("scene");
const ctx=canvas.getContext("2d");
const label=get("scene-status");
let geometry=null;
let gesture=null;

function redraw() {
    if (!geometry) return;
    const selection=get("overlay-state").value.split(" · ")[0];
    const active=geometry.states.find((state)=>state.pdb===selection);
    const dark=geometry.states.find((state)=>state.pdb==="5DTY");
    if (!active || !dark) return;
    const local=get("focus").value==="pocket";
    const reference=local?dark.coords:geometry.trace;
    const center=[0,1,2].map((k)=>reference.reduce((sum,p)=>sum+p[k],0)/reference.length);
    const extent=Math.max(...reference.map(p=>Math.hypot(...p.map((v,i)=>v-center[i]))));
    const width=canvas.clientWidth,height=canvas.clientHeight;
    const ratio=window.devicePixelRatio||1;
    canvas.width=Math.round(width*ratio);
    canvas.height=Math.round(height*ratio);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    const yaw=Number(get("yaw").value)*Math.PI/180,pitch=Number(get("pitch").value)*Math.PI/180;
    const scale=Math.min(width,height)*(local?.30:.43)/extent;
    function project(point) {
        const [x,y,z]=point.map((v,i)=>v-center[i]);
        const zz=-x*Math.sin(yaw)+z*Math.cos(yaw);
        return [width/2+(x*Math.cos(yaw)+z*Math.sin(yaw))*scale,
            height/2-(y*Math.cos(pitch)-zz*Math.sin(pitch))*scale,
            y*Math.sin(pitch)+zz*Math.cos(pitch)];
    }
    if (!local) {
        ctx.strokeStyle="#91a7bd";
        ctx.globalAlpha=.48;
        ctx.lineWidth=1.65;
        ctx.beginPath();
        geometry.trace.forEach((point,i)=>{
            const [x,y]=project(point);
            if (!i || geometry.positions[i]-geometry.positions[i-1]>1) ctx.moveTo(x,y);
            else ctx.lineTo(x,y);
        });
        ctx.stroke();
    }
    const layers=[...dark.coords.map((p)=>({xyz:project(p),color:"#70d9f0",radius:local?5:3})),
                  ...active.coords.map((p)=>({xyz:project(p),color:"#ffab6f",radius:local?5:3.1}))];
    layers.sort((first,second)=>first.xyz[2]-second.xyz[2]);
    ctx.globalAlpha=.84;
    for(const {xyz,color,radius} of layers){
        ctx.fillStyle=color;
        ctx.beginPath(); ctx.arc(xyz[0],xyz[1],radius,0,2*Math.PI);ctx.fill();
    }
    ctx.globalAlpha=1;
    label.textContent=(local?"局部视野仅显示发色团重原子。":"浅灰为暗态 Cα 轨迹。")+"冷蓝为暗态 5DTY，橙点为所选 "+selection+"。结构按共同 Cα 对齐。";
}
function rotate(dx,dy) {
    const yaw=get("yaw"),pitch=get("pitch");
    yaw.value=((Number(yaw.value)+dx+180)%360+360)%360-180;
    pitch.value=Math.min(85,Math.max(-85,Number(pitch.value)+dy));
    redraw();
}
for(const key of ["yaw","pitch","focus","overlay-state"])get(key).addEventListener("input",redraw);
canvas.addEventListener("pointerdown",e=>{
    if(!e.isPrimary)return;
    gesture=[e.clientX,e.clientY];
    canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove",e=>{
    if(!gesture||!e.isPrimary)return;
    rotate((e.clientX-gesture[0])*.8,(e.clientY-gesture[1])*.8);
    gesture=[e.clientX,e.clientY];
});
for(const event of ["pointerup","pointercancel"])canvas.addEventListener(event,()=>{gesture=null;});
canvas.addEventListener("keydown",e=>{
    const arrows={ArrowLeft:[-6,0],ArrowRight:[6,0],ArrowUp:[0,-6],ArrowDown:[0,6]};
    if(arrows[e.key]){e.preventDefault();rotate(...arrows[e.key]);}
});
new ResizeObserver(redraw).observe(canvas);
fetch("three_d.json").then(response=>{
    if(!response.ok)throw new Error("Structure unavailable");
    return response.json();
}).then(data=>{geometry=data;redraw();}).catch(()=>{label.textContent="三维坐标暂时无法加载，可查看下方静态证据图。";});
