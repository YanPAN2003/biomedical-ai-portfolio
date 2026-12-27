// A small, deterministic rigid registration engine. Transform direction: moving RAS to fixed RAS.
// A backward map samples the original moving volume exactly once for the final output.
import {apply,identity,mul,inverse,clamp,center,sub,requireThat,volumeSize} from './geometry.mjs';

function translation(offset) {
  const a=identity();
  for(let i=0;i<3;i++)a[4*i+3]=offset[i];
  return a;
}
export const geometricCenter=v=>apply(v.a,v.d.map(n=>(n-1)/2));
export function poseMatrix(params,pivot) {
  const [dx,dy,dz,x,y,z]=params;
  requireThat(params.length===6 && params.every(Number.isFinite),'affine');
  const [a,b,c]=[x,y,z].map(d=>d*Math.PI/180);
  const [sx,sy,sz]=[a,b,c].map(Math.sin),[cx,cy,cz]=[a,b,c].map(Math.cos);
  const rx=[1,0,0,0,0,cx,-sx,0,0,sx,cx,0,0,0,0,1];
  const ry=[cy,0,sy,0,0,1,0,0,-sy,0,cy,0,0,0,0,1];
  const rz=[cz,-sz,0,0,sz,cz,0,0,0,0,1,0,0,0,0,1];
  const rot=mul(rz,mul(ry,rx));
  return mul(translation([pivot[0]+dx,pivot[1]+dy,pivot[2]+dz]),mul(rot,translation(pivot.map(x=>-x))));
}
export const sampling=(f,m,params)=>mul(m.inv,mul(inverse(poseMatrix(params,geometricCenter(m))),f.a));

function linear(buf,nx,ny,nz,x,y,z,outside) {
  if(x<-.00001||y<-.00001||z<-.00001||x>nx-1+.00001||y>ny-1+.00001||z>nz-1+.00001)return outside;
  x=clamp(x,0,nx-1);y=clamp(y,0,ny-1);z=clamp(z,0,nz-1);
  const i=x|0,j=y|0,k=z|0,xy=nx*ny,l=i+j*nx+k*xy;
  const u=i===nx-1?0:1,v=j===ny-1?0:nx,w=k===nz-1?0:xy;
  const a=x-i,b=y-j,c=z-k;
  const a0=buf[l]+(buf[l+u]-buf[l])*a;
  const a1=buf[l+v]+(buf[l+v+u]-buf[l+v])*a;
  const b0=buf[l+w]+(buf[l+w+u]-buf[l+w])*a;
  const b1=buf[l+w+v]+(buf[l+w+v+u]-buf[l+w+v])*a;
  return (a0+(a1-a0)*b)*(1-c)+(b0+(b1-b0)*b)*c;
}

