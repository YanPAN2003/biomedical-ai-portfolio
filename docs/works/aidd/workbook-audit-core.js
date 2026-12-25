/* ATLAS WB canonical-json-v1: sorted UTF-16 keys, native JSON primitive serialization,
 * ordered arrays, UTF-8; hashes detect consistency, not authorship. */
"use strict";
(()=> {
const schema="atlas-workbook-audit-v1", canonVersion="sorted-json-utf8-v1";
const STATIONS={
 "reference-dossier-workflow":{label:["跨工作站参考任务","Reference dossier workflow"],assets:["atlas.json","atlas-provenance.json","identity-evidence.json","reference_dossiers.json","graph-data.json","structure-publications.json","target_evidence.json","mechanism-labels.json","paired-model-qualification.json","workflow-core.js"]},
 "drug-target-structure":{label:["结构工作台","Structure workspace"],assets:["atlas.json","scene.json","target-library.csv"]},
 "physical-validity-audit":{label:["构象物理核验","Physical validity"],assets:["posebusters-audit.json","docking.json"]},
 "reference-comparison":{label:["参考药物比较","Reference comparison"],assets:["compare-data.json","reference_dossiers.json"]},
 "cyp-blind-validation":{label:["CYP 留出验证","CYP holdout validation"],assets:["cyp-blind-evaluation.json","cyp-browser-test.json"]},
 "protein-structure":{label:["蛋白结构与功能","Protein structure and function"],assets:["function-structures.json","pae-verification.json"]},
 "molecular-identity":{label:["分子身份核验","Molecular identity"],assets:["identity-evidence.json","identity-browser-test.json"]},
 "target-evidence-graph":{label:["靶点证据图谱","Target evidence graph"],assets:["graph-data.json","target_evidence.json"]},
 "batch":{label:["批量属性推断","Batch property inference"],assets:["browser-adme-models.json","chemfm-nine-heads.json"]},
 "live-property":{label:["属性推断","Live property inference"],assets:["browser-adme-models.json","chemfm-nine-heads.json"]},
 "modality-evidence":{label:["新模态药物证据","New modality evidence"],assets:["modality-data.json","modality-browser-test.json"]},
 "mechanism-evidence":{label:["药品机制与标签","Mechanism and labels"],assets:["mechanism-labels.json","mechanism-browser-test.json"]},
 "model-qualification":{label:["模型资质核查","Model qualification"],assets:["paired-model-qualification.json","browser-adme-ref-excluded.json"]},
 "observed-cell-state":{label:["实测细胞状态","Observed cell state"],assets:["virtual-cell.json","virtual-cell-independent-check.json"]},
 "observed-cell-transfer":{label:["细胞系留出重建","Cell-line holdout reconstruction"],assets:["virtual-cell.json","virtual-cell-transfer.json","virtual-cell-independent-check.json"]},
 "note":{label:["本地笔记","Local note"],assets:[]}
};
const isObject=x=>x!==null&&typeof x==="object"&&!Array.isArray(x), isDigest=x=>typeof x==="string"&&/^[0-9a-f]{64}$/.test(x);
function canonical(value){let nodes=0;function walk(v,d){if(++nodes>300000||d>64)throw Error("Canonical JSON complexity limit");if(v===null||typeof v==="string"||typeof v==="boolean")return JSON.stringify(v);if(typeof v==="number"){if(!Number.isFinite(v))throw Error("Invalid number");return JSON.stringify(v)}if(Array.isArray(v))return "["+v.map(x=>walk(x,d+1)).join(",")+"]";if(isObject(v)){const keys=Object.keys(v).sort();return "{"+keys.map(k=>JSON.stringify(k)+":"+walk(v[k],d+1)).join(",")+"}"}throw Error("Unsupported JSON value")};return walk(value,0)}
async function shaBytes(b){if(!globalThis.crypto?.subtle)throw Error("Web Crypto requires HTTPS or localhost");return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),x=>x.toString(16).padStart(2,"0")).join("")}
async function digest(v){return shaBytes(new TextEncoder().encode(canonical(v)))}
const safeAsset=name=>typeof name==="string"&&/^[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)*$/.test(name)&&!name.split("/").some(x=>x==="."||x==="..");
function dependencies(item){let k=typeof item?.kind==="string"?item.kind:"";return Object.hasOwn(STATIONS,k)?STATIONS[k]:{label:["未映射的本地证据","Unmapped local evidence"],assets:[]}}
function checkItem(x){return isObject(x)&&typeof x.id==="string"&&x.id.length>0&&x.id.length<=200&&typeof x.kind==="string"&&typeof x.title==="string"&&typeof x.source==="string"&&typeof x.captured_at==="string"&&Object.hasOwn(x,"payload")}
function checkProject(p){if(!isObject(p)||typeof p.id!=="string"||typeof p.title!=="string"||typeof p.created!=="string"||!Array.isArray(p.items)||p.items.length>100||!p.items.every(checkItem))throw Error("Malformed workspace project");const ids=new Set();for(let i of p.items){if(ids.has(i.id))throw Error("Duplicate project evidence ID: "+i.id);ids.add(i.id)}}
function currentRelease(r){if(!isObject(r)||typeof r.verified_at_utc!=="string"||!isObject(r.assets_sha256))throw Error("Malformed published release manifest");let a={};for(let [k,v] of Object.entries(r.assets_sha256)){if(safeAsset(k)&&isDigest(v))Object.defineProperty(a,k,{value:v,enumerable:true,writable:true});}if(!Object.keys(a).length)throw Error("No published fingerprint records");return {release:String(r.release||""),verified_at_utc:r.verified_at_utc,assets:a}}
async function build(project,release){checkProject(project);const rel=currentRelease(release),assets={},refs=[];const evidence=JSON.parse(JSON.stringify(project.items));for(let i of evidence){refs.push({id:i.id,sha256:await digest(i)});for(let asset of dependencies(i).assets){if(Object.hasOwn(rel.assets,asset))assets[asset]=rel.assets[asset]}}const envelope={schema,canonicalization:canonVersion,exported_at:new Date().toISOString(),manifest:{project:{id:project.id,title:project.title,created:project.created},item_count:evidence.length,items:refs,release:{release:rel.release,verified_at_utc:rel.verified_at_utc,manifest_sha256:await digest(release),assets}},evidence};return {...envelope,package_sha256:await digest(envelope)}}
async function verify(pkg){const findings=[],rows=[],add=(code,id="",detail="")=>findings.push({code,id,detail});
if(!isObject(pkg)||pkg.schema!==schema||pkg.canonicalization!==canonVersion||!isObject(pkg.manifest)||!Array.isArray(pkg.manifest.items)||!Array.isArray(pkg.evidence)||pkg.manifest.items.length>100||pkg.evidence.length>100){add("SCHEMA");return {ok:false,findings,rows,packageMatch:false}}
const {package_sha256,...body}=pkg;const computedPackage=await digest(body),packageMatch=isDigest(package_sha256)&&computedPackage===package_sha256;if(!packageMatch)add("PACKAGE_HASH","","Package digest mismatch");
const m=pkg.manifest; if(!isObject(m.project)||typeof m.project.id!=="string"||typeof m.project.title!=="string"||typeof m.project.created!=="string")add("PROJECT");
if(!Number.isInteger(m.item_count)||m.item_count!==m.items.length||m.item_count!==pkg.evidence.length)add("COUNT","","Manifest and body counts differ");
if(!isObject(m.release)||typeof m.release.verified_at_utc!=="string"||!isDigest(m.release.manifest_sha256)||!isObject(m.release.assets)||Object.entries(m.release.assets).some(([k,v])=>!safeAsset(k)||!isDigest(v)))add("RELEASE_SCHEMA");
const expected=new Map(),actual=new Map(),content=new Map();for(let ref of m.items){if(!isObject(ref)||typeof ref.id!=="string"||!ref.id||!isDigest(ref.sha256)){add("REFERENCE_SCHEMA",String(ref?.id||""));continue}if(expected.has(ref.id))add("DUPLICATE_MANIFEST",ref.id);else expected.set(ref.id,ref.sha256)}
for(let i=0;i<pkg.evidence.length;i++){let item=pkg.evidence[i];if(!checkItem(item)){add("ITEM_SCHEMA",String(item?.id||i));continue}const id=item.id, actualHash=await digest(item);
if(actual.has(id)){add("DUPLICATE_EVIDENCE",id);rows.push({id,title:item.title,status:"DUPLICATE_EVIDENCE",actual:actualHash,expected:expected.get(id)||""});continue}
actual.set(id,actualHash);let state="MATCH";const exp=expected.get(id)||"";
if(!expected.has(id)){add("UNEXPECTED_ITEM",id);state="UNEXPECTED_ITEM"}else if(exp!==actualHash){add("ITEM_HASH",id);state="ITEM_HASH"}
const {id:ignore,...rest}=item;const ch=await digest(rest);if(content.has(ch))add("DUPLICATE_CONTENT",id,content.get(ch));else content.set(ch,id);
rows.push({id,title:item.title,status:state,actual:actualHash,expected:exp,kind:item.kind,assets:dependencies(item).assets})
}
for(let [id,exp] of expected)if(!actual.has(id)){add("MISSING_ITEM",id);rows.push({id,title:"",status:"MISSING_ITEM",actual:"",expected:exp})}
const expOrder=m.items.map(x=>x?.id),actualOrder=pkg.evidence.map(x=>x?.id);if(expOrder.length===actualOrder.length&&expOrder.some((v,i)=>v!==actualOrder[i]))add("ORDER");
return {ok:findings.every(x=>x.code==="DUPLICATE_CONTENT"),findings,rows,packageMatch,computedPackage}}
async function compareRelease(pkg,r){const now=currentRelease(r),snapshot=pkg?.manifest?.release;if(!isObject(snapshot)||!isObject(snapshot.assets))throw Error("No comparable release snapshot");const currentDigest=await digest(r),rows=[];for(let [name,expected] of Object.entries(snapshot.assets)){const current=Object.hasOwn(now.assets,name)?now.assets[name]:"";rows.push({name,expected,current,status:!current?"REMOVED":current===expected?"MATCH":"CHANGED"})}return {manifest_match:currentDigest===snapshot.manifest_sha256,current_digest:currentDigest,current_release:now.verified_at_utc,rows}}
async function verifyAsset(name,r){const rel=currentRelease(r);if(!safeAsset(name)||!Object.hasOwn(rel.assets,name))throw Error("Resource not present in current published manifest");const url=new URL(name,location.href);if(url.origin!==location.origin)throw Error("Invalid resource origin");const response=await fetch(url,{cache:"no-store",redirect:"error"});if(!response.ok)throw Error("HTTP "+response.status);const data=await response.arrayBuffer();if(data.byteLength>60e6)throw Error("Resource exceeds verification limit");const computed=await shaBytes(data),expected=rel.assets[name];return {name,bytes:data.byteLength,computed,expected,match:computed===expected}}
window.AtlasWorkbookAudit={canonical,digest,shaBytes,build,verify,compareRelease,verifyAsset,dependencies,currentRelease,schema};
})();
