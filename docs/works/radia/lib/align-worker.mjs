import {register,resample,poseMatrix,geometricCenter,sampling,similarity} from './registration.mjs';

// Deterministic CPU job. Killing this worker cancels without mutating the live series.
self.onmessage=({data:input})=>{
  const {f,m,inject,params,metric,kind,operation}=input;
  try {
    const start=performance.now();
    if(inject) m.data=resample(m,m,inject,m.valueRange[0]);
    let result;
    if(operation==='estimate'){
      result=register(f,m,{metric,kind,params},ratio=>self.postMessage({progress:ratio}));
    }else{
      const evalAt=similarity(f,m,{metric,target:145000}),score=evalAt(params);
      result={params,metric,kind,initial:score,final:score,
        forward:poseMatrix(params,geometricCenter(m)),backwardSampling:sampling(f,m,params)};
    }
    const pixels=resample(f,m,result.params);
    const elapsed=performance.now()-start;
    self.postMessage({result,pixels,elapsed},[pixels.buffer]);
  }catch(e){self.postMessage({error:e.code||'overlap'})}
};