export function resample(f,m,params,outside=NaN,nearest=false) {
  const tr=sampling(f,m,params),[nx,ny,nz]=m.d;
  const out=new Float32Array(volumeSize(f.d));
  let pos=0;
  for(let z=0;z<f.d[2];z++)for(let y=0;y<f.d[1];y++){
    let a=tr[1]*y+tr[2]*z+tr[3],b=tr[5]*y+tr[6]*z+tr[7],c=tr[9]*y+tr[10]*z+tr[11];
    for(let x=0;x<f.d[0];x++,a+=tr[0],b+=tr[4],c+=tr[8]){
      if(!nearest)out[pos++]=linear(m.data,nx,ny,nz,a,b,c,outside);
      else {
        const i=Math.round(a),j=Math.round(b),k=Math.round(c);
        out[pos++]=i<0||j<0||k<0||i>=nx||j>=ny||k>=nz?outside:m.data[i+nx*(j+ny*k)];
      }
    }
  }
  return out;
}
export function similarity(f,m,{metric='nmi',bins=48,target=60000}={}) {
  const stride=Math.max(1,Math.round(Math.cbrt(volumeSize(f.d)/target)));
  const coords=[],data=[],origin=Math.floor(stride/2);
  for(let z=origin;z<f.d[2];z+=stride)for(let y=origin;y<f.d[1];y+=stride)for(let x=origin;x<f.d[0];x+=stride){
    coords.push(x,y,z);
    data.push(f.data[x+f.d[0]*(y+f.d[1]*z)]);
  }
  const [lf,hf]=f.bounds||f.valueRange,[lm,hm]=m.bounds||m.valueRange;
  requireThat(hf>lf&&hm>lm&&data.length>20,'overlap');
  const kf=(bins-1)/(hf-lf),km=(bins-1)/(hm-lm),joint=new Int32Array(bins*bins);
  const hx=new Int32Array(bins),hy=new Int32Array(bins);
  const quant=new Uint16Array(data.length);
  for(let j=0;j<data.length;++j)quant[j]=clamp(Math.round((data[j]-lf)*kf),0,bins-1);
  const [nx,ny,nz]=m.d;
  function entropy(counts,n) {
    let h=0;
    for(let j=0;j<counts.length;++j)if(counts[j])h-=counts[j]*Math.log(counts[j]/n);
    return h/n;
  }
  const evalAt=params=>{
    const a=sampling(f,m,params),nmi=metric==='nmi';
    let n=0,xsum=0,ysum=0,xsq=0,ysq=0,xy=0;
    if(nmi){joint.fill(0);hx.fill(0);hy.fill(0)}
    for(let k=0,j=0;k<data.length;++k,j+=3){
      const x=coords[j],y=coords[j+1],z=coords[j+2];
      const u=x*a[0]+y*a[1]+z*a[2]+a[3];
      const v=x*a[4]+y*a[5]+z*a[6]+a[7];
      const w=x*a[8]+y*a[9]+z*a[10]+a[11];
      const val=linear(m.data,nx,ny,nz,u,v,w,NaN);
      if(!Number.isFinite(val))continue;
      ++n;
      if(nmi){
        const i=quant[k],r=clamp(Math.round((val-lm)*km),0,bins-1);
        ++joint[i*bins+r];++hx[i];++hy[r];
      }else {
        const p=data[k];xsum+=p;ysum+=val;xsq+=p*p;ysq+=val*val;xy+=p*val;
      }
    }
    const overlap=n/data.length;
    let score=-Infinity;
    if(n>=20&&overlap>=.22) {
      if(nmi){
        const h=entropy(joint,n);
        if(h>1e-6 && entropy(hx,n)>1e-6 && entropy(hy,n)>1e-6)
          score=(entropy(hx,n)+entropy(hy,n))/h;
      }else{
        const zscore=(xsq-xsum*xsum/n)*(ysq-ysum*ysum/n);
        if(zscore>1e-10)score=clamp((xy-xsum*ysum/n)/Math.sqrt(zscore),-1,1);
      }
    }
    return {score,overlap,n,objective:score-.015*(1-overlap)};
  };
  return evalAt;
}

export function register(f,m,options={},report=()=>{}) {
  const metric=options.metric||'nmi',rigid=options.kind==='rigid';
  const zero=[0,0,0,0,0,0];
  const begin=(options.params||zero).slice();
  if(!rigid)begin.splice(3,3,0,0,0);
  let p=begin.slice(),evals=0;
  const traces=[];
  const exact=similarity(f,m,{metric,target:145000});
  const initial=exact(p);
  const spacing=Math.max(.5,Math.min(...f.s,...m.s));
  const levels=[Math.min(10,Math.max(4,spacing*5)),Math.min(5,spacing*2.5),spacing,spacing*.5,spacing*.25];
  const angles=[4,2,1,.5,.25];
  for(let stage=0;stage<levels.length;++stage){
    const size=levels[stage],angle=angles[stage];
    const fn=similarity(f,m,{metric,target:[14000,22000,38000,65000,110000][stage]});
    const value=x=>{evals++;return fn(x).objective};
    let best=value(p);
    function consider(q){
      const score=value(q);
      if(score>best+1e-8){p=q;best=score;return true}
      return false;
    }
    if(stage===0){
      const c=sub(geometricCenter(f),geometricCenter(m));
      consider([...c,0,0,0]);
      const anchor=p.slice();
      for(let i=-1;i<=1;++i)for(let j=-1;j<=1;++j)for(let k=-1;k<=1;++k){
        consider([anchor[0]+i*size,anchor[1]+j*size,anchor[2]+k*size,...anchor.slice(3)]);
      }
      requireThat(Number.isFinite(best),'overlap');
    }
    for(let pass=0;pass<7;pass++){
      let changed=false;
      for(let a=0;a<(rigid?6:3);a++){
        const base=p.slice();
        for(const sign of [-1,1]){
          const q=base.slice();q[a]+=sign*(a<3?size:angle);
          if(a>=3&&Math.abs(q[a])>24)continue;
          if(consider(q))changed=true;
        }
      }
      if(!changed)break;
    }
    traces.push({level:stage+1,stepMm:size,params:p.slice(),...fn(p)});
    report((stage+1)/levels.length);
  }
  const final=exact(p);
  requireThat(Number.isFinite(final.score),'overlap');
  const improved=final.objective>initial.objective+1e-8;
  if(!improved)p=begin;
  return {params:p,initial,final:improved?final:initial,improved,evals,metric,kind:rigid?'rigid':'translation',
    traces,forward:poseMatrix(p,geometricCenter(m)),backwardSampling:sampling(f,m,p)};
}
