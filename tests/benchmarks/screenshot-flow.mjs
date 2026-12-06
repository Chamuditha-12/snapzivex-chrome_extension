
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

// Run with node tests/benchmarks/screenshot-flow.mjs. Both providers always use mocks.
const project = fileURLToPath(new URL('../../', import.meta.url));
const chromePath = process.env.SNAPZIVEX_CHROME_BINARY || (process.platform === 'win32'
    ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome');
const comparisonQuality = process.env.SNAPZIVEX_BENCH_JPEG_QUALITY;
if (comparisonQuality !== undefined && !/^(?:[1-9]?[0-9]|100)$/.test(comparisonQuality)) {
    throw new Error('SNAPZIVEX_BENCH_JPEG_QUALITY must be an integer from 0 to 100');
}

const token = 'd'.repeat(64);
Object.assign(process.env, {
 HOST:'127.0.0.1', PORT:'0', BACKEND_ACCESS_TOKEN:token,
 AI_MOCK_MODE:'true', CLAUDE_MOCK_MODE:'true', DEEPSEEK_MOCK_MODE:'true',
 DEEPSEEK_MODEL:'deepseek-flash'
});
const { server: backend } = await import('../../backend/src/server.js');
if (!backend.listening) await once(backend,'listening');
let healthCount = 0, analysisCount = 0;
const requestBytes = [];
const requestTimings = [];
backend.prependListener('request', (req, res) => { if (req.url === '/health') healthCount++; if (req.url === '/api/analyze') { analysisCount++; requestBytes.push(Number(req.headers['content-length'])); const start = performance.now(); res.once('finish',()=>requestTimings.push(performance.now()-start)); } });
const page = createServer((req,res) => {
 res.setHeader('Content-Type','text/html; charset=utf-8');
 const examples = Array.from({ length: 15 }, (_, index) => `
  <article><b>Example ${index + 1}</b><pre><b>const</b> lesson = [12, 24, 36, 48];
<b>let</b> count = ${index};
for (const value of lesson) {
  count += value;
}
<em>// Compare reduce and map.</em>
const scaled = lesson.map(x =&gt; x * 2);</pre></article>`).join('');
 res.end(`<!doctype html><meta charset="utf-8"><title>JavaScript lesson</title>
  <style>
   body{margin:0;background:#eef2f7;color:#172336;font:17px system-ui}
   main{padding:28px}h1{margin:0 0 12px}
   section{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
   article{border:1px solid #8193ab;background:#fff;padding:12px}
   pre{font:13px/1.45 Consolas,monospace;white-space:pre-wrap;margin:8px 0;color:#1b273d}
   b{color:#205299}em{color:#277455}
  </style><main><h1>JavaScript variables and arrays</h1>
  <p>Use const for stable bindings, let for counters, and map for transformations.</p>
  <section>${examples}</section></main>`);
}).listen(0,'127.0.0.1');
await once(page,'listening');

const base = path.resolve(os.tmpdir());
const scratch = mkdtempSync(path.join(base,'snapzivex-browser-test-'));
const ext = path.join(scratch,'extension');
let child;
let step = 'stage local test copy';

function client(pipeRead,pipeWrite) {
 let buffer = Buffer.alloc(0), id = 0;
 const pending = new Map();
 pipeRead.on('data', chunk => {
  buffer = Buffer.concat([buffer,chunk]);
  let end;
  while ((end = buffer.indexOf(0)) >= 0) {
   const response = JSON.parse(buffer.subarray(0,end).toString());
   buffer = buffer.subarray(end + 1);
   const waiter = pending.get(response.id);
   if (!waiter) continue;
   pending.delete(response.id);
   clearTimeout(waiter.timer);
   if (response.error) waiter.reject(new Error(waiter.method + ' protocol error ' + (waiter.method === 'Extensions.triggerAction' ? response.error.message : response.error.code)));
   else waiter.resolve(response.result);
  }
 });
 return (method,params = {},sessionId) => new Promise((resolve,reject) => {
  const message = {id:++id,method,params};
  if (sessionId) message.sessionId = sessionId;
  const timer = setTimeout(()=>{ pending.delete(message.id); reject(new Error(method + ' timed out')); },5000);
  pending.set(message.id,{method,resolve,reject,timer});
  pipeWrite.write(JSON.stringify(message) + '\0');
 });
}

async function until(read) {
 for (let i = 0; i < 70; i++) {
  const value = await read();
  if (value) return value;
  await delay(75);
 }
 throw new Error('condition timed out');
}

try {
 cpSync(path.join(project,'src'),path.join(ext,'src'),{recursive:true});
 cpSync(path.join(project,'assets'),path.join(ext,'assets'),{recursive:true});
 const manifest = JSON.parse(readFileSync(path.join(project,'manifest.json')));
 manifest.host_permissions = ['http://127.0.0.1:' + backend.address().port + '/*'];
 writeFileSync(path.join(ext,'manifest.json'),JSON.stringify(manifest));
 if (comparisonQuality !== undefined) {
  const captureConfig = path.join(ext,'src/config/capture-config.js');
  const fixedQuality = readFileSync(captureConfig,'utf8').replace(/QUALITY: \d+/, 'QUALITY: ' + comparisonQuality);
  writeFileSync(captureConfig,fixedQuality);
 }
 const cfg = path.join(ext,'src/config/api-config.js');
 writeFileSync(cfg,readFileSync(cfg,'utf8').replace('127.0.0.1:3000','127.0.0.1:' + backend.address().port));

 step = 'launch isolated headless Chrome';
 child = spawn(chromePath, [
  '--headless','--remote-debugging-pipe','--enable-unsafe-extension-debugging',
  '--window-size=1600,1000','--force-device-scale-factor=1','--no-first-run','--no-default-browser-check','--disable-background-networking',
  '--disable-component-update','--disable-sync','--disable-gpu','--user-data-dir=' + path.join(scratch,'profile')
 ],{stdio:['ignore','ignore','ignore','pipe','pipe'],windowsHide:true});
 child.on('error',()=>{});
 child.stdio[3].on('error',()=>{});
 const send = client(child.stdio[4],child.stdio[3]);
 let version = await send('Browser.getVersion');
 console.log('Browser smoke test: ' + version.product);

 step = 'load unpacked extension';
 const { id } = await send('Extensions.loadUnpacked',{path:ext});
 const prefix = 'chrome-extension://' + id + '/';
 const getTargets = async () => (await send('Target.getTargets')).targetInfos;
 async function evaluate(targetId,expression) {
  const {sessionId} = await send('Target.attachToTarget',{targetId,flatten:true});
  try {
   const result = await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);
   if (result.exceptionDetails) throw new Error('Browser expression failed');
   return result.result.value;
  } finally {
   await send('Target.detachFromTarget',{sessionId}).catch(()=>{});
  }
 }
 async function create(url) {
  const {targetId} = await send('Target.createTarget',{url});
  await until(async () => (await getTargets()).some(t => t.targetId===targetId && t.url===url));
  return targetId;
 }

 step = 'grant versioned consent and authenticate through setup UI';
 const setup = await create(prefix + 'src/setup/setup.html');
 await until(() => evaluate(setup,'Boolean(document.querySelector("#connect-backend"))'));
 await evaluate(setup,'document.querySelector("#allow-button").click(); document.querySelector("#backend-token").value = ' + JSON.stringify(token) + '; document.querySelector("#connect-backend").click();');
 await until(() => evaluate(setup,'document.querySelector("#backend-status").textContent === "Connected successfully" && document.querySelector("#setup-status").textContent.includes("Permission saved")'));
 assert.equal(healthCount,1);
 assert.equal(analysisCount,0);

 const learningPage = await create('http://127.0.0.1:' + page.address().port + '/');
 await until(() => evaluate(learningPage, 'document.readyState === "complete" && document.querySelectorAll("article").length === 15'));
 async function capture() {
  await send('Target.activateTarget',{targetId:learningPage});
  await until(() => evaluate(learningPage, 'document.visibilityState === "visible"'));
  await evaluate(learningPage, 'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
  const {targetInfos} = await send('Target.getTargets',{filter:[{type:'tab'}]});
  const tabTarget = targetInfos.find(t=>t.url === 'http://127.0.0.1:' + page.address().port + '/');
  if (!tabTarget) throw new Error('Browser tab target unavailable');
  const start = performance.now();
  await send('Extensions.triggerAction',{id,targetId:tabTarget.targetId});
  const review = await until(async () => (await getTargets()).find(t=>t.url.startsWith(prefix + 'src/popup/popup.html?review='))).catch(async error=>{
   const targets=(await getTargets()).filter(t=>t.url.startsWith(prefix));
   for (const target of targets.filter(t=>t.type === 'page')) {
    const description = await evaluate(target.targetId,'document.querySelector("#analysis-status")?.textContent || "setup"').catch(()=> 'unavailable');
    console.log('Extension view ' + target.url.slice(prefix.length).split('?')[0] + ': ' + description);
   }
   const saved=await evaluate(setup,'chrome.storage.session.get(["pendingScreenshotReview","analysisResults"]).then(data=>({pending:Boolean(data.pendingScreenshotReview),results:data.analysisResults?.map(item=>item.state)}))');
   console.log('Extension session state ' + JSON.stringify(saved));
   throw new Error('Toolbar action did not open review');
  });
  await until(() => evaluate(review.targetId,'Boolean(document.querySelector(".screenshot-preview")?.naturalWidth)')).catch(async ()=>{const status=await evaluate(review.targetId,'document.querySelector("#analysis-status")?.textContent');throw new Error('Review preview unavailable ('+status+')');});
  return { targetId: review.targetId, milliseconds: performance.now()-start };
 }
 async function pendingCleared() {
  return evaluate(setup, 'chrome.storage.session.get(["pendingScreenshotReview","pendingScreenshotData"]).then(data => Object.keys(data).length === 0)');
 }


 step = 'select a repeatable results tab';
 const worker = await until(async () => (await getTargets()).find(t=>t.type==='service_worker'&&t.url.startsWith(prefix)));
 await evaluate(worker.targetId,'chrome.action.openPopup = async () => { throw new Error("Benchmark fallback"); }; true');
 step = 'measure screenshot review and analysis';
 const measurements = [];
 const referenceSession = await send('Target.attachToTarget',{targetId:learningPage,flatten:true});
 const reference = await send('Page.captureScreenshot', {
  format:'png', clip:{x:36,y:190,width:350,height:102,scale:1}
 },referenceSession.sessionId);
 await send('Target.detachFromTarget',{sessionId:referenceSession.sessionId});
 for (let index = 0; index < 5; index++) {
  step = 'measure screenshot review and analysis sample ' + (index + 1);
  const {targetId, milliseconds} = await capture();
  const metrics = await evaluate(targetId,`(async () => {
    const img = document.querySelector(".screenshot-preview");
    const canvas = new OffscreenCanvas(img.naturalWidth,img.naturalHeight);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img,0,0);
    const pixels = ctx.getImageData(36,190,350,102).data;
    const originalImage = new Image();
    originalImage.src = "data:image/png;base64," + ${JSON.stringify(reference.data)};
    await originalImage.decode();
    const referenceCanvas = new OffscreenCanvas(350,102);
    const referenceContext = referenceCanvas.getContext("2d");
    referenceContext.drawImage(originalImage,0,0);
    const original = referenceContext.getImageData(0,0,350,102).data;
    const luma = (data,j) => data[j]*0.2126+data[j+1]*0.7152+data[j+2]*0.0722;
    let textPixels = 0, retained = 0, lumaError = 0;
    for (let j=0;j<pixels.length;j+=4) {
      const referenceLuma = luma(original,j);
      if (referenceLuma < 90) {
        const actualLuma = luma(pixels,j);
        textPixels++;
        retained += Number(actualLuma < 120);
        lumaError += Math.abs(referenceLuma-actualLuma);
      }
    }
    return {width:img.naturalWidth,height:img.naturalHeight,encodedCharacters:img.src.length,
      textPixels, retainedTextPercent:100*retained/textPixels, meanTextLumaError:lumaError/textPixels,
      sessionBytes:await chrome.storage.session.getBytesInUse() };
  })()`);
  if (index === 0) {
    const previewThemes = await evaluate(targetId,`(() => {
      const toggle = document.querySelector(".theme-toggle");
      const current = () => document.documentElement.dataset.theme;
      const dark = current(); toggle.click(); const light = current(); toggle.click(); const system = current();
      return [dark,light,system === (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"),localStorage.getItem("snapzivex-theme")];
    })()`);
    assert.deepEqual(previewThemes,['dark','light',true,'system']);
  }
  const requestStart = performance.now();
  await evaluate(targetId,'document.querySelector(".review-confirm").click()');
  await until(async () => {
    const views = (await getTargets()).filter(t=>t.url.startsWith(prefix+'src/popup/popup.html?results=')||t.url===prefix+'src/popup/popup.html');
    for (const v of views) {
      const ready = await evaluate(v.targetId,'[...document.querySelectorAll(".ai-card")].filter(card=>card.dataset.state==="success" && card.innerText.includes("Mock mode is active")).length').catch(()=>0);
      if (ready===2) return v;
    }
    return false;
  });
  assert.equal(await pendingCleared(),true);
  measurements.push({...metrics, reviewMs:milliseconds, confirmMs:performance.now()-requestStart});
  for (const view of (await getTargets()).filter(t=>t.url.startsWith(prefix+'src/popup/popup.html'))) {
    await send('Target.closeTarget',{targetId:view.targetId}).catch(()=>{});
  }
 }
 assert.equal(analysisCount,5);
 console.log(JSON.stringify({qualityOverride:comparisonQuality,measurements,requestBytes,requestTimings}));
 step = 'measure card construction and motion';
 const cards = await create(prefix+'src/popup/popup.html?results=tab');
 await until(() => evaluate(cards, 'Boolean(document.querySelector(".theme-toggle"))'));
 const cardMetrics = await evaluate(cards,`(async () => {
   const { createAICard, updateAICard } = await import(chrome.runtime.getURL("src/components/ai-card/ai-card.js"));
   const model = { id:"sample", initials:"S", name:"Sample", color:"#456abc" };
   const result = {state:"success",message:"A const binding cannot be reassigned."};
   const samples=[];
   for(let run=0;run<7;run++){
     const start=performance.now();
     for(let i=0;i<2000;i++){
       const card=createAICard(model,result);
       if(card.dataset.state!==result.state) updateAICard(card,result.state,result.message);
     }
     samples.push(performance.now()-start);
   }
   return samples;
 })()`);
 const {sessionId}=await send('Target.attachToTarget',{targetId:cards,flatten:true});
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]},sessionId);
 const motion = await send('Runtime.evaluate',{expression:'getComputedStyle(document.querySelector(".theme-toggle")).transitionDuration',returnByValue:true},sessionId);
 await send('Target.detachFromTarget',{sessionId});
 console.log(JSON.stringify({cardMetrics,reducedMotionTransition:motion.result.value}));
 await send('Browser.close').catch(()=>{});
} catch (error) {
 console.error(step + ': ' + error.message);
 process.exitCode = 1;
} finally {
 if (child && child.exitCode === null) child.kill();
 await Promise.all([backend,page].map(srv=>new Promise(resolve=>srv.close(resolve))));
 if (path.dirname(scratch) === base && path.basename(scratch).startsWith('snapzivex-browser-test-')) {
  for (let i=0;i<10;i++) {
   try { rmSync(scratch,{recursive:true,force:true}); break; }
   catch { await delay(150); }
  }
 }
}
