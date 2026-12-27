import {volume,volumeSize,validateDims,requireThat,identity,spacing,assertAffine,
  nativeBuffer,mul,MAX_BYTES,sameGrid} from './geometry.mjs';

const formats = new Map([
  [2, Uint8Array], [4,Int16Array], [8,Int32Array], [16,Float32Array], [64,Float64Array],
  [256,Int8Array], [512,Uint16Array], [768,Uint32Array]
]);
const nativeLE = new Uint8Array(new Uint16Array([1]).buffer)[0]===1;

export async function readStream(stream, limit=MAX_BYTES, progress) {
  const chunks=[], reader=stream.getReader();
  let size=0;
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if(done) break;
      size+=value.byteLength;
      if(size>limit) {await reader.cancel();requireThat(false,'budget')}
      chunks.push(value);
      progress?.(size);
    }
  } finally { reader.releaseLock() }
  if(chunks.length===1 && chunks[0].buffer.byteLength===size) return chunks[0].buffer;
  const dst=new Uint8Array(size);
  let p=0;
  for(const chunk of chunks){dst.set(chunk,p);p+=chunk.byteLength}
  return dst.buffer;
}
export async function uncompress(buf) {
  requireThat(buf.byteLength<=MAX_BYTES,'budget');
  const sig=new Uint8Array(buf,0,Math.min(2,buf.byteLength));
  if(sig[0]!==31 || sig[1]!==139) return buf;
  requireThat(typeof DecompressionStream==='function','gzip');
  try {return await readStream(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip')))}
  catch(e){if(e.code==='budget') throw e; requireThat(false,'gzip')}
}
export async function compressed(buf) {
  if(typeof CompressionStream!=='function') return null;
  return new Response(new Blob([buf]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
}
function quaternion(f,unit) {
  let b=f(256),c=f(260),d=f(264);
  const q=b*b+c*c+d*d;
  requireThat(q<1.0001 && Number.isFinite(q),'affine');
  let a=Math.sqrt(Math.max(0,1-q));
  if (1-q<1e-7) {const scale=1/Math.sqrt(q); b*=scale;c*=scale;d*=scale;a=0}
  const s=[f(80),f(84),f(88)];
  requireThat(s.every(n=>n>0&&Number.isFinite(n)),'affine');
  s[2]*=f(76)<0?-1:1;
  const rotation=[a*a+b*b-c*c-d*d,2*b*c-2*a*d,2*b*d+2*a*c,
    2*b*c+2*a*d,a*a+c*c-b*b-d*d,2*c*d-2*a*b,
    2*b*d-2*a*c,2*c*d+2*a*b,a*a+d*d-c*c-b*b];
  const out=identity();
  for(let r=0;r<3;++r){
    for(let k=0;k<3;++k) out[4*r+k]=rotation[3*r+k]*s[k]*unit;
    out[4*r+3]=f(268+4*r)*unit;
  }
  return out;
}
export function decodeNifti(buf, options={}) {
  requireThat(buf.byteLength>=352,'truncated');
  const v=new DataView(buf);
  const le=v.getInt32(0,true)===348;
  requireThat(le||v.getInt32(0,false)===348,'nifti');
  const i=n=>v.getInt16(n,le), f=n=>v.getFloat32(n,le);
  requireThat(v.getUint32(344,false)===0x6e2b3100,'nifti');
  const rank=i(40);
  requireThat(rank>=2&&rank<=7,'shape');
  for(let k=4;k<=rank;k++)requireThat(i(40+2*k)===1,'multiframe');
  const d=[i(42),i(44),rank===2?1:i(46)];
  validateDims(d);
  const type=i(70),T=formats.get(type);
  requireThat(T&&T.BYTES_PER_ELEMENT*8===i(72),'datatype');
  const n=volumeSize(d),size=T.BYTES_PER_ELEMENT,offset=f(108);
  requireThat(Number.isInteger(offset)&&offset>=352&&offset%16===0&&offset+n*size<=buf.byteLength,'truncated');
  let data;
  if (nativeLE===le||size===1) data=new T(buf,offset,n);
  else {
    const temp=new Uint8Array(n*size), src=new Uint8Array(buf,offset,n*size);
    for(let k=0;k<temp.length;k+=size)for(let j=0;j<size;j++)temp[k+j]=src[k+size-j-1];
    data=new T(temp.buffer);
  }
  const slope=f(112), intercept=f(116);
  requireThat(!Number.isNaN(slope)?Number.isFinite(slope):true,'scaling');
  if (Number.isFinite(slope)&&slope!==0&&(slope!==1||intercept!==0)) {
    requireThat(Number.isFinite(intercept),'scaling');
    const adj=new Float32Array(n);
    for(let k=0;k<n;++k)adj[k]=slope*data[k]+intercept;
    data=adj;
  }
  const units=v.getUint8(123)&7, scale=({1:1000,2:1,3:.001})[units];
  const warnings=[];
  const sCode=i(254),qCode=i(252);
  const oriented=sCode>0||qCode>0;
  if(!scale && !options.pixelGrid)warnings.push('unknownUnits');
  if(!oriented && !options.pixelGrid)warnings.push('noOrigin');
  let a=identity(), form='index';
  if(sCode>0){
    a=Array.from({length:12},(_,j)=>f(280+4*j)*(scale||1)).concat(0,0,0,1);
    form='sform';
    if(qCode>0){
      try {
        const b=quaternion(f,scale||1);
        if(!sameGrid({d,a,spatial:true},{d,a:b,spatial:true},.1))warnings.push('formConflict');
      } catch {warnings.push('formConflict')}
    }
  } else if(qCode>0) {
    a=quaternion(f,scale||1);
    form='qform';
  }
  // A unitless or unlocated volume never acquires invented patient coordinates.
  assertAffine(a);
  const spatial=Boolean(oriented&&scale&&!options.pixelGrid);
  const hasOrientation=oriented&&!options.pixelGrid;
  const primary=hasOrientation?a:identity();
  const vol=volume({d,a:primary,data,spatial:hasOrientation,warnings,form,format:'NIfTI-1',
    spaceCode:sCode>0?sCode:qCode,modality:options.modality||'VOL',hu:!!options.hu,
    unit:spatial?'mm':'px',rawUnitCode:units, intensityScale:slope||1});
  if (!spatial) {
    vol.spatial=false;
    vol.s=[1,1,1];
  }
  return vol;
}
export async function readNifti(buf,opt){return decodeNifti(await uncompress(buf),opt)}

export function encodeNifti(vol,values=vol.data,{native=true,mask=false}={}) {
  requireThat(values.length===volumeSize(vol.d),'shape');
  const d=native?vol.native.d:vol.d;
  const a=native?vol.native.a:vol.a;
  let pixels=native?nativeBuffer(vol,values):values;
  if(mask && !(pixels instanceof Uint8Array))pixels=Uint8Array.from(pixels,n=>n!==0?1:0);
  const spec=Array.from(formats).find(([,T])=>pixels instanceof T);
  requireThat(spec,'datatype');
  const buf=new ArrayBuffer(352+pixels.byteLength), h=new DataView(buf);
  const si=(k,x)=>h.setInt16(k,x,true),sf=(k,x)=>h.setFloat32(k,x,true);
  h.setInt32(0,348,true); si(40,3);
  for(let k=0;k<7;k++)si(42+2*k,d[k]||1);
  si(68,mask?1002:0); si(70,spec[0]);si(72,spec[1].BYTES_PER_ELEMENT*8);
  sf(76,1);
  spacing(a).forEach((x,k)=>sf(80+4*k,x));
  sf(108,352);sf(112,1);sf(116,0);
  h.setUint8(123,vol.spatial?2:0);
  if(vol.spatial||vol.form==='qform'||vol.form==='sform'){
    si(254,Math.max(1,vol.spaceCode||1));
    a.slice(0,12).forEach((x,k)=>sf(280+4*k,x));
  }
  h.setUint32(344,0x6e2b3100,false);
  new Uint8Array(buf,352).set(new Uint8Array(pixels.buffer,pixels.byteOffset,pixels.byteLength));
  return buf;
}
export function checkedMask(vol,mask,{allowPixels=false}={}) {
  requireThat(sameGrid(vol,mask) && (vol.spatial||allowPixels),'grid');
  const out=new Uint8Array(mask.data.length);
  let max=0;
  for(let i=0;i<out.length;++i) {
    const x=mask.data[i];
    requireThat(Number.isInteger(x)&&x>=0&&x<=65535,'label');
    out[i]=x>0?1:0;
    if(x>max)max=x;
  }
  return {data:out,maxLabel:max};
}
export function withOffset(vol, delta) {
  const t=identity();
  [t[3],t[7],t[11]]=delta;
  const a=mul(t,vol.a);
  return volume({d:vol.d,a,data:vol.data,modality:vol.modality,spatial:vol.spatial,format:vol.format});
}
