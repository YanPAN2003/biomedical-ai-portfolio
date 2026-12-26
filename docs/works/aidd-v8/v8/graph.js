// RDKit 2026.09.3 binary molecule format 16.4, ordinary sanitized SMILES only.
// Cross-check atom order, charge, stereo, aromaticity and connectivity with RDKit JSON.
(function(){
const masses=[0, 1.008, 4.003, 6.941, 9.012, 10.812, 12.011, 14.007, 15.999, 18.998, 20.18, 22.99, 24.305, 26.982, 28.086, 30.974, 32.067, 35.453, 39.948, 39.098, 40.078, 44.956, 47.867, 50.944, 51.996, 54.938, 55.845, 58.933, 58.693, 63.546, 65.39, 69.723, 72.61, 74.922, 78.96, 79.904, 83.8, 85.468, 87.62, 88.906, 91.224, 92.906, 95.94, 98.0, 101.07, 102.906, 106.42, 107.868, 112.412, 114.818, 118.711, 121.76, 127.6, 126.904, 131.29, 132.905, 137.328, 138.906, 140.116, 140.908, 144.24, 145.0, 150.36, 151.964, 157.25, 158.925, 162.5, 164.93, 167.26, 168.934, 173.04, 174.967, 178.49, 180.948, 183.84, 186.207, 190.23, 192.217, 195.078, 196.967, 200.59, 204.383, 207.2, 208.98, 209.0, 210.0, 222.0, 223.0, 226.0, 227.0, 232.038, 231.036, 238.029, 237.0, 244.0, 243.0, 247.0, 247.0, 251.0, 252.0, 257.0, 258.0, 259.0, 262.0, 267.0, 268.0, 269.0, 270.0, 269.0, 278.0, 281.0, 281.0, 285.0, 284.0, 289.0, 288.0, 293.0, 292.0, 294.0]
function graph(m){
 const j=JSON.parse(m.get_json()),obj=j.molecules[0],at=obj.atoms,bd=obj.bonds,n=at.length,e=bd.length
 const rep=obj.extensions.find(x=>x.name==='rdkitRepresentation'),b=m.get_as_uint8array(),dv=new DataView(b.buffer,b.byteOffset,b.byteLength)
 function check(x){if(!x)throw Error('GRAPH')}
 check(n>=2&&n<=160&&e>0&&e<=240&&rep.toolkitVersion==='2026.09.3')
 check(dv.getUint32(0,true)===0xdeadbeef&&dv.getUint32(8,true)===16&&dv.getUint32(12,true)===4&&dv.getUint32(20,true)===n&&dv.getUint32(24,true)===e&&b[29]===1)
 let p=30,V=[],E=[],src=[],dst=[],rev=[],deg=Array(n).fill(0),rings=new Set()
 for(const r of rep.atomRings||[])for(let i=0;i<r.length;i++){let u=r[i],v=r[(i+1)%r.length];rings.add(Math.min(u,v)*n+Math.max(u,v))}
 for(const {atoms:[u,v]} of bd){deg[u]++;deg[v]++}
 function hot(a,v){let out=Array(a.length+1).fill(0),i=a.indexOf(v);out[i<0?a.length:i]=1;return out}
 for(let i=0;i<n;i++){
  const a={...j.defaults.atom,...at[i]},z=b[p++],flags=b[p++],mask=dv.getUint32(p,true);p+=4
  check(z===a.z&&z>0&&z<=118&&!a.isotope&&!a.nRad&&!(flags&~96)&&!(mask&~126))
  let charge=mask&2?dv.getInt8(p++):0,chi=mask&4?b[p++]:0,hyb=mask&8?b[p++]:4
  for(let bit of [16,32,64])if(mask&bit)p++
  const ar=+(!!(flags&64))
  check(charge===a.chg&&chi==={unspecified:0,cw:1,ccw:2}[a.stereo]&&ar===+((rep.aromaticAtoms||[]).includes(i)))
  V.push(...hot([...Array.from({length:36},(_,i)=>i+1),53],z),...hot([0,1,2,3,4,5],deg[i]+a.impHs),...hot([-1,-2,1,2,0],charge),...hot([0,1,2,3],chi),...hot([0,1,2,3,4],a.impHs),...hot([1,2,3,5,4,6,7],hyb),ar,masses[z]*.01)
 }
 check(b[p++]===11)
 for(let i=0;i<e;i++){
  const u=b[p++],v=b[p++],flags=b[p++],type=flags&8?b[p++]:1
  check(u===bd[i].atoms[0]&&v===bd[i].atoms[1]&&!(flags&~110)&&[1,2,3,12].includes(type))
  check((type===12)===(rep.aromaticBonds||[]).includes(i))
  if(flags&4)p++
  let stereo=0
  if(flags&2){stereo=b[p++];const count=b[p++];check(count===2&&[2,3,4,5].includes(stereo));p+=count}
  const row=[0,...[1,2,3,12].map(t=>+(type===t)),+(!!(flags&32)),+rings.has(Math.min(u,v)*n+Math.max(u,v)),...hot([0,1,2,3,4,5],stereo)]
  E.push(...row,...row);src.push(u,v);dst.push(v,u);rev.push(i*2+1,i*2)
 }
 check(b[p]===66&&V.length===72*n&&E.length===28*e)
 const dest=new Float32Array(n*2*e)
 dst.forEach((v,i)=>dest[v*2*e+i]=1)
 return {n,edges:2*e,V:new Float32Array(V),E:new Float32Array(E),src,dst,rev,dest}
}
globalThis.atlasGraph=graph
})()
