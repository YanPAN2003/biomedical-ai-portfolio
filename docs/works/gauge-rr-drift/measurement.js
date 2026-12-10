"use strict";
const E=(id)=>document.getElementById(id);
const data=JSON.parse(E("measurement-data").textContent);
const r=data.report;
const scene=E("measurement-view");
const ctx=scene.getContext("2d");
const control=E("measurement-select");
const tabs=Array.from(document.querySelectorAll("[data-mode]"));
const colors=["#7dd4eb","#a7d9aa","#d8aeef"];
const labels={
 en:{before:"Stable baseline",drift:"Bias detected",after:"After adjustment",gage:"Crossed Gauge R&R",
      sample:"Check",part:"Part",repeat:"repeat",operator:"operator",reference:"reference",
      outside:"Mean outside control limits",inside:"Mean within control limits",signed:"Signed error",avg:"Mean check error",
      alarm:"Three consecutive points on the same side: alarm",quiet:"No three-point alarm in this window",
      series:"Actual phase mean",between:"Variation across repeated measurements",z:"Measurement error (mm)"},
 zh:{before:"稳定阶段",drift:"检出系统偏移",after:"校准后复查",gage:"交叉 Gauge R&R",
      sample:"检查",part:"样件",repeat:"重复",operator:"操作者",reference:"参考件",
      outside:"本次均值越过控制限",inside:"本次均值处于控制限内",signed:"有符号误差",avg:"本次检查均值误差",
      alarm:"同侧连续三点越界，触发告警",quiet:"本窗口未出现连续三点告警",
      series:"阶段均值",between:"同一件样品的重复测量差异",z:"测量误差（毫米）"}
};
const bias=r.constant_bias_challenge;
const baselineMean=data.grr.reduce((sum,item)=>sum+item.error_mm,0)/data.grr.length;
const biasButton=E("bias-demo");
let biased=false;
let mode="gage", lang="en", yaw=-24, tilt=.64, points=[], hitPoints=[], gesture;

