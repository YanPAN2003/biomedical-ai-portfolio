(()=>{"use strict";if(new URLSearchParams(location.search).get("atlas_preview")!=="1")return;const $=x=>document.getElementById(x),Q=x=>document.querySelector(x),panel=x=>$(x).closest("section.panel"),l=()=>document.documentElement.lang.startsWith("zh")?"zh":"en",pair=(zh,en)=>({zh,en}),d=(node,zh,en)=>({node,label:pair(zh,en)});
function group(...nodes){const e=document.createElement("div");e.className="eyes-data-tools";for(const n of nodes)if(n)e.append(n);return e}
const route=location.pathname.split("/").pop();let mounted;
if(route==="compare.html"){
 const queue=panel("queue"),selection=panel("list"),scatter=panel("scatter"),benchmark=panel("bench"),sources=[...document.querySelectorAll("section.panel")].find(e=>e.querySelector('a[href="target-library.csv"]'));
 const assayModel=group($("assay").closest("label"),$("model").closest("label"));
 const actions=group($("embed"),$("export"),$("ws-compare"));
 mounted=AtlasEyesWorkspace.mountPage({route,container:".cmp",language:l(),heading:pair("多案例研究与模型审查","Multi-case research & model review"),main:[scatter,queue],tools:[assayModel,actions],details:[d(selection,"研究队列","Research queue"),d(benchmark,"独立留出","Independent holdout"),d(sources,"原始来源","Original sources")]});
 scatter.classList.add("eyes-data-feature");queue.classList.add("eyes-data-secondary");
 $("embed").addEventListener("click",()=>setTimeout(()=>{$("viewer").scrollIntoView({block:"center",behavior:"smooth"})},60));
}
if(route==="function-structures.html"){
 const query=panel("form"),cases=panel("cases"),scene=panel("canvas"),confidence=panel("threshold"),pae=$("pae-section"),dossier=panel("dossier"),sources=panel("sources");
 const controls=$("overlay").parentElement;
 const form=$("form");const formTools=group(form);
 const thresholdTools=group($("threshold").parentElement);
 mounted=AtlasEyesWorkspace.mountPage({route,container:".fn-shell",language:l(),heading:pair("蛋白功能—构型研究","Protein function–structure"),main:[scene],tools:[formTools,controls,thresholdTools],details:[d(query,"功能示例","Function examples"),d(cases,"参考结构","Reference candidates"),d(confidence,"置信度","Confidence"),d(pae,"PAE 地图","PAE map"),d(dossier,"结构档案","Structure dossier"),d(sources,"原始来源","Original sources")],scene:"data"});
 scene.classList.add("eyes-data-feature","eyes-data-molecular");
 form.addEventListener("submit",()=>mounted.openPanel(1));$("examples").addEventListener("click",()=>mounted.openPanel(1));$("cases").addEventListener("click",()=>mounted.closePanel());
 const canvas=$("canvas");new ResizeObserver(()=>{requestAnimationFrame(()=>window.dispatchEvent(new Event("resize")))}).observe(canvas);
}
if(route==="live-inference.html"){
 const input=panel("smiles"),batch=panel("batch"),sources=[...document.querySelectorAll("section.panel")].find(e=>e.querySelector('a[href="model-qualification.html"]')),result=panel("result"),batchResult=panel("batch-results"),metrics=panel("metrics");
 const modes=$("smiles-mode").parentElement;
 const quick=group($("run-smiles"),$("run-vector"),$("export"));
 mounted=AtlasEyesWorkspace.mountPage({route,container:".li",language:l(),heading:pair("分子性质推理","Molecular property inference"),main:[result,batchResult],tools:[modes,quick],details:[d(input,"分子输入","Molecular input"),d(batch,"批量输入","Batch input"),d(metrics,"独立验证","Independent validation"),d(sources,"模型来源","Model sources")]});
 result.classList.add("eyes-data-feature");batchResult.classList.add("eyes-data-secondary");
 for(const id of ["smiles-mode","embedding-mode"])$(id).addEventListener("click",()=>mounted.openPanel(0));
 const switchRun=()=>{const vector=$("embedding-panel").hidden===false;$("run-smiles").hidden=vector;$("run-vector").hidden=!vector};for(const id of ["smiles-mode","embedding-mode"])$(id).addEventListener("click",switchRun);switchRun();
 $("batch-run").addEventListener("click",()=>setTimeout(()=>{mounted.closePanel();batchResult.scrollIntoView({block:"start",behavior:"smooth"})},100));
}
})();