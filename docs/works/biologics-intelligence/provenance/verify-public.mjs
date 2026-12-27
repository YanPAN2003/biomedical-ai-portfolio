import { createHash } from 'node:crypto';
import {readFileSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import {readLFQ, quantify} from '../lib/quant.mjs';
const url=(file)=>new URL('../'+file,import.meta.url);const read=f=>readFileSync(url(f));
const hash=b=>createHash('sha256').update(b).digest('hex');
const manifest=JSON.parse(read('data/manifest.json'));
for(const [name,v] of Object.entries(manifest)){const b=read('data/'+name);assert.equal(b.length,v.bytes);assert.equal(hash(b),v.sha256);}
const rec=JSON.parse(read('native-data/native-data-receipt.json'));assert.equal(rec.length,9);
for(const row of rec){const b=read('native-data/'+encodeURIComponent(row.file));assert.equal(b.length,row.bytes);assert.equal(hash(b),row.sha256);}
for(const f of ['data/lfq.json','native-data/PeakView_TTOF6600_64w_benchmark_example.xlsx','entry-lfq.svg','entry-real-proteomics.svg'])assert.equal(existsSync(url(f)),false);
// Synthetic arithmetic test fixture, not research data, not a website demo.
const imported=readLFQ('protein,class,A1,A2,A3,B1,B2,B3,expected_log2\nunit-check-1,test,20,20,20,10,10,10,1\nunit-check-2,test,10,10,10,20,20,20,-1');
const q=quantify(imported);assert.equal(q.summary.n,2);assert.ok(q.summary.mae<1e-12);assert.ok(Math.abs(q.rows[0].ratio-1)<1e-12 && Math.abs(q.rows[1].ratio+1)<1e-12);
console.log('PASS: all compact data and native input checksums; non-redistributed LFQ artifacts absent; local-only import arithmetic verified.');