function num(mm){return (mm>=0?"+":"")+mm.toFixed(3)+" mm";}
function map(item,index){
    if(mode==="gage"){
        const part=Number(item.part.slice(1));
        return {...item,x:(part-6.5)*1.11+(item.repeat-2)*.22,y:(Number(item.operator.slice(1))-2)*2.7,
                lane:Number(item.operator.slice(1))-1,key:String(index)};
    }
    const min={before:1,drift:21,after:41}[mode];
    return {...item,x:(item.check-min-9.5)*.66,y:(Number("ABC".indexOf(item.reference.at(-1)))-1)*2.7,
            lane:"ABC".indexOf(item.reference.at(-1)),key:String(index)};
}
function displayedError(item){
    return item.error_mm+(mode==="gage"&&biased?bias.bias_mm:0);
}
function description(point){
    const L=labels[lang];
    return mode==="gage" ? point.part+" · "+point.operator+" · "+L.repeat+" "+point.repeat :
                           L.sample+" "+point.check+" · "+point.reference;
}
function project(width,height){
    const scale=Math.min(width/16,height/10);
    const a=yaw*Math.PI/180, si=Math.sin(a), co=Math.cos(a);
    return (x,y,z=0)=>{
        const depth=x*si+y*co;
        return {x:width*.50+(x*co-y*si)*scale,y:height*.56+depth*scale*tilt-z*scale,depth};
    };
}
function polygon(project, corners, fill, border){
    ctx.beginPath();
    corners.forEach(([x,y,z],i)=>{const p=project(x,y,z); if(i)ctx.lineTo(p.x,p.y);else ctx.moveTo(p.x,p.y);});
    ctx.closePath();ctx.fillStyle=fill;ctx.fill();
    ctx.strokeStyle=border;ctx.lineWidth=1;ctx.stroke();
}
function line(a,b,color,width=1){
    ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
}
function render(){
    const {width,height}=scene.getBoundingClientRect();
    if(!width||!height)return;
    const dpi=window.devicePixelRatio||1;
    scene.width=Math.round(width*dpi);scene.height=Math.round(height*dpi);
    ctx.setTransform(dpi,0,0,dpi,0,0);
    const p=project(width,height);
    const deck=[[-6.7,-3.65],[6.7,-3.65],[6.7,3.65],[-6.7,3.65]];
    polygon(p,deck.map(([x,y])=>[x,y,0]),"#1b344b","#63879e");
    for(const lane of [-2.7,0,2.7]) line(p(-6.6,lane),p(6.6,lane),"#446681");
    for(let i=-6;i<=6;i+=2) line(p(i,-3.6),p(i,3.6),"#33546e");
    if(mode!=="gage"){
        const roof=r.limits.upper_mm*12;
        const floor=r.limits.lower_mm*12;
        polygon(p,deck.map(([x,y])=>[x,y,floor]),"rgba(67,124,169,0.06)","#506d8b");
        polygon(p,deck.map(([x,y])=>[x,y,roof]),"rgba(110,170,202,0.11)","#7b9bb0");
        for(let lane=0;lane<3;lane++){
            const trace=points.filter(x=>x.lane===lane);
            trace.forEach((item,i)=>{
                if(i) {const prev=trace[i-1];line(p(prev.x,prev.y,prev.error_mm*12),p(item.x,item.y,item.error_mm*12),colors[lane],1.35);}
            });
        }
    }
    hitPoints=points.map(item=>({item,pos:p(item.x,item.y,displayedError(item)*12),foot:p(item.x,item.y)}))
                    .sort((a,b)=>a.pos.depth-b.pos.depth);
    for(const {item,pos,foot} of hitPoints){
        const chosen=item.key===control.value;
        const tone=mode!=="gage"&&item.outside?"#ffb184":colors[item.lane];
        line(foot,pos,chosen?"#e5f5fe":"#4c728c",chosen?1.6:.65);
        if(chosen&&mode==="gage"&&biased){
            const original=p(item.x,item.y,item.error_mm*12);
            line(original,pos,"#ffffa8",2);
            ctx.beginPath();ctx.arc(original.x,original.y,5,0,Math.PI*2);
            ctx.strokeStyle="#ffffa8";ctx.lineWidth=2;ctx.stroke();
        }
        ctx.beginPath();ctx.arc(pos.x,pos.y,chosen?6:mode==="gage"?3.2:3.7,0,Math.PI*2);
        ctx.fillStyle=tone;ctx.fill();
        if(chosen){ctx.strokeStyle="#fff";ctx.lineWidth=1.6;ctx.stroke();}
    }
    ctx.font="12px system-ui";ctx.fillStyle="#d3e7f2";ctx.textAlign="center";
    for(let i=0;i<3;i++){
        const point=p(-7.1,(i-1)*2.7);
        ctx.fillText(mode==="gage"?"O"+(i+1):"REF-"+"ABC"[i],point.x,point.y);
    }
    const ends=mode==="gage"?["P01","P12"]:({before:["01","20"],drift:["21","40"],after:["41","60"]}[mode]);
    for(const [i,x] of [-6.45,6.45].entries()){const point=p(x,4.05);ctx.fillText(ends[i],point.x,point.y);}
}
function showPoint(){
    const item=points[Number(control.value)];
    if(!item)return;
    const L=labels[lang];
    E("measurement-point").textContent=description(item);
    E("point-value").textContent=num(displayedError(item));
    const info=mode==="gage" ? L.between : (item.outside?L.outside:L.inside);
    E("point-status").textContent=info;
    if(mode==="gage"){
        E("station-label").textContent=item.operator+" · "+L.part+" "+item.part;
    }else{
        const group=points.filter(x=>x.check===item.check);
        E("station-label").textContent=L.avg+" "+num(group.reduce((sum,x)=>sum+x.error_mm,0)/group.length);
    }
    render();
}
function setMode(next,preserve=false){
    const old=control.value;
    mode=next;
    tabs.forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.mode===mode)));
    const rows=mode==="gage"?data.grr:data.drift.filter(row=>row.phase===mode);
    points=rows.map(map);
    control.replaceChildren(...points.map(item=>new Option(description(item),item.key)));
    if(preserve&&old) control.value=old;
    else if(mode==="drift")control.value=String((r.first_alarm_check-r.onset_check)*3+1);
    else control.selectedIndex=points.length>20?18:0;
    const L=labels[lang];
    E("bias-controls").hidden=mode!=="gage";
    biasButton.hidden=mode!=="gage";
    E("bias-legend").hidden=mode!=="gage"||!biased;
    E("phase-name").textContent=L[mode];
    const badge=E("phase-status");
    if(mode==="gage"){
        badge.dataset.state="review";
        badge.textContent=(biased?bias.shifted_gage_pct_study_variation:r.gage.gage_pct_study_variation).toFixed(2)+"%";
        biasButton.setAttribute("aria-pressed",String(biased));
        E("bias-mean").textContent=num(baselineMean+(biased?bias.bias_mm:0));
        E("phase-metric").textContent=lang==="zh"?"测量系统占研究变差": "Gauge share of study variation";
    }else{
        const phase=r.phases[mode];
        badge.dataset.state=phase.sustained_in_window?"alarm":"stable";
        badge.textContent=phase.sustained_in_window?L.alarm:L.quiet;
        E("phase-metric").textContent=L.series+" "+num(phase.mean_mm);
    }
    showPoint();
}
function language(next){
    lang=next==="zh"?"zh":"en";
    document.documentElement.dataset.language=lang;
    document.documentElement.lang=lang==="zh"?"zh-Hans":"en";
    document.title=lang==="zh"?"测量系统分析与漂移验证｜潘彦":"Measurement System Analysis and Drift Verification | Yan Pan";
    E("lang-en").setAttribute("aria-pressed",String(lang==="en"));
    E("lang-zh").setAttribute("aria-pressed",String(lang==="zh"));
    scene.setAttribute("aria-label",lang==="zh"?"三维测量误差，拖动旋转或使用滑块。可通过下拉菜单选择测点。":"3D measurement error. Drag or use the slider to rotate. Select an observation using the menu.");
    setMode(mode,true);
}
for(const button of tabs)button.addEventListener("click",()=>setMode(button.dataset.mode));
biasButton.addEventListener("click",()=>{
    biased=!biased;
    setMode("gage",true);
});
for(const button of document.querySelectorAll("[data-jump]")){
    button.addEventListener("click",()=>{
        setMode(button.dataset.phase);
        const point=points.find(item=>item.check===Number(button.dataset.jump)&&item.lane===1);
        if(point){control.value=point.key;showPoint();}
    });
}
control.addEventListener("change",showPoint);
window.addEventListener("portfolio:language", event => language(event.detail));
E("measurement-yaw").addEventListener("input",e=>{yaw=Number(e.target.value);render();});
E("measurement-reset").addEventListener("click",()=>{yaw=-24;tilt=.64;E("measurement-yaw").value=String(yaw);render();});
scene.addEventListener("keydown",e=>{
    if(!["ArrowLeft","ArrowRight"].includes(e.key))return;
    e.preventDefault();
    yaw=Math.max(-180,Math.min(180,yaw+(e.key==="ArrowLeft"?-8:8)));
    E("measurement-yaw").value=String(Math.round(yaw));render();
});
scene.addEventListener("pointerdown",e=>{
    gesture={x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moved:false};
    scene.setPointerCapture(e.pointerId);
});
scene.addEventListener("pointermove",e=>{
    if(!gesture)return;
    if(Math.hypot(e.clientX-gesture.startX,e.clientY-gesture.startY)>4)gesture.moved=true;
    if(gesture.moved){
        yaw=((yaw+(e.clientX-gesture.x)*.65+180)%360+360)%360-180;
        tilt=Math.max(.38,Math.min(.84,tilt+(e.clientY-gesture.y)*.003));
        E("measurement-yaw").value=String(Math.round(yaw));render();
    }
    gesture.x=e.clientX;gesture.y=e.clientY;
});
scene.addEventListener("pointerup",e=>{
    if(gesture&&!gesture.moved){
        const rect=scene.getBoundingClientRect();
        const nearest=hitPoints.findLast(p=>Math.hypot(p.pos.x-(e.clientX-rect.left),p.pos.y-(e.clientY-rect.top))<10);
        if(nearest){control.value=nearest.item.key;showPoint();}
    }
    gesture=null;
});
scene.addEventListener("pointercancel",()=>{gesture=null;});
new ResizeObserver(render).observe(scene);
setMode("gage");
