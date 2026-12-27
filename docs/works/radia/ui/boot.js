// Request the selected public image while the viewer modules are being parsed.
(()=>{
 const id=new URLSearchParams(location.search).get('case')||'mri';
 if(!['mri','nuclei'].includes(id))return;
 const name=id==='mri'?'t1':id,ctrl=new AbortController();
 const preload={id,ctrl,loaded:0};
 globalThis.radiaInitial=preload;
 const img=new Image();
 img.src='data/'+('art-'+id+'2')+'.webp';
 img.alt='';img.id='preview';img.fetchPriority='high';
 document.body.append(img);
 // Only pinned, built-in samples can enter this cache. Never local files or weights.
 const hashes={"t1":"153ed8b73d5561853b122aa2920895d66def73c6aaf749eeb73acf99ccde6580","nuclei":"f5ef36ab4670eade41978d24478afdb55b77bf4fa0755d02b498b66e88d989b3"};
 const url=new URL('data/'+name+'.nii.gz',document.baseURI).href;
 async function valid(buf){
   if(!globalThis.crypto?.subtle)return false;
   const digest=await crypto.subtle.digest('SHA-256',buf);
   return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')===hashes[name];
 }
 async function obtain(){
   let samples;
   try{
     samples=await caches.open('radia-bundled-rc2');
     const match=await samples.match(url);
     if(match){
       const buf=await match.arrayBuffer();
       if(await valid(buf))return buf;
       await samples.delete(url);
     }
   }catch{/* Private browsing may deny persistent storage. */}
   const r=await fetch(url,{signal:ctrl.signal,cache:'force-cache'});
  if(!r.ok)throw Error('network');
  const n=Number(r.headers.get('Content-Length')), reader=r.body.getReader();
  const parts=[];let size=0;
  while(true){
    const {value,done}=await reader.read();if(done)break;
    parts.push(value);size+=value.length;if(size>20000000){ctrl.abort();throw Error('budget')}
    preload.loaded=size;preload.progress?.(n?size/n:null,size);
  }
  const buf=await new Blob(parts).arrayBuffer();
  if(samples&&await valid(buf)&&!ctrl.signal.aborted)
    samples.put(url,new Response(buf)).catch(()=>{});
  return buf
 }
 preload.bytes=obtain().catch(()=>null);
})();
