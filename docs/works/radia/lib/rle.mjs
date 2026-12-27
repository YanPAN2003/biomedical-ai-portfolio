// DICOM PS3.5 A.4.2 and Annex G. Only one monochrome frame, one fragment.
// Keep the data encapsulated until the series grid & total size have been checked.
import {requireThat} from './geometry.mjs';

function check(ok) {requireThat(ok,'rle')}
export function fragment(buf,pos) {
  const d=new DataView(buf);
  const u=i=>{check(i>=0&&i+4<=d.byteLength);return d.getUint32(i,true)};
  check(u(pos)===0xe000fffe);
  const bot=u(pos+4);
  check(bot===0||(bot===4&&u(pos+8)===0));
  pos+=8+bot;
  check(u(pos)===0xe000fffe);
  const bytes=u(pos+4),start=pos+8;
  check(bytes>=64&&bytes%2===0);
  check(u(start+bytes)===0xe0ddfffe&&u(start+bytes+4)===0);
  return new Uint8Array(buf,start,bytes);
}
export function decodeRle(raw,w,h,bits){
  const d=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);
  const parts=bits/8, n=w*h;
  check(raw.length>=64&&(parts===1||parts===2)&&d.getUint32(0,true)===parts);
  const offsets=[];
  for(let i=1;i<=15;i++){
    const a=d.getUint32(4*i,true);
    if(i<=parts) {
      check((i===1?a===64:a>offsets.at(-1))&&a%2===0&&a<raw.length);
      offsets.push(a);
    } else check(a===0);
  }
  offsets.push(raw.length);
  const plane=new Uint8Array(n*parts);
  for(let k=0;k<parts;k++){
    let p=offsets[k],end=offsets[k+1],out=parts-k-1;
    for(let y=0;y<h;y++){
      let left=w;
      while(left){
        check(p<end);
        const code=raw[p++];
        if(code===128)continue;
        const run=code<128?code+1:257-code;
        check(run<=left);left-=run;
        if(code<128){
          check(p+run<=end);
          for(let i=0;i<run;i++,out+=parts)plane[out]=raw[p++];
        }else{
          check(p<end);const val=raw[p++];
          for(let i=0;i<run;i++,out+=parts)plane[out]=val;
        }
      }
    }
    check(p===end||(p===end-1&&raw[p]===0));
  }
  return new DataView(plane.buffer);
}
