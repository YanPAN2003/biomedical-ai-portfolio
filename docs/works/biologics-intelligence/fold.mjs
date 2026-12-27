import {holdoutFold} from './lib/assays.mjs';
self.onmessage=({data:{dataset,options}})=>{
  const rows=dataset.map((_,i)=>{
    postMessage({i:i+1});
    return holdoutFold(dataset,options,i);
  });
  postMessage({rows});
};
