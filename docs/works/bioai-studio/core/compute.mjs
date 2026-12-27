import {spatial,linear,focusTiles,windowFeatures,MODELS} from './math.mjs'
export function compute(g,f,data,models){
  const channels=data.shape[2]
  const descriptors=data.rois.map(r=>spatial(g,r)),quality=descriptors.map(x=>linear(models.spatial,x).score)
  const tiles=focusTiles(g)
  const features=data.trials.map((_,i)=>windowFeatures(f,channels,i,quality))
  const batches=Object.fromEntries(MODELS.map(k=>[k,features.map(v=>linear(models[k],v[k]).score)]))
  return {descriptors,quality,tiles,features,batches}
}
