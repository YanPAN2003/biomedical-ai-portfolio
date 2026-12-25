(()=>{"use strict";
if(new URLSearchParams(location.search).get("atlas_preview")!=="1")return;
const route=location.pathname.split("/").pop(), roots={"virtual-cell.html":".vc","model-qualification.html":".mq","cofold.html":".cf","cyp-blind.html":".cy","tdi.html":".td"};
if(!roots[route]||!window.AtlasEyesWorkspace)return;
const root=document.querySelector(roots[route]);if(!root)return;
const q=s=>root.querySelector(s), byid=id=>document.getElementById(id), l=()=>document.documentElement.lang==="en"?"en":"zh", L=(zh,en)=>({zh,en}), make=(tag,cls)=>{let x=document.createElement(tag);if(cls)x.className=cls;return x};
for(let href of ["eyes-workspace.css","eyes-model-pages.css"]){let link=make("link");link.rel="stylesheet";link.href=href;document.head.append(link)}
document.body.dataset.eyeModelPage=route.replace(".html","");
const panels=[...root.querySelectorAll("section.panel")],head=root.querySelector("h1"),heading=L(head?.dataset.zh||head?.textContent||"ATLAS",head?.dataset.en||head?.textContent||"ATLAS");
const intro=[...root.children].filter(n=>n.tagName==="P"&&!n.id),status=byid("status");
function wrap(cls,nodes=[]){const x=make("div",cls);root.append(x);for(let n of nodes)if(n)x.append(n);return x}
function controls(nodes=[]){return wrap("eye-model-controls",nodes)}
function detail(node,label){return {node,label}}
function context(extra=[]){const a=wrap("eye-model-context",[...intro,...extra]);return detail(a,L("工作站说明","Station context"))}
function mode(label,node,tools=[]){return {label,node,tools}}
let scenes=[],toolGroups=[],details=[],scene="data";
switch(route){
case "virtual-cell.html":{
 const trace=q(".vc-stage"),map=q(".vc-map"),transfer=q(".vc-transfer"),audit=q(".vc-audit");
 const normal=controls([trace.querySelector(".vc-controls"),trace.querySelector(".vc-mode")]),lolo=controls([transfer.querySelector(".vc-controls")]);
 const table=transfer.querySelector(".vc-transfer-table"),exports=transfer.querySelector(".vc-actions");
 scenes=[mode(L("时间轨迹","Time trajectory"),trace,[normal]),mode(L("细胞状态矩阵","Cell-state matrix"),map,[normal]),mode(L("留出重建","Held-out reconstruction"),transfer,[lolo])];
 toolGroups=[normal,lolo];details=[detail(audit,L("源数据与主验证","Source & main validation")),detail(table,L("逐基因误差矩阵","Per-gene error matrix")),detail(exports,L("留出证据导出","Transfer evidence export")),context()];break}
case "model-qualification.html":{
 const forest=panels[0],table=panels[1],dossier=panels[2],lineage=panels[3],select=byid("assay"),label=dossier.querySelector('label[for="assay"]');
 const c=controls([label,select,dossier.querySelector(".mq-actions")]);
 scenes=[mode(L("相对误差图谱","Relative error map"),forest,[c]),mode(L("选定终点","Selected assay"),dossier,[c])];toolGroups=[c];
 details=[detail(table,L("独立留出报告","Independent holdout report")),detail(byid("metrics"),L("比较范围与摘要","Comparison scope")),detail(lineage,L("证据来源与专题","Evidence lineage & stations")),context()];break}
case "cofold.html":{
 const bench=panels[0],geo=panels[1],source=panels[2],cf=q(".cf-controls"),geoControls=geo.querySelector(".cf-pair"),common=controls([byid("export"),byid("save")]),benchControls=controls([cf]),geoC=controls([geoControls]);
 scenes=[mode(L("配对基准","Paired benchmark"),bench,[benchControls,common]),mode(L("实验结构几何","Experimental geometry"),geo,[geoC,common])];
 const geoEvidence=wrap("eye-model-context",[byid("geom-stats"),byid("geom-source"),...geo.querySelectorAll(".cf-notes")]);toolGroups=[benchControls,geoC,common];details=[detail(geoEvidence,L("实验结构映射证据","Experimental mapping evidence")),detail(source,L("数据与可复现性","Sources & reproducibility")),context()];break}
case "cyp-blind.html":{
 const result=panels[0],table=panels[1],integrity=panels[2],source=panels[3],select=byid("stratum"),label=result.querySelector('label[for="stratum"]');
 const c=controls([byid("assays"),label,select]);
 scenes=[mode(L("实测误差与覆盖","Observed error & coverage"),result,[c])];toolGroups=[c];
 details=[detail(table,L("完整四终点结果","Four-endpoint results")),detail(integrity,L("数据完整性","Data integrity")),detail(source,L("方法、来源与导出","Methods, sources & export")),context()];break}
case "tdi.html":{
 const models=panels[0],labels=panels[1],reliability=panels[2],sets=panels[3],sources=panels[4],c=controls([q(".td-controls")]);
 scenes=[mode(L("概率可靠性","Probability reliability"),reliability,[c]),mode(L("鉴别与概率质量","Discrimination & quality"),models,[c]),mode(L("置信集合","Confidence sets"),sets,[c])];toolGroups=[c];details=[detail(byid("flow"),L("官方数据流程","Official data flow")),detail(labels,L("标签与样本审计","Label & sample audit")),detail(sources,L("来源与可复现性","Sources & reproducibility")),context()];break}
}
const modes=wrap("eye-model-modes"), modeButtons=[];
if(scenes.length>1){scenes.forEach((s,i)=>{const b=make("button");b.type="button";b.textContent=s.label[l()];b.dataset.zh=s.label.zh;b.dataset.en=s.label.en;b.addEventListener("click",()=>activate(i));modes.append(b);modeButtons.push(b)})}else modes.hidden=true;
function activate(i){const active=scenes[i];if(!active)return;scenes.forEach((s,j)=>{s.node.hidden=j!==i;s.node.classList.add("eye-model-scene");s.node.dataset.eyeSceneIndex=String(j)});for(let t of toolGroups)t.hidden=!active.tools.includes(t);modeButtons.forEach((b,j)=>b.setAttribute("aria-pressed",String(i===j)));document.body.dataset.eyeModelScene=String(i)}
activate(0);
const main=[...(status?[status]:[]),...scenes.map(s=>s.node)];if(status)status.classList.add("eye-model-status");
const app=AtlasEyesWorkspace.mountPage({route,container:root,language:l(),heading,main,tools:[modes,...toolGroups],details,scene});
if(app?.shell){app.shell.classList.add("eye-model-shell");const dock=app.shell.querySelector(".eyes-workspace-tools");if(dock){const mq=window.matchMedia("(max-width:760px)"),toggle=make("button","eye-mobile-tools-toggle");toggle.type="button";dock.append(toggle);function compact(v){dock.dataset.compact=String(v);toggle.dataset.zh=v?"展开工具与证据":"收起工具与证据";toggle.dataset.en=v?"Open tools & evidence":"Collapse tools & evidence";toggle.textContent=toggle.dataset[l()];toggle.setAttribute("aria-expanded",String(!v))}toggle.addEventListener("click",()=>compact(dock.dataset.compact!=="true"));compact(mq.matches);mq.addEventListener?.("change",e=>compact(e.matches));const measure=()=>document.body.style.setProperty("--eye-model-dock",Math.ceil(dock.getBoundingClientRect().height)+"px");measure();new ResizeObserver(measure).observe(dock)}}
})();

