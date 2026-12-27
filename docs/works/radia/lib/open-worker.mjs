import {sampleData,session} from './session.mjs';
self.onmessage=async({data:{c,contrast,initial}})=>{
 try{
  const {vol,labels}=await sampleData(c,undefined,(p,n)=>postMessage({p,n}),contrast,initial);
  const {stats,ref}=session(c,vol,labels,contrast);
  postMessage({vol,labels,stats,ref},[vol.data.buffer,labels.buffer,ref.buffer,stats.hist.buffer])
 }catch(e){postMessage({error:typeof e.code==='string'?e.code:'network'})}
}
