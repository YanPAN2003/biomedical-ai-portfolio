(function(g){
'use strict';
const semantics={
ESOL:{url:'https://deepchem.readthedocs.io/en/latest/api_reference/moleculenet.html',note:['Measured aqueous log solubility; decimal-log convention.','水溶解度实测对数，十进对数惯例。'],alts:['mol/L','mmol/L']},
AqSolDB:{url:'https://pmc.ncbi.nlm.nih.gov/articles/PMC6687799/',note:['Curated decimal-log molar solubility; possible source overlap with ESOL.','整理后的十进对数摩尔溶解度，与ESOL可能存在来源重叠。'],alts:['mol/L','mmol/L']},
FreeSolv:{url:'https://deepchem.readthedocs.io/en/latest/api_reference/moleculenet.html',note:['Experimental hydration free energy (expt), not calculated value (calc).','实验水合自由能（expt），非计算值（calc）。'],alts:['kJ/mol']},
Lipophilicity:{url:'https://deepchem.readthedocs.io/en/latest/api_reference/moleculenet.html',note:['Experimental logD at pH 7.4.','pH 7.4 实验 logD。'],alts:[]},
PPBR:{url:'https://tdcommons.ai/single_pred_tasks/adme/',note:['Fraction bound as percentage, not unbound fraction.','结合率百分数，非游离率。'],alts:['fraction bound']},
Caco2:{url:'https://tdcommons.ai/single_pred_tasks/adme/',note:['ATLAS source-scale convention; mirrored Y has no independently verified row-level unit metadata. Native scale only.','ATLAS 数据源标注尺度；镜像 Y 未独立核实逐行单位元数据，仅原尺度。'],alts:[]},
'Half-life':{url:'https://tdcommons.ai/single_pred_tasks/adme/',note:['ATLAS source-scale convention; mirrored Y lacks independent row-level unit metadata. Native scale only.','ATLAS 数据源标注尺度；镜像 Y 未独立核实逐行单位元数据，仅原尺度。'],alts:[]},
'Microsome clearance':{url:'https://tdcommons.ai/single_pred_tasks/adme/',note:['ATLAS source-scale convention; mirrored Y lacks row-level protein/assay metadata. Never convert into cell-normalized clearance.','ATLAS 数据源标注尺度；镜像 Y 缺少逐行蛋白及实验元数据，不转换为细胞归一化清除率。'],alts:[]},
'Hepatocyte clearance':{url:'https://tdcommons.ai/single_pred_tasks/adme/',note:['ATLAS source-scale convention; mirrored Y lacks row-level cell/assay metadata. No same-condition replicate inference.','ATLAS 数据源标注尺度；镜像 Y 缺少逐行细胞及实验元数据，不推断同条件重复。'],alts:[]}
};
const median=r=>{const a=r.map(x=>x.value).sort((a,b)=>a-b);return a.length?(a[Math.floor((a.length-1)/2)]+a[Math.ceil((a.length-1)/2)])/2:null};
function convert(src,n,native,u){if(u===native)return {value:n,formula:'x'};if(['ESOL','AqSolDB'].includes(src)){if(u==='mol/L')return{value:10**n,formula:'10^x'};if(u==='mmol/L')return{value:1000*10**n,formula:'1000 × 10^x'}}if(src==='PPBR'&&u==='fraction bound')return{value:n/100,formula:'x / 100'};if(src==='FreeSolv'&&u==='kJ/mol')return{value:n*4.184,formula:'x × 4.184'};return null}
function audit(data,q){const c=data.cases.find(c=>c.id===q.id);if(!c||!data.sources[q.target]||!data.sources[q.source])return {state:'HOLD',code:'INVALID'};
const a=c.observations[q.target],model=a.models[q.model]; const r={state:'HOLD',code:'',reference:c.drug,claim:q,source:data.sources[q.source],rows:c.observations[q.source].rows,unit_semantics:semantics[q.source]};const out=(state,code,extra={})=>Object.assign(r,{state,code},extra);
if(q.target!==q.source)return out('HOLD','SOURCE_MISMATCH');
if(q.kind!==q.evidence)return out('HOLD','KIND_MISMATCH');
if(q.kind==='missing')return out(a.rows.length?'FAIL':'PASS',a.rows.length?'MEASURED_PRESENT':'NO_EXACT_ROW');
if(q.kind==='interval'){if(!a.rows.length||!model)return out('HOLD','NO_MEASUREMENT');const expected=a.median>=model.lo&&a.median<=model.hi;return out(String(expected)===String(q.answer)?'PASS':'FAIL','INTERVAL',{expected,median:a.median,interval:[model.lo,model.hi]})}
let native;if(q.kind==='median'){native=median(a.rows);if(native===null)return out('HOLD','NO_MEASUREMENT')}else if(q.kind==='row'){const row=a.rows.find(x=>String(x.line)===String(q.line));if(!row)return out('HOLD','ROW_MISMATCH');native=row.value}else if(q.kind==='model'){if(!model)return out('HOLD','NO_MODEL');native=model.prediction}else return out('HOLD','INVALID');
const converted=convert(q.target,native,a.unit,q.unit);if(!converted)return out('HOLD','UNIT_MISMATCH',{native});
const v=String(q.value??'').trim();if(!v||!Number.isFinite(Number(v)))return out('HOLD','BAD_NUMBER',{native,expected:converted.value,formula:converted.formula});
const delta=Number(v)-converted.value,tolerance=Math.max(1e-10,Math.abs(converted.value)*0.001);
return out(Math.abs(delta)<=tolerance?'PASS':'FAIL','NUMERIC',{native,expected:converted.value,formula:converted.formula,delta,tolerance});
}
const api={semantics,convert,median,audit};if(typeof module==='object')module.exports=api;else g.MedchemReason=api;
})(typeof window!=='undefined'?window:globalThis);
