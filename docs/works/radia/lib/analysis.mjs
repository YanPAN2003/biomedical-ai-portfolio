import {clamp,at,axes,det,requireThat,distance,boundingBox,volume,apply,strides} from './geometry.mjs';

export function percentile(sorted,q) {
  const p=clamp(q,0,1)*(sorted.length-1), k=Math.floor(p);
  return sorted[k]+(p-k)*(sorted[Math.min(k+1,sorted.length-1)]-sorted[k]);
}
export function distribution(a,limit=300000) {
  const step=Math.max(1,Math.ceil(a.length/limit));
  const x=new Float64Array(Math.ceil(a.length/step));
  for(let j=0,k=0;j<a.length;j+=step) x[k++]=a[j];
  x.sort();
  const lo=percentile(x,.005),hi=percentile(x,.995);
  const hist=new Uint32Array(128);
  for(let j=0;j<x.length;++j)hist[clamp(Math.floor(128*(x[j]-lo)/(hi-lo||1)),0,127)]++;
  let entropy=0;
  for(const count of hist) if(count) entropy-=count/x.length*Math.log2(count/x.length);
  return {lo,hi,p01:percentile(x,.01),p998:percentile(x,.998),n:x.length,hist,entropy};
}
export function autoWindow(stats, range) {
  const [lo,hi]=stats.hi===stats.lo?range:[stats.lo,stats.hi];
  return [Math.max(hi-lo,1),(hi+lo)/2];
}
export function threshold(data,lo,hi) {
  requireThat(Number.isFinite(lo)&&Number.isFinite(hi)&&lo<=hi,'threshold');
  const out=new Uint8Array(data.length);
  for(let k=0;k<data.length;++k)out[k]=data[k]>=lo&&data[k]<=hi?1:0;
  return out;
}
export function otsu(data) {
  const [min,max]=range(data);
  requireThat(max>min,'constant');
  const counts=new Uint32Array(256), scale=255/(max-min);
  for(let i=0;i<data.length;++i) counts[Math.round((data[i]-min)*scale)]++;
  let all=0;
  for(let i=0;i<256;++i) all+=i*counts[i];
  let sum=0,n=0,best=-1,cut=0;
  for(let i=0;i<255;++i){
    sum+=i*counts[i];n+=counts[i];
    if(!n||n===data.length)continue;
    const score=n*(data.length-n)*(sum/n-(all-sum)/(data.length-n))**2;
    if(score>best){best=score;cut=i}
  }
  return (cut+.5)/scale+min;
}
export function range(data){
  let min=Infinity,max=-Infinity;
  for(let i=0;i<data.length;++i){if(data[i]<min)min=data[i];if(data[i]>max)max=data[i]}
  return [min,max];
}

// Scanline flood fill. Enqueue one run instead of one element per voxel.
// Strict face connectivity, including at row ends and stack boundaries.
export function grow(vol,seed,lo,hi) {
  requireThat(seed.every((n,i)=>Number.isInteger(n)&&n>=0&&n<vol.d[i]),'seed');
  const mask=threshold(vol.data,lo,hi);
  const [nx,ny,nz]=vol.d, nxy=nx*ny, n=mask.length;
  const first=at(vol.d,seed);
  requireThat(mask[first]===1,'seed');
  const stack=[first];
  function add(start,end,shift) {
    let inside=false;
    for(let i=start+shift;i<=end+shift;++i){
      if(mask[i]===1){if(!inside) stack.push(i);inside=true}
      else inside=false;
    }
  }
  while(stack.length){
    const i=stack.pop();
    if(mask[i]!==1)continue;
    let a=i,b=i;
    while(a%nx&&mask[a-1]===1)--a;
    while(b%nx<nx-1&&mask[b+1]===1)++b;
    mask.fill(2,a,b+1);
    const y=Math.floor(i/nx)%ny;
    if(y>0)add(a,b,-nx);
    if(y<ny-1)add(a,b,nx);
    if(i>=nxy)add(a,b,-nxy);
    if(i+nxy<n)add(a,b,nxy);
  }
  for(let i=0;i<n;++i)mask[i]=mask[i]===2?1:0;
  return mask;
}

export function maskSummary(v,mask,ref=null) {
  if(!mask)return null;
  requireThat(mask.length===v.data.length&&(!ref||ref.length===mask.length),'grid');
  const {lo,hi,count,touch}=boundingBox(mask,v.d);
  let total=0, sq=0, overlap=0, truth=0,min=Infinity,max=-Infinity;
  for(let i=0;i<mask.length;++i) {
    if(ref?.[i]) {++truth;if(mask[i])++overlap}
    if(!mask[i])continue;
    const val=v.data[i];total+=val;sq+=val*val;
    if(val<min)min=val;
    if(val>max)max=val;
  }
  const mean=count?total/count:null;
  const ml=v.spatial&&!v.single?Math.abs(det(v.a))/1000:null;
  const area=v.spatial&&v.single?v.s[0]*v.s[1]:null;
  return {lo,hi,count,touch,mean,min:count?min:null,max:count?max:null,
    sd:count?Math.sqrt(Math.max(0,sq/count-mean*mean)):null,
    ml:ml==null?null:ml*count,mm2:area==null?null:area*count,
    reference:ref?truth:null,intersection:ref?overlap:null,
    dice:ref && truth+count>0?2*overlap/(truth+count):null,
    iou:ref && truth+count>0?overlap/(truth+count-overlap):null};
}
export function referenceMask(labels,id) {
  if(!labels)return null;
  const out=new Uint8Array(labels.length);
  for(let k=0;k<out.length;++k)out[k]=id==='lungs'?+(labels[k]>=10&&labels[k]<=14):+(labels[k]===Number(id));
  return out;
}

