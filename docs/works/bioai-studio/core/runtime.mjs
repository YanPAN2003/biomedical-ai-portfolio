import {compute} from './compute.mjs'
async function prepare(g,f,data,models,ctx){
 if(typeof Worker==='undefined')return {g,f,...compute(g,f,data,models)}
 let w
 try{ w=ctx.worker||new Worker(new URL('./process.mjs',import.meta.url),{type:'module'}) }
 catch{return {g,f,...compute(g,f,data,models)}}
 ctx.worker=null
 try{
   return await new Promise((ok,fail)=>{
     w.onmessage=e=>e.data.error?fail(Error(e.data.error)):ok(e.data)
     w.onerror=()=>fail(Error('ENGINE_ERROR'))
     w.postMessage({g,f,data,models},[g.buffer,f.buffer])
   })
 }finally{w.terminate()}
}
import {MODELS,TASKS,average,sum,linear,spatial,focusTiles,windowFeatures,contribution,neighbors,round,classify} from './math.mjs'
export async function sha(data){
  let input=typeof data==='string'?new TextEncoder().encode(data):data
  const out=new Uint8Array(await crypto.subtle.digest('SHA-256',input))
  return Array.from(out,b=>b.toString(16).padStart(2,'0')).join('')
}
export const decodeJSON=buf=>JSON.parse(new TextDecoder().decode(buf))
export async function grab(path){
  const res=await fetch(new URL('../'+path,import.meta.url))
  if(!res.ok)throw Error('MISSING_ASSET')
  return new Uint8Array(await res.arrayBuffer())
}
export async function loadChecked(load,path,expected){
  const bytes=await load(path)
  if(await sha(bytes)!==expected)throw Error('INTEGRITY_MISMATCH')
  return bytes
}
export const isLabeled=ct=>[5,10,60,80].includes(ct)
export const target=ct=>isLabeled(ct)?Number(ct>=60):null
export const numberLabel=n=>'E'+String(n).padStart(2,'0')
export const unsign=doc=>{const {integrity,...payload}=doc;return payload}
export const SID=['701070416','788605284','793874958']
export async function openStudio(load=grab){
  const catalog=decodeJSON(await load('data/catalog.json'))
  const [benchmark,router]=await Promise.all(['benchmark','router'].map(async name=>
    decodeJSON(await loadChecked(load,name==='benchmark'?'data/benchmark.json':'model/router.json',catalog[name]))))
  return {catalog,benchmark,router,load}
}
export async function openSession(ctx,sid){
  const entry=ctx.catalog.sessions.find(e=>e.session===sid)
  if(!entry||!SID.includes(sid))throw Error('UNKNOWN_SESSION')
  const base='data/'+sid+'/',m='model/'+sid+'/'
  const data=decodeJSON(await loadChecked(ctx.load,base+'record.json',entry.record))
  const [raw,bin,weights]=await Promise.all([loadChecked(ctx.load,base+'projection.u8',data.files['projection.u8'].sha256),
    loadChecked(ctx.load,base+'signals.f32',data.files['signals.f32'].sha256),
    loadChecked(ctx.load,m+'weights.json',entry.weights)])
  const buf=new Float32Array(bin.buffer,bin.byteOffset,bin.byteLength/4)
  const [count,samples,channels]=data.shape
  if(raw.length!==512**2||buf.length!==count*samples*channels||count!==data.trials.length||samples!==30||
     channels!==4+data.rois.length||!buf.every(Number.isFinite)||data.session!==sid) throw Error('INVALID_SHAPE')
  for(let i=1;i<count*samples;i++){
    if(i%30&&buf[i*channels]<=buf[(i-1)*channels])throw Error('INVALID_CLOCK')
  }
  const packageInfo=decodeJSON(weights), models=packageInfo.models
  const size=raw.length+bin.length+weights.length
  const {g,f,descriptors,quality,tiles,features,batches:scores,packed}=await prepare(raw,buf,data,models,ctx)
  if(packed){const width=3*quality.length+9;for(let j=0;j<features.length;j++){
    const start=j*width
    Object.defineProperties(features[j],{neural:{get:()=>Array.from(packed.subarray(start,start+width-9))},fusion:{get:()=>Array.from(packed.subarray(start,start+width))}})
  }}
  return {ctx,sid,entry,gray:g,f,data,models,descriptors,quality,tiles,features,scores,channels,count,
    auto:packageInfo.auto, stats:ctx.benchmark.sessions[sid],indices:new Map(data.trials.map((r,i)=>[r.trial,i])),
    tensor:(i,c)=>Array.from({length:30},(_,t)=>f[(i*30+t)*channels+c]),
    bytes:size, runtimes:new Map()}
}
let ortPromise
async function ortWeb(ctx){
  if(!ortPromise)ortPromise=(async()=>{
    const prefix=new URL('../vendor/',import.meta.url)
    const binName='ort-wasm-simd-threaded.wasm'
    const [ort,wasm]=await Promise.all([import('../vendor/ort.wasm.min.mjs'),
        loadChecked(ctx.load,'vendor/'+binName,ctx.catalog.runtime[binName])])
    ort.env.wasm.numThreads=1
    ort.env.wasm.simd=true
    ort.env.wasm.proxy=false
    ort.env.wasm.wasmPaths=prefix.href
    ort.env.wasm.wasmBinary=wasm
    return ort
  })().catch(e=>{ortPromise=null;throw e})
  return ortPromise
}
export async function predictBatch(s,k,xs,mode='portable'){
  if(!xs.length)return []
  if(mode==='portable')return xs.map(v=>linear(s.models[k],v).score)
  if(mode!=='wasm')throw Error('UNKNOWN_RUNTIME')
  const ort=await ortWeb(s.ctx)
  if(!s.runtimes.has(k)){
    const bytes=await loadChecked(s.ctx.load,'model/'+s.sid+'/'+k+'.onnx',s.stats.deploy[k].sha256)
    const session=await ort.InferenceSession.create(bytes,{executionProviders:['wasm'],graphOptimizationLevel:'all'})
    s.runtimes.set(k,session)
  }
  const input=new ort.Tensor('float32',Float32Array.from(xs.flat()),[xs.length,xs[0].length])
  const result=await s.runtimes.get(k).run({X:input})
  const values=Array.from(result.score.data)
  input.dispose();result.score.dispose()
  if(values.some(v=>!Number.isFinite(v)))throw Error('NONFINITE_OUTPUT')
  return values
}
export function cleanPlan(raw){
  const p={session:raw.session,trial:raw.trial,instruction:raw.instruction,route:raw.route??'auto',
     max_parameters:raw.max_parameters??1024,max_calls:raw.max_calls??8,timeout_ms:raw.timeout_ms??5000,
     top:raw.top??5,dx:raw.dx??0,dy:raw.dy??0,fault:raw.fault??'none'}
  const bounded=(n,lo,hi)=>Number.isInteger(n)&&n>=lo&&n<=hi
  if(Object.keys(raw).some(k=>!Object.hasOwn(p,k))||!SID.includes(p.session)||!bounded(p.trial,0,2000)||
     typeof p.instruction!=='string'||!p.instruction.trim()||p.instruction.length>160||
     ![...MODELS,'auto'].includes(p.route)||!bounded(p.max_parameters,0,4096)||!bounded(p.max_calls,1,12)||
     !bounded(p.dx,-32,32)||!bounded(p.dy,-32,32)||!bounded(p.top,1,10)||!bounded(p.timeout_ms,20,15000)||
     !['none','timeout_once','strict_seconds','bad_reference'].includes(p.fault)) throw Error('INVALID_PLAN')
  return p
}
export function spatialPreview(s,dx,dy){
  return s.data.rois.map((r,i)=>{
    if(!dx&&!dy)return s.quality[i]
    let x=spatial(s.gray,r,dx,dy)
    return x?linear(s.models.spatial,x).score:null
  })
}
export async function inspectAlignment(s,dx,dy,mode){
  const descriptors=dx||dy?s.data.rois.map(r=>spatial(s.gray,r,dx,dy)):s.descriptors
  const scores=await predictBatch(s,'spatial',descriptors.filter(Boolean),mode)
  const refs=s.quality.filter((v,i)=>descriptors[i])
  const mean=scores.length?average(scores):0
  const clipped=descriptors.length-scores.length
  const blur=await predictBatch(s,'focus',s.tiles,mode)
  let j=0
  return {shift:[dx,dy],status:dx||dy||mean<.45||clipped?'HOLD':'OK',
    reference:refs.length?round(average(refs),6):0,mean:round(mean,6),clipped,
    accepted:scores.filter(v=>v>=.5).length,count:descriptors.length,focus:round(average(blur),6),
    scores:descriptors.map(x=>x?round(scores[j++],6):null),modelSHA256:s.stats.deploy.spatial.sha256}
}
export async function extract(s,i,top){
  const a=s.features[i],win=s.f.subarray(i*30*s.channels,(i+1)*30*s.channels)
  const list=a.response.map((v,j)=>({id:s.data.rois[j].id,index:j,response:v}))
     .sort((a,b)=>Math.abs(b.response)-Math.abs(a.response)).slice(0,top)
  return {trial:s.data.trials[i].trial,bins:30,t:[round(win[0]),round(win[29*s.channels])],
    speed:round(a.speed[1]),mean:round(average(a.response),6),top:list.map(r=>({...r,response:round(r.response,6)})),
    windowSHA256:await sha(win)}
}
export function resolve(s,plan){
  const key=plan.route==='auto'?s.auto:plan.route
  if(s.stats.deploy[key].parameters<=plan.max_parameters)return {key,fallback:false}
  if(plan.route==='auto'&&plan.max_parameters>=5)return {key:'population',fallback:true}
  throw Error('MODEL_BUDGET')
}
export async function decode(s,i,plan,mode){
  const {key,fallback}=resolve(s,plan)
  const features=s.features[i][key],model=s.models[key]
  const t=performance.now()
  const [score]=await predictBatch(s,key,[features],mode)
  const ms=performance.now()-t
  const terms=contribution(model,features,s.quality.length)
  const top=['speed','population'].includes(key)?[]:terms.cells.map((v,j)=>({id:s.data.rois[j].id,index:j,logit:v}))
     .sort((a,b)=>Math.abs(b.logit)-Math.abs(a.logit)).slice(0,5).map(r=>({...r,logit:round(r.logit,6)}))
  return {route:key,fallback,score:round(score,7),high:score>=.5,parameters:s.stats.deploy[key].parameters,
    ms:round(ms),bias:round(terms.bias,6),pooledTerm:round(terms.other,6),cellsSum:round(sum(terms.cells),6),
    modelSHA256:s.stats.deploy[key].sha256,top}
}
export const outputFor=(run,name)=>run?.trace.find(r=>r.status==='ok'&&r.tool===name)?.output
export function verify(trace,refs,intent){
  const needed=['classify_task','inspect_record','inspect_alignment']
  if(['rank','match','decode','compare'].includes(intent))needed.push('extract_window')
  if(intent==='decode')needed.push('decode_trial','reference')
  if(intent==='compare')needed.push('compare_decoders','reference')
  if(intent==='match')needed.push('find_patterns')
  const found=refs.map(id=>trace.find(r=>r.id===id&&r.status==='ok')?.tool)
  return found.length===needed.length&&new Set(refs).size===needed.length&&needed.every(n=>found.includes(n))
}
const noTimings=doc=>JSON.stringify(doc,(k,v)=>['durationMs','traceId','transport','ms','resultSHA256'].includes(k)?undefined:v)
export async function execute(s,raw,mode='portable',progress=()=>{}){
  const plan=cleanPlan(raw)
  if(plan.session!==s.sid)throw Error('UNKNOWN_SESSION')
  if(['native','mcp'].includes(mode)){
    if(!['127.0.0.1','localhost'].includes(location.hostname))throw Error('LOCAL_ONLY')
    const response=await fetch('/api/run?mode='+mode,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(plan)})
    const result=await response.json()
    if(!response.ok||!result.trace)throw Error(result.code||'API_ERROR')
    return result
  }
  const idx=s.indices.get(plan.trial),trial=s.data.trials[idx],ctx={session:s.sid,trial:plan.trial}
  const trace=[],refs=[],t0=performance.now()
  let status='PASS',reason='COMPLETE',decision={},intent=null
  const retry=plan.fault==='timeout_once'
  async function step(tool,args,fn) {
    for(let attempt=1;attempt<=2;attempt++){
      if(trace.length>=plan.max_calls)throw Error('CALL_BUDGET')
      const mark=performance.now(),row={id:numberLabel(trace.length+1),tool,args,attempt,status:'running'}
      trace.push(row);progress([...trace])
      try{
        if(retry&&tool==='inspect_record'&&attempt===1){
          row.injected=true
          await new Promise(resolve=>setTimeout(resolve,15))
          throw Error('TIMEOUT')
        }
        const data=await fn()
        if(performance.now()-mark>plan.timeout_ms)throw Error('TIMEOUT')
        row.output=data;row.status='ok';refs.push(row.id)
        return data
      }catch(e){
        row.error=/^[A-Z_]+$/.test(e.message)?e.message:(mode==='wasm'?'WASM_UNAVAILABLE':'ENGINE_ERROR')
        row.status='error'
        if(row.error!=='TIMEOUT'||attempt===2)throw Error(row.error)
      }finally{
        row.durationMs=round(performance.now()-mark,4);progress([...trace])
      }
    }
  }
  try{
    const parsed=await step('classify_task',{instruction:plan.instruction},()=>classify(plan.instruction,s.ctx.router))
    intent=parsed.intent
    if(!TASKS.includes(intent))throw Error(parsed.reason)
    const rec=await step('inspect_record',ctx,()=>{
      if(!trial)throw Error('UNKNOWN_TRIAL')
      return {...ctx,subject:s.data.subject,clock:s.data.audit,sourceSHA256:s.data.sha256,recordSHA256:s.entry.record,
        signalSHA256:s.data.files['signals.f32'].sha256,roiCount:s.quality.length,onset:trial.onset,start:trial.start,stop:trial.stop}
    })
    if(plan.fault==='strict_seconds'&&rec.clock.rejectedAsSeconds)throw Error('UNIT_CONFLICT')
    const scene=await step('inspect_alignment',{session:s.sid,dx:plan.dx,dy:plan.dy},()=>inspectAlignment(s,plan.dx,plan.dy,mode))
    if(scene.status!=='OK')throw Error('SPATIAL_GATE')
    if(['decode','compare','rank','match'].includes(intent)){
      const view=await step('extract_window',{...ctx,top:plan.top},()=>extract(s,idx,plan.top))
      if(intent==='rank')decision.responses=view.top
    }
    if(intent==='match'){
      decision.matches=(await step('find_patterns',{...ctx,top:plan.top},()=>({
        metric:'cosine(response)',searched:s.count-1,matches:neighbors(s.features,idx,plan.top)
          .map(x=>({trial:s.data.trials[x.i].trial,cosine:round(x.cosine,6)}))
      }))).matches
    }
    if(intent==='decode'||intent==='compare'){
      let pred=null
      const params={...ctx,max_parameters:plan.max_parameters}
      if(intent==='decode'){
        pred=await step('decode_trial',{...params,route:plan.route},()=>decode(s,idx,plan,mode))
        decision={route:pred.route,high:pred.high,score:pred.score}
        if(Math.abs(pred.score-.5)<.12){status='REVIEW';reason='LOW_MARGIN'}
      }else{
        const group=await step('compare_decoders',params,async()=>{
          const keys=['speed','population','neural','fusion'].filter(k=>s.stats.deploy[k].parameters<=plan.max_parameters)
          if(!keys.length)throw Error('MODEL_BUDGET')
          const outputs=[]
          for(const route of keys)outputs.push(await decode(s,idx,{...plan,route},mode))
          return {outputs,skipped:MODELS.filter(k=>!keys.includes(k))}
        })
        decision.predictions=Object.fromEntries(group.outputs.map(o=>[o.route,o.score]))
        if(new Set(group.outputs.map(o=>o.high)).size>1){status='REVIEW';reason='DISAGREEMENT'}
      }
      const ref=await step('reference',ctx,()=>({trial:trial.trial,contrast:trial.contrast,direction:trial.direction,
        target:target(trial.contrast)}))
      if(ref.target===null){status='REVIEW';reason='OUTSIDE_TARGET'}
      else if(pred){
        decision.correct=Number(pred.high)===ref.target
        if(!decision.correct){status='REVIEW';reason='MISMATCH'}
      }
    }
    if(plan.fault==='bad_reference')refs.push('E999')
    if(!verify(trace,refs,intent))throw Error('INVALID_EVIDENCE')
  }catch(e){
    status='HOLD';reason=e.message;decision={detail:{}}
  }
  const run={schema:'bioai.run/1',traceId:crypto.randomUUID().replaceAll('-',''),transport:{mode},plan,
    intent,status,reason,decision,refs,trace,durationMs:round(performance.now()-t0,4)}
  run.resultSHA256=await sha(noTimings(run))
  return run
}
export async function envelope(run){
  const data={schema:'bioai.evidence/1',run}
  return {...data,integrity:await sha(JSON.stringify(data))}
}
export async function importRun(text){
  if(text.length>128000)throw Error('BODY_LIMIT')
  let obj
  try{obj=JSON.parse(text)}catch{throw Error('INVALID_REPORT')}
  if(!obj||obj.schema!=='bioai.evidence/1'||obj.run?.schema!=='bioai.run/1'||
    typeof obj.integrity!=='string'||typeof obj.run.resultSHA256!=='string')throw Error('INVALID_REPORT')
  if(await sha(JSON.stringify(unsign(obj)))!==obj.integrity)throw Error('INTEGRITY_MISMATCH')
  // Only validate and restore whitelisted parameters. Never render or execute imported evidence.
  return {plan:cleanPlan(obj.run.plan),expected:obj.run.resultSHA256,mode:obj.run.transport?.mode}
}

