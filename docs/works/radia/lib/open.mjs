import {sampleData} from './session.mjs';
export function prepare(c,signal,progress,contrast){
 if(c.custom||c.id==='phantom'||typeof Worker==='undefined')return sampleData(c,signal,progress,contrast);
 return new Promise((resolve,reject)=>{
   const w=new Worker(new URL('./open-worker.mjs',import.meta.url),{type:'module'});
   const first=globalThis.radiaInitial;
   globalThis.radiaInitial=null;
   const finish=()=>{w.terminate();signal.removeEventListener('abort',abort)};
   const abort=()=>{first?.ctrl.abort();finish();reject(new DOMException('Cancelled','AbortError'))};
   if(signal.aborted)return abort();
   signal.addEventListener('abort',abort,{once:true});
   w.onmessage=({data})=>{
     if('n' in data){progress(data.p,data.n);return}
     finish();
     if(data.error)reject(Object.assign(new Error(data.error),{code:data.error}));
     else resolve(data);
   };
   w.onerror=e=>{e.preventDefault();finish();sampleData(c,signal,progress,contrast).then(resolve,reject)};
   if(first?.id===c.id){
     first.progress=progress;
     first.bytes.then(initial=>{
       if(signal.aborted)return;
       if(!initial){finish();reject(Object.assign(new Error('network'),{code:'network'}));return}
       w.postMessage({c,contrast,initial},[initial])
     })
   }else w.postMessage({c,contrast})
 })
}