export function measure(v,tool,plane,p,q) {
  const [u,w,z]=axes[plane];
  requireThat(p.every((x,i)=>Number.isFinite(x)&&x>=0&&x<=v.d[i]-1)&&
    q.every((x,i)=>Number.isFinite(x)&&x>=0&&x<=v.d[i]-1)&&p[z]===q[z],'measurement');
  const common={tool,plane,p:[...p],q:[...q],slice:p[z],unit:v.spatial?'mm':'px',
    ras:v.spatial?[apply(v.a,p),apply(v.a,q)]:null};
  if(tool==='ruler')return {...common,length:distance(v,p,q)};
  const cx=(p[u]+q[u])/2,cy=(p[w]+q[w])/2;
  const rx=Math.abs(p[u]-q[u])/2,ry=Math.abs(p[w]-q[w])/2;
  requireThat(rx>=.5&&ry>=.5,'measurement');
  const delta=strides(v.d);
  let n=0,mean=0,m2=0,min=Infinity,max=-Infinity;
  for(let j=Math.ceil(cy-ry);j<=cy+ry;++j)for(let i=Math.ceil(cx-rx);i<=cx+rx;++i){
    if(((i-cx)/rx)**2+((j-cy)/ry)**2>1+1e-9)continue;
    const x=v.data[delta[u]*i+delta[w]*j+delta[z]*p[z]];
    const step=x-mean;
    mean+=step/(++n);m2+=step*(x-mean);
    min=Math.min(min,x);max=Math.max(max,x);
  }
  requireThat(n>0,'measurement');
  const area=Math.PI*rx*ry*(v.spatial?v.s[u]*v.s[w]:1);
  return {...common,area,n,mean,sd:Math.sqrt(m2/n),min,max};
}

// A brush is specified in physical radius where calibrated, otherwise pixels.
// Store only the changed indices. Undo restores their exact prefixed binary value.
export function brush(v,mask,plane,p,radius,value,changed) {
  const [u,w,z]=axes[plane],delta=strides(v.d);
  const rx=radius/v.s[u],ry=radius/v.s[w];
  for(let j=Math.max(0,Math.ceil(p[w]-ry));j<=Math.min(v.d[w]-1,p[w]+ry);++j){
    for(let i=Math.max(0,Math.ceil(p[u]-rx));i<=Math.min(v.d[u]-1,p[u]+rx);++i){
      if(((i-p[u])/rx)**2+((j-p[w])/ry)**2>1)continue;
      const idx=i*delta[u]+j*delta[w]+p[z]*delta[z];
      if(mask[idx]!==value){mask[idx]=value;changed.push(idx)}
    }
  }
}
export function histogramFocus(vol,plane,slice) {
  const [u,v,w]=axes[plane],d=vol.d,stride=strides(d),C=vol.data;
  let s=0,ss=0,n=0;
  for(let y=1;y<d[v]-1;++y)for(let x=1;x<d[u]-1;++x){
    const i=slice*stride[w]+x*stride[u]+y*stride[v];
    const val=C[i-stride[u]]+C[i+stride[u]]+C[i-stride[v]]+C[i+stride[v]]-4*C[i];
    ++n;s+=val;ss+=val*val;
  }
  return n?Math.max(0,ss/n-(s/n)**2):null;
}

// Analytical engineering phantom. Asymmetric fiducials make flips visible.
export function phantom() {
  const d=[160,146,96], s=[1.2,1.25,2], a=[1.2,0,0,-96,0,1.25,0,-91.25,0,0,2,-96,0,0,0,1];
  const data=new Int16Array(d[0]*d[1]*d[2]), labels=new Uint8Array(data.length);
  let i=0;
  for(let k=0;k<d[2];++k)for(let j=0;j<d[1];++j)for(let h=0;h<d[0];++h){
    const x=(h-80)*s[0], y=(j-73)*s[1],z=(k-48)*s[2];
    const e=(x/82)**2+(y/70)**2+(z/79)**2;
    let v=e<.916?95+Math.round(.36*x-.28*y+.21*z):e<=1?235:0;
    if(((x-28)/18)**2+((y+16)/12)**2+((z+8)/32)**2<=1)v=33;
    if(((x+35)/9)**2+((y-34)/9)**2+((z-15)/12)**2<=1)v=400;
    if(((x-5)/14)**2+((y-31)/10)**2+((z-17)/20)**2<=1)v=155;
    if((x+24)**2+(y+10)**2+z*z<=20*20+1e-9){v=305;labels[i]=1}
    data[i++]=v;
  }
  return {vol:volume({d,a,data,spatial:true,format:'Phantom',modality:'SIM',unit:'mm',form:'analytic'}),labels};
}

// A controlled mask-to-image misregistration exercise. It never moves the image.
export function translateBinary(mask,d,delta){
  requireThat(mask.length===d[0]*d[1]*d[2]&&delta.length===3&&delta.every(Number.isInteger),'grid');
  const result=new Uint8Array(mask.length),[nx,ny,nz]=d,[a,b,c]=delta;
  const x0=Math.max(0,-a),x1=Math.min(nx,nx-a);
  if(x1<=x0)return result;
  const shift=a+nx*(b+ny*c);
  for(let k=Math.max(0,-c);k<Math.min(nz,nz-c);++k)
    for(let j=Math.max(0,-b);j<Math.min(ny,ny-b);++j){
      const start=nx*(j+ny*k);
      result.set(mask.subarray(start+x0,start+x1),start+x0+shift);
    }
  return result;
}

