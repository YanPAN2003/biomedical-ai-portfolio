const {chromium}=require("playwright");
const assert=require("node:assert/strict");const path=require("node:path");
(async()=>{const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||"msedge",headless:true});
try{for(const width of [1440,390]){
let page=await browser.newPage({viewport:{width,height:950},isMobile:width===390,hasTouch:width===390});
let errors=[];page.on("pageerror",e=>errors.push(e.message));
assert.equal((await page.goto((process.env.PORTFOLIO_BASE_URL||"http://127.0.0.1:18731/")+"works/aidd/",{waitUntil:"domcontentloaded"})).status(),200);
await page.waitForFunction(()=>document.querySelector("#unique").textContent==="21,248",{},{timeout:20000});
await page.waitForFunction(()=>!document.querySelector("#docking").hidden,{},{timeout:20000});
assert.equal(await page.locator("#assay option").count(),9);
assert.equal(await page.locator("#site option").count(),3);
assert.equal(await page.locator("#unique").innerText(),"21,248");
assert.equal(await page.locator("#multiStats>div").count(),4);
assert.equal(await page.locator("#dock-select option").count(),14);
assert.equal(await page.locator("#status").innerText(),"");
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
const before=await page.locator("#structure").evaluate(e=>e.toDataURL());
await page.locator("#pose").selectOption("energy");const after=await page.locator("#structure").evaluate(e=>e.toDataURL());assert.notEqual(before,after);
await page.locator("#site").selectOption("1");assert.match(await page.locator("#zinc").innerText(),/16.62/);
await page.locator("#site").selectOption("0");await page.locator("#pose").selectOption("best");
await page.locator("#assay").selectOption("ESOL");await page.locator("#model").selectOption("KERMT v2 ridge");assert.match(await page.locator("#metricrows").innerText(),/KERMT v2 ridge/);
await page.locator("#split").selectOption("random");assert.equal(await page.locator("#model option").count(),5);
await page.locator("#split").selectOption("scaffold");await page.locator("#model").selectOption("ChemFMv2 LoRA");assert.match(await page.locator("#metricrows").innerText(),/ChemFMv2 LoRA/);
await page.locator("#space").scrollIntoViewIfNeeded();const cb=await page.locator("#space").boundingBox();await page.mouse.click(cb.x+cb.width*.48,cb.y+cb.height*.52);
assert.match(await page.locator("#point").innerText(),/实测/);assert.match(await page.locator("#review-output").innerText(),/复核/);
await page.locator("#dock-select").selectOption("4");assert.match(await page.locator("#dock-summary").innerText(),/RMSD/);
await page.locator("#en").click();await page.waitForFunction(()=>document.querySelector("h1").textContent.includes("Molecular Intelligence"));
assert.match(await page.locator("#foundation-detail").innerText(),/encoder parameters/);
assert.match(await page.locator("#gen-quality").innerText(),/98.0%/);
assert.match(await page.locator("#deploy-summary").innerText(),/FastAPI checks passed/);
assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
assert.deepEqual(errors,[]);
await page.locator("#zh").click();await page.locator("#dock-select").selectOption("0");await page.locator("#assay").selectOption("ESOL");await page.locator("#model").selectOption("ChemFMv2 ridge");await page.evaluate(()=>window.scrollTo(0,0));
await page.screenshot({path:path.join(__dirname,"aidd-"+width+".png")});
if(width===1440){await page.locator(".stage").screenshot({path:path.join(__dirname,"aidd-cover.png")});await page.locator("#docking").screenshot({path:path.join(__dirname,"aidd-docking.png")});await page.locator("#multitask").screenshot({path:path.join(__dirname,"aidd-multitask.png")})}
console.log(width+"px: 9 tasks, 3 sites, 14 poses, locale, controls, all modules and no horizontal overflow passed");await page.close()}}
finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
