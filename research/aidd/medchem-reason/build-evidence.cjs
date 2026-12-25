"use strict";
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('node:assert/strict');
const args=process.argv.slice(2),r=args[0],sourceDir=args[1],out=args[2]||__dirname;
if(!r||!sourceDir) throw new Error('Usage: node build-evidence.cjs path/to/docs/works/aidd path/to/raw/data [output-directory]');
const sha=b=>crypto.createHash("sha256").update(b).digest("hex");
const read=n=>{const b=fs.readFileSync(path.join(r,n));return {data:JSON.parse(b),sha256:sha(b)}};
const identity=read('identity-evidence.json'),dossiers=read('reference_dossiers.json'),p=read('provenance.json');
const assays={
 'ESOL':{name:'ESOL',label:'measured log solubility in mols per litre',rawId:'Compound ID',unit:'log mol/L'},
 'FreeSolv':{name:'FreeSolv',label:'expt',rawId:'iupac',unit:'kcal/mol'},
 'Lipophilicity':{name:'Lipophilicity',label:'exp',rawId:'CMPD_CHEMBLID',unit:'logD'},
 'Caco2':{name:'Caco2 / Wang',label:'Y',unit:'log10(cm/s)'},
 'AqSolDB':{name:'AqSolDB',label:'Y',unit:'log mol/L'},
 'PPBR':{name:'PPBR / AZ',label:'Y',unit:'% bound'},
 'Microsome clearance':{name:'Microsome clearance / AZ',label:'Y',unit:'µL/min/mg'},
 'Hepatocyte clearance':{name:'Hepatocyte clearance / AZ',label:'Y',unit:'µL/min/10^6 cells'},
 'Half-life':{name:'Half-life / Obach',label:'Y',unit:'hours'}
};
function csv(text){
 let result=[],row=[],field='',quoted=false,line=1,start=1;
 function emit(){row.push(field);result.push({line:start,values:row});row=[];field='';}
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++}else quoted=false;}else {field+=c;if(c==='\n')line++}}
  else if(c==='"'&&field==='')quoted=true;
  else if(c===','){row.push(field);field=''}
  else if(c==='\n'){if(field.endsWith('\r'))field=field.slice(0,-1);emit();line++;start=line}
  else field+=c;
 }
 if(quoted)throw Error('unterminated quote');if(field||row.length){if(field.endsWith('\r'))field=field.slice(0,-1);emit()}
 const header=result.shift().values.map((x,i)=>i===0?x.replace(/^\uFEFF/,''):x);
 return [header,result.filter(x=>x.values.length>1)];
}
const med=a=>{const s=a.slice().sort((x,y)=>x-y),n=s.length;return n%2?s[(n-1)/2]:(s[n/2-1]+s[n/2])/2};
const near=(a,b)=>Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(a),Math.abs(b));
(async()=>{
 const rdDir=path.join(r,'rdkit-web'),init=require(path.join(rdDir,'RDKit_minimal.js'));
 const rd=await init({wasmBinary:fs.readFileSync(path.join(rdDir,'RDKit_minimal.wasm'))});
 function canonical(s){let m=null;try{m=rd.get_mol(s.trim());return m&&m.is_valid()?m.get_smiles():null}catch{return null}finally{if(m)m.delete()}}
 const cases=identity.data.cases.map(c=>({id:c.pdb,drug:c.drug,drug_zh:c.drug_zh,gene:c.gene,canonical:c.canonical,inchi_key:c.inchi_key,pdb_source:c.pdb_source,observations:{}}));
 assert.equal(cases.length,25);
 const lookup=new Map();for(const c of cases){assert.equal(canonical(c.canonical),c.canonical,'Reference identity mismatch '+c.id);assert(!lookup.has(c.canonical));lookup.set(c.canonical,c)}
 const sources={},notes=[];
 for(const [a,cfg] of Object.entries(assays)){
   const s=p.data.datasets[a],b=fs.readFileSync(path.join(sourceDir,s.filename));assert.equal(sha(b),s.sha256,'Source hash mismatch '+a);
   assert.equal(cfg.unit,s.units); const text=b.toString('utf8'),[head,records]=csv(text);
   const smi=head.indexOf('SMILES')>-1?head.indexOf('SMILES'):head.indexOf('smiles'),y=head.indexOf(cfg.label),rid=cfg.rawId?head.indexOf(cfg.rawId):-1;
   assert(smi>=0&&y>=0);assert.equal(records.length,s.raw_rows,'Unexpected raw data count '+a);
   let parsed=0,invalid=0,matched=0;const hits=new Map();
   for(const row of records){assert.equal(row.values.length,head.length,'Column mismatch '+a+' line '+row.line); const v=row.values[y]; const x=Number(v);
     if(v.trim()===''||!Number.isFinite(x)){invalid++;continue}
     const can=canonical(row.values[smi]); if(!can){invalid++;continue}
     parsed++;const c=lookup.get(can);if(!c)continue;
     matched++;const cell=hits.get(c.id)||[];cell.push({line:row.line,source_id:rid>=0?row.values[rid]:null,source_value:v,value:x,identity:'exact_canonical',source_smiles:row.values[smi].trim()});hits.set(c.id,cell);
   }
   sources[a]={id:a,display:cfg.name,filename:s.filename,source_url:s.url,sha256:s.sha256,raw_rows:records.length,parsed_numeric_identity_rows:parsed,invalid_rows:invalid,matched_raw_rows:matched,exact_reference_cells:hits.size,value_column:cfg.label,source_unit:cfg.unit,source_note:s.note};
   for(const c of cases){ const raw=hits.get(c.id)||[],obs=raw.length?med(raw.map(x=>x.value)):null, d=dossiers.data.dossiers[c.id].assays[a];assert.equal(d.unit,cfg.unit);
     if(d.observed===null)assert.equal(obs,null,c.id+' / '+a);else assert(obs!==null&&near(obs,d.observed),c.id+' / '+a+': '+obs+' ≠ '+d.observed);
     const old=identity.data.cases.find(t=>t.pdb===c.id).observations.find(v=>v.assay===a);
     assert.equal(Boolean(old),obs!==null,c.id+' / identity audit '+a);if(old)assert(near(old.observed,obs));
     c.observations[a]={source:a,unit:cfg.unit,rows:raw,median:obs,range:raw.length?[Math.min(...raw.map(x=>x.value)),Math.max(...raw.map(x=>x.value))]:null,models:Object.fromEntries(Object.entries(d.models).map(([n,m])=>[n,{prediction:m.prediction,lo:m.lo,hi:m.hi,nominal_level:0.9,calibration:m.calibration}]))};
   }
   console.log(a,'raw',records.length,'parsed',parsed,'exact matched rows',matched,'reference cells',hits.size);
 }
 const rows=Object.values(sources).reduce((n,x)=>n+x.matched_raw_rows,0), cells=Object.values(sources).reduce((n,x)=>n+x.exact_reference_cells,0),multi=cases.flatMap(c=>Object.values(c.observations)).filter(x=>x.rows.length>1).length;
 assert.equal(cells,41);assert.equal(cases.length*Object.keys(sources).length,225);
 const evidence={version:'1.0',scope:'Fixed known references only. Numerical provenance audit, no molecule design, structural optimization, clinical interpretation or candidate selection. Dataset-level source values are as distributed. The source-specific median is an aggregation rule, not a new observation. Measurements cannot be pooled across sources.',reference:{title:'Introducing MedChemBench',date:'2026-11-20',url:'https://openai.com/index/introducing-medchembench/',note:'Independent evidence-audit extension, not official benchmark problems or scores.'},identity_engine:rd.version(),build_inputs:{'identity-evidence.json':identity.sha256,'reference_dossiers.json':dossiers.sha256,'provenance.json':p.sha256,'rdkit-web/RDKit_minimal.wasm':sha(fs.readFileSync(path.join(rdDir,'RDKit_minimal.wasm')))},coverage:{fixed_reference_cases:25,datasets:9,raw_source_records:Object.values(sources).reduce((n,x)=>n+x.raw_rows,0),exact_measured_cells:cells,matched_raw_rows:rows,multirow_cells:multi,missing_cells:225-cells},sources,cases};
 fs.writeFileSync(path.join(out,'medchem-reason-data.json'),JSON.stringify(evidence));
 console.log('coverage',evidence.coverage);
 console.log('multi-row cells',cases.flatMap(c=>Object.values(c.observations).filter(x=>x.rows.length>1).map(x=>[c.drug,x.source,x.rows.map(y=>y.value)])));
})().catch(e=>{console.error(e);process.exitCode=1});
