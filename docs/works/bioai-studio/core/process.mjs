import {compute} from './compute.mjs'
self.onmessage=({data:{g,f,data,models}})=>{
 try{
   const output=compute(g,f,data,models)
   const width=output.features[0].fusion.length,packed=new Float64Array(width*output.features.length)
   output.features=output.features.map(({fusion,response,speed,population},i)=>{
      packed.set(fusion,i*width)
      return {response,speed,population}
   })
   self.postMessage({g,f,...output,packed},[g.buffer,f.buffer,packed.buffer])
 }catch(error){self.postMessage({error:error.message})}
}
