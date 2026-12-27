// Voxel centres are integer indices. Matrices are flat row-major RAS+ mm.
// Memory order is x-fastest. No interpolation is used to reorient a source volume.
export const identity = () => [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const dot = (x, y) => x[0]*y[0] + x[1]*y[1] + x[2]*y[2];
export const cross = (x, y) => [
  x[1]*y[2]-x[2]*y[1], x[2]*y[0]-x[0]*y[2], x[0]*y[1]-x[1]*y[0]
];
export const sub = (x, y) => x.map((v, k) => v - y[k]);
export const col = (a, k) => [a[k],a[4+k],a[8+k]];
export const norm = x => Math.hypot(...x);
export const unit = x => {const d = norm(x); return x.map(v => v/d)};
export const spacing = a => [0,1,2].map(k => norm(col(a,k)));
export const det = a => dot(col(a,0),cross(col(a,1),col(a,2)));
export const apply = (a, [x,y,z]) => [
  a[0]*x+a[1]*y+a[2]*z+a[3], a[4]*x+a[5]*y+a[6]*z+a[7], a[8]*x+a[9]*y+a[10]*z+a[11]
];
export const at = ([nx,ny],[i,j,k]) => i+nx*(j+k*ny);
export const volumeSize = ([x,y,z]) => x*y*z;
export const center = d => d.map(n => Math.floor(n/2));
export const strides = d => [1,d[0],d[0]*d[1]];
export const axes = [[1,2,0],[0,2,1],[0,1,2]]; // sagittal, coronal, axial
export const close = (a,b,tol=1e-4) => a.length===b.length && a.every((x,i) => Math.abs(x-b[i])<=tol);
export const MAX_VOXELS = 64*1024*1024;
export const MAX_BYTES = 300*1024*1024;
export function requireThat(ok, code, detail='') {
  if (!ok) throw Object.assign(new Error(code), {code,detail});
}
export function validateDims(d) {
  requireThat(d.length===3 && d.every(n => Number.isInteger(n) && n>=1 && n<=8192),'shape');
  requireThat(volumeSize(d)<=MAX_VOXELS,'budget');
}
export function mul(a,b) {
  const m = new Array(16).fill(0);
  for(let i=0;i<4;++i) for(let j=0;j<4;++j) for(let k=0;k<4;++k)
    m[4*i+j]+=a[4*i+k]*b[k*4+j];
  return m;
}
export function inverse(a) {
  const x=col(a,0), y=col(a,1), z=col(a,2), t=col(a,3), d=det(a);
  requireThat(Number.isFinite(d) && Math.abs(d)>1e-12,'affine');
  const out = [];
  for (const v of [cross(y,z),cross(z,x),cross(x,y)]) out.push(...v.map(n=>n/d),-dot(v,t)/d);
  return out.concat([0,0,0,1]);
}
export function orientation(v) {
  const labels=[['L','R'],['P','A'],['I','S']];
  return [0,1,2].sort((a,b)=> Math.abs(v[b])-Math.abs(v[a]))
    .filter(i=>Math.abs(v[i])>.12).map(i=>labels[i][v[i]>0?1:0]).join('');
}
export function assertAffine(a) {
  requireThat(a.length===16 && a.every(Number.isFinite) && close(a.slice(12),[0,0,0,1]),'affine');
  const s=spacing(a);
  requireThat(s.every(v=>v>=.0001 && v<10000) && Math.abs(det(a))>1e-12,'affine');
  for (let i=0;i<3;++i) for(let j=0;j<i;++j)
    requireThat(Math.abs(dot(unit(col(a,i)),unit(col(a,j)))) < 1e-4,'shear');
}
const choices=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
function bestOrder(a) {
  const s=spacing(a);
  let score=-1, order;
  for(const p of choices) {
    let value=0;
    for(let i=0;i<3;++i) value+=Math.abs(a[4*i+p[i]])/s[p[i]];
    if (value>score) {score=value; order=p}
  }
  // A single-slice acquisition moves its flat axis last. Never mutate the lookup table.
  return order.slice();
}
function mapBuffer(input, d, src, map, reverse=false) {
  if (!map || close(map,identity(),0)) return input;
  const out=new input.constructor(input.length);
  const [u,v,w]=[0,1,2].map(k=>at(src,col(map,k)));
  const base=at(src,col(map,3));
  let i=0;
  for(let z=0;z<d[2];++z) for(let y=0;y<d[1];++y) {
    let j=base+y*v+z*w;
    if (reverse) for(let x=0;x<d[0];++x,j+=u) out[j]=input[i++];
    else for(let x=0;x<d[0];++x,j+=u) out[i++]=input[j];
  }
  return out;
}
export function nativeBuffer(vol, buf) {
  return mapBuffer(buf,vol.d,vol.native.d,vol.native.map,true);
}
export function volume(raw) {
  const {d:src, a, data, spatial=true, warnings=[]}=raw;
  validateDims(src); assertAffine(a);
  requireThat(data.length===volumeSize(src),'truncated');
  const order=spatial?bestOrder(a):[0,1,2];
  const single=src.filter(n=>n===1).length;
  requireThat(single<=1, 'shape');
  // A single-frame input remains a slice even for a sagittal acquisition.
  if (single) {
    const flat=src.indexOf(1);
    order.splice(order.indexOf(flat),1); order.push(flat);
  }
  const map=new Array(16).fill(0); map[15]=1;
  const d=order.map(i=>src[i]);
  for(let i=0;i<3;++i){
    const j=order[i], v=col(a,j);
    const k=single?v.map(Math.abs).indexOf(Math.max(...v.map(Math.abs))):i;
    const sign=spatial && a[k*4+j]<0?-1:1;
    map[4*j+i]=sign; map[4*j+3]=sign<0?src[j]-1:0;
  }
  const A=mul(a,map), s=spacing(A);
  const oblique=spatial && order.some((_,i) => Math.max(...unit(col(A,i)).map(Math.abs))<.99999);
  const voxels=mapBuffer(data,d,src,map);
  let min=Infinity,max=-Infinity;
  for(let i=0;i<voxels.length;++i){
    const val=voxels[i];
    if(!Number.isFinite(val)) requireThat(false,'nonfinite');
    if(val<min) min=val;
    if(val>max) max=val;
  }
  return {...raw,d,a:A,s,spatial,oblique,inv:inverse(A),valueRange:[min,max],data:voxels,
    native:{a:a.slice(),d:src.slice(),map},single:!!single,
    warnings:[...warnings,...(oblique?['oblique']:[]),...(min===max?['constant']:[])]};
}
export function sameGrid(p,q,tol=.01) {
  if (!close(p.d,q.d,0)||p.spatial!==q.spatial) return false;
  // Test all eight corners, not merely coefficients rounded at the origin.
  for(let corner=0;corner<8;++corner) {
    const ijk=p.d.map((n,k)=>corner & (1<<k)?Math.max(1,n-1):0);
    if(norm(sub(apply(p.a,ijk),apply(q.a,ijk)))>tol) return false;
  }
  return true;
}
export function distance(vol, p, q) {
  return vol.spatial?norm(sub(apply(vol.a,p),apply(vol.a,q))):norm(sub(p,q));
}
export function sampleLinear(arr,d,x,y,z,outside=0) {
  const [nx,ny,nz]=d;
  if(x<0||x>nx-1||y<0||y>ny-1||z<0||z>nz-1) return outside;
  const i=x|0,j=y|0,k=z|0,w=nx*ny, a=i+j*nx+k*w;
  const u=i<nx-1?1:0,v=j<ny-1?nx:0,h=k<nz-1?w:0;
  const X=x-i,Y=y-j,Z=z-k;
  const l=(arr[a]*(1-X)+arr[a+u]*X)*(1-Y)+(arr[a+v]*(1-X)+arr[a+u+v]*X)*Y;
  const r=(arr[a+h]*(1-X)+arr[a+h+u]*X)*(1-Y)+(arr[a+h+v]*(1-X)+arr[a+h+u+v]*X)*Y;
  return l+(r-l)*Z;
}
export function boundingBox(buf,d) {
  const lo=[...d],hi=[-1,-1,-1];
  const [nx,ny]=d, nxy=nx*ny;
  let count=0;
  for(let i=0;i<buf.length;++i) if(buf[i]){
    count++;
    const x=i%nx,y=Math.floor(i/nx)%ny,z=Math.floor(i/nxy);
    if(x<lo[0])lo[0]=x;if(y<lo[1])lo[1]=y;if(z<lo[2])lo[2]=z;
    if(x>hi[0])hi[0]=x;if(y>hi[1])hi[1]=y;if(z>hi[2])hi[2]=z;
  }
  return {lo,hi,count,touch:count>0&&d.some((n,i)=>n>1 && (lo[i]===0||hi[i]===n-1))};
}
