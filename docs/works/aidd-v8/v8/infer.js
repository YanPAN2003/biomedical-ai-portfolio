'use strict'
importScripts('ort.wasm.min.js')
ort.env.wasm.numThreads=1
ort.env.wasm.proxy=false
ort.env.wasm.wasmPaths=new URL('./',self.location.href).href
let session
async function load(){
 const bytes=new Uint8Array(41170466)
 for(let i=0;i<4;i++){
  const r=await fetch('model-0'+i,{signal:AbortSignal.timeout(120000)})
  if(!r.ok)throw Error('FETCH '+r.status)
  const a=new Uint8Array(await r.arrayBuffer()),start=i*10485760
  if(a.length!==Math.min(10485760,bytes.length-start))throw Error('SIZE')
  bytes.set(a,start);postMessage({progress:i+1})
 }
 const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')
 if(id!=='609a64bcf552c2b405a5d71522957eb0cb1e0610596fc33c8c7992ce4a685f5d')throw Error('HASH')
 return ort.InferenceSession.create(bytes,{executionProviders:['wasm'],enableCpuMemArena:false,enableMemPattern:false})
}
onmessage=async({data:g})=>{
 try{
  session??=await load()
  const f=(a,dims)=>new ort.Tensor('float32',a,dims),i=a=>new ort.Tensor('int64',BigInt64Array.from(a,BigInt),[a.length])
  const output=await session.run({V:f(g.V,[g.n,72]),E:f(g.E,[g.edges,14]),src:i(g.src),rev:i(g.rev),dest:f(g.dest,[g.n,g.edges])})
  const values=Array.from(output.prediction.data);if(values.length!==5||!values.every(Number.isFinite))throw Error('OUTPUT')
  postMessage({values})
 }catch(e){postMessage({error:String(e.message).slice(0,180)})}
}
