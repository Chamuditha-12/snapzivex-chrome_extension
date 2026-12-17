
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createPracticeServer } from '../practice-server.mjs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

// Defaults to mocks. Set SNAPZIVEX_BENCH_LIVE=1 for one authorized synthetic screenshot request.
const project = fileURLToPath(new URL('../../', import.meta.url));
const chromePath = process.env.SNAPZIVEX_CHROME_BINARY || (process.platform === 'win32'
    ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome');
const comparisonQuality = process.env.SNAPZIVEX_BENCH_JPEG_QUALITY;
const live = process.env.SNAPZIVEX_BENCH_LIVE === '1';
if (comparisonQuality !== undefined && !/^(?:[1-9]?[0-9]|100)$/.test(comparisonQuality)) {
    throw new Error('SNAPZIVEX_BENCH_JPEG_QUALITY must be an integer from 0 to 100');
}

const token = 'd'.repeat(64);
const fixtureOrigin = 'https://practice.snapzivex.test';
Object.assign(process.env, {
 HOST:'127.0.0.1', PORT:'0', BACKEND_ACCESS_TOKEN:token,
 SNAPZIVEX_DEV_LOGS:'1',
 AI_MOCK_MODE:String(!live), CLAUDE_MOCK_MODE:String(!live), DEEPSEEK_MOCK_MODE:String(!live),
 ...(!live && { DEEPSEEK_MODEL:'deepseek-flash' })
});
const { server: backend } = await import('../../backend/src/server.js');
if (!backend.listening) await once(backend,'listening');
let healthCount = 0, analysisCount = 0;
const requestBytes = [];
const requestTimings = [];
const backendStages = [];
const originalDebug = console.debug;
const logPrefix = '[Snapzivex] ';
console.debug = entry => {
 if (typeof entry === 'string' && entry.startsWith(logPrefix + '{')) {
  backendStages.push(JSON.parse(entry.slice(logPrefix.length)));
 } else {
  originalDebug(entry);
 }
};
backend.prependListener("request", (req, res) => {
 if (req.url === "/health") healthCount++;
 if (req.url !== "/api/analyze") return;
 analysisCount++;
 requestBytes.push(Number(req.headers["content-length"]));
 const start = performance.now();
 res.once("finish", () => requestTimings.push(performance.now() - start));
});
const page = createPracticeServer().listen(0, '127.0.0.1');
await once(page,'listening');

const base = path.resolve(os.tmpdir());
const scratch = mkdtempSync(path.join(base,'snapzivex-browser-test-'));
const ext = path.join(scratch,'extension');
let child;
let step = 'stage local test copy';

function client(pipeRead,pipeWrite) {
 let buffer = Buffer.alloc(0), id = 0;
 const pending = new Map();
 const listeners = new Map();
 pipeRead.on('data', chunk => {
  buffer = Buffer.concat([buffer,chunk]);
  let end;
  while ((end = buffer.indexOf(0)) >= 0) {
   const response = JSON.parse(buffer.subarray(0,end).toString());
   buffer = buffer.subarray(end + 1);
   if (response.method) {
    listeners.get(response.sessionId)?.(response);
    continue;
   }
   const waiter = pending.get(response.id);
   if (!waiter) continue;
   pending.delete(response.id);
   clearTimeout(waiter.timer);
   if (response.error) waiter.reject(new Error(waiter.method + ' protocol error ' + (waiter.method === 'Extensions.triggerAction' ? response.error.message : response.error.code)));
   else waiter.resolve(response.result);
  }
 });
 const send = (method,params = {},sessionId) => new Promise((resolve,reject) => {
  const message = {id:++id,method,params};
  if (sessionId) message.sessionId = sessionId;
  const timer = setTimeout(()=>{ pending.delete(message.id); reject(new Error(method + ' timed out')); },5000);
  pending.set(message.id,{method,resolve,reject,timer});
  pipeWrite.write(JSON.stringify(message) + '\0');
 });
 send.listen = (sessionId, listener) => listeners.set(sessionId, listener);
 return send;
}

async function until(read, attempts = 70) {
 for (let i = 0; i < attempts; i++) {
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
  '--host-resolver-rules=MAP practice.snapzivex.test ~NOTFOUND',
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
 const getTargets = async () => (await send('Target.getTargets', { filter: [{}] })).targetInfos;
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

 async function readStageLogs(targetId) {
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const entries = [];
  send.listen(sessionId, ({ method, params }) => {
   if (method !== 'Runtime.consoleAPICalled' || params.type !== 'debug' || params.args.length !== 1) return;
   const value = params.args[0].value;
   if (typeof value === 'string' && value.startsWith(logPrefix + '{')) {
    entries.push(JSON.parse(value.slice(logPrefix.length)));
   }
  });
  try {
   await send('Runtime.enable', {}, sessionId);
   return entries;
  } finally {
   send.listen(sessionId, undefined);
   await send('Target.detachFromTarget', { sessionId });
  }
 }

 step = 'prepare isolated practice fixtures';
 const address = 'http://127.0.0.1:' + page.address().port;
 const lesson = fixtureOrigin + '/practice/lesson?topic=variables#introduction';
 const sensitive = fixtureOrigin + '/sensitive';
 const privateRoute = fixtureOrigin + '/grade/report/index.php?id=1';
 const setupUrl = prefix + 'src/setup/setup.html';

 // Fulfill every practice-origin request with synthetic content before it can reach the network.
 const learningPage = await create('about:blank');
 const { sessionId: lessonSession } = await send('Target.attachToTarget', { targetId: learningPage, flatten: true });
 const fixture = async route => Buffer.from(await (await fetch(address + route)).text()).toString('base64');
 const practiceBody = await fixture('/lesson');
 const sensitiveBody = await fixture('/sensitive');
 send.listen(lessonSession, ({ method, params }) => {
  if (method !== 'Fetch.requestPaused') return;
  const body = new URL(params.request.url).pathname === '/sensitive' ? sensitiveBody : practiceBody;
  send('Fetch.fulfillRequest', {
   requestId: params.requestId, responseCode: 200,
   responseHeaders: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }], body
  }, lessonSession).catch(() => {});
 });
 await send('Fetch.enable', { patterns: [{ urlPattern: fixtureOrigin + '/*' }] }, lessonSession);
 async function navigateLesson(url) {
  const response = await send('Page.navigate', { url }, lessonSession);
  assert.equal(response.errorText, undefined);
  await until(async () => (await getTargets()).some(target => target.targetId === learningPage && target.url === url));
 }
 await navigateLesson(lesson);
 await until(() => evaluate(learningPage, 'document.readyState === "complete" && document.querySelectorAll("article").length === 15'));
 const getWorker = async () => (await getTargets()).find(t => t.type === 'service_worker' && t.url.startsWith(prefix));
 let worker = await until(getWorker);
 await evaluate(worker.targetId, `(() => {
  const originalFetch = globalThis.fetch;
  const originalCapture = chrome.tabs.captureVisibleTab;
  chrome.tabs.captureVisibleTab = async (windowId, options) => {
   const [tab] = await chrome.tabs.query({ active: true, windowId });
   globalThis.benchmarkTarget = { tabId: tab.id, windowId: tab.windowId, captureWindowId: windowId, url: tab.url };
   return originalCapture(windowId, options);
  };
  globalThis.fetch = (url, options) => {
   if (url.endsWith("/api/analyze")) globalThis.benchmarkScreenshot = JSON.parse(options.body).screenshot;
   return originalFetch(url, options);
  };
 })()`);
 const getTabs = async () => (await send('Target.getTargets', { filter: [{ type: 'tab' }] })).targetInfos;

 async function clickToolbar(targetId, url) {
  await send('Target.activateTarget', { targetId });
  await until(() => evaluate(targetId, 'document.visibilityState === "visible" && document.readyState === "complete"'));
  await evaluate(targetId, 'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))');
  const tab = (await getTabs()).find(item => item.url === url);
  assert.ok(tab, 'Browser tab target unavailable');
  const start = performance.now();
  await send('Extensions.triggerAction', { id, targetId: tab.targetId });
  return start;
 }

 step = 'open setup from the toolbar and verify saved consent and authentication';
 await until(() => evaluate(worker.targetId, 'chrome.action.onClicked.hasListeners()'));
 await clickToolbar(learningPage, lesson);
 const setup = (await until(async () => (await getTargets()).find(target => target.url === setupUrl))
  .catch(async () => {
   const stages = await readStageLogs(worker.targetId)
    .then(entries => entries.map(({ stage, status, error }) => ({ stage, status, error })))
    .catch(() => []);
   throw new Error('Setup did not open. Worker stages ' + JSON.stringify(stages));
  })).targetId;
 step = 'approve the synthetic practice origin in the setup page';
 await until(() => evaluate(setup, 'document.querySelector("#allow-button") && !document.querySelector("#allow-button").disabled'));
 await evaluate(setup, `
   document.querySelector("#approved-test-origins").value = ${JSON.stringify(fixtureOrigin)};
   document.querySelector("#allow-button").click();
 `);
 await until(() => evaluate(setup, 'document.querySelector("#setup-status").textContent.includes("approvals saved")'));
 if (!live) {
  step = 'show a missing session token in the popup before capture';
  await expectNotice(learningPage, lesson, 'No backend token is saved', true);
  assert.equal(analysisCount, 0);
 }
 if (!live) {
  step = 'preview the approved screenshot without a backend token or request';
  await evaluate(setup, 'document.querySelector("#local-preview").click()');
  await until(() => evaluate(setup, 'document.querySelector("#preview-status").textContent.startsWith("Preview is on")'));
  await clickToolbar(learningPage, lesson);
  const preview = await waitForPopup('!document.querySelector("#capture-preview").hidden');
  assert.ok(await evaluate(preview.targetId, `(() => {
   const image = document.querySelector("#capture-preview");
   return image.naturalWidth > 0 && image.naturalHeight > 0 && image.src.startsWith("data:image/jpeg;base64,") &&
    document.querySelector("#analysis-status").textContent.startsWith("Local JPEG");
  })()`));
  assert.equal(analysisCount, 0);
  assert.deepEqual(await evaluate(worker.targetId, 'chrome.storage.session.get("pendingAnalysisResults")'), {});
  await evaluate(preview.targetId, 'window.close()').catch(() => {});
  await send('Target.closeTarget', { targetId: preview.targetId }).catch(() => {});
  await until(async () => !(await getTargets()).some(t => t.targetId === preview.targetId));
  await evaluate(setup, 'document.querySelector("#local-preview").click()');
  await until(() => evaluate(setup, 'document.querySelector("#preview-status").textContent.startsWith("Preview is off")'));
 }
 step = 'authenticate through setup';
 await evaluate(setup, `
   document.querySelector("#backend-token").value = ${JSON.stringify(token)};
   document.querySelector("#connect-backend").click();
 `);
 await until(() => evaluate(setup, 'document.querySelector("#backend-status").textContent === "Connected successfully" && document.querySelector("#setup-status").textContent.includes("approvals saved")'));
 assert.ok(await evaluate(setup, `(async () => {
  const { getSharingConsent, isApprovedPage } = await import(chrome.runtime.getURL("src/services/consent-service.js"));
  const consent = await getSharingConsent();
  return isApprovedPage(consent, ${JSON.stringify(lesson)}) && consent.origins.length === 1;
 })()`));
 if (!live) {
  await evaluate(setup, `
    document.querySelector("#backend-token").value = "e".repeat(64);
    document.querySelector("#connect-backend").click();
  `);
  await until(() => evaluate(setup, 'document.querySelector("#backend-status").textContent.includes("Connect the backend")'));
 }
 assert.equal(healthCount, live ? 1 : 2);
 assert.equal(analysisCount, 0);
 await send('Target.activateTarget', { targetId: learningPage });

 async function waitForPopup(ready = 'document.querySelectorAll(".ai-card[data-state]").length === 2') {
  return until(async () => {
   const views = (await getTargets()).filter(item => item.type === 'page' &&
    item.url.startsWith(prefix + 'src/popup/popup.html?results='));
   for (const view of views) {
    if (await evaluate(view.targetId, ready).catch(() => false)) {
     return view;
    }
   }
   return false;
  }, live ? 360 : 70).catch(async () => {
   const status = await evaluate(worker.targetId, `(async () => {
    const [tab] = await chrome.tabs.query({ active:true, currentWindow:true });
    return { title:await chrome.action.getTitle({tabId:tab.id}),
     badge:await chrome.action.getBadgeText({tabId:tab.id}),
     hasPopup:Boolean(await chrome.action.getPopup({tabId:tab.id})) };
   })()`);
   const extensionTargets = [];
   for (const item of (await getTargets()).filter(target => target.url.startsWith(prefix))) {
    const frame = { type: item.type, page: item.url.slice(prefix.length).split("?")[0] };
    if (item.type === "page" && frame.page === "src/popup/popup.html") {
     frame.status = await evaluate(item.targetId, 'document.querySelector("#analysis-status")?.textContent').catch(() => null);
    }
    extensionTargets.push(frame);
   }
   throw new Error("Results did not appear. Requests " + analysisCount + ", toolbar " +
    JSON.stringify(status) + ", targets " + JSON.stringify(extensionTargets));
  });
 }

 async function expectNotice(target, url, message, settings = false) {
  await clickToolbar(target, url);
  const popup = await waitForPopup(`document.querySelector("#analysis-status")?.textContent.includes(${JSON.stringify(message)})`);
  assert.deepEqual(await evaluate(popup.targetId, `[
   document.querySelectorAll(".ai-card").length,
   document.querySelector(".status-indicator").dataset.state,
   !document.querySelector("#open-settings").hidden
  ]`), [0, 'error', settings]);
  assert.ok(await evaluate(worker.targetId, `(async () => {
   const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
   return (await chrome.action.getBadgeText({ tabId: tab.id })) === "" &&
    (await chrome.action.getPopup({ tabId: tab.id })) === "";
  })()`));
  await evaluate(popup.targetId, 'window.close()').catch(() => {});
  await send('Target.closeTarget', { targetId: popup.targetId }).catch(() => {});
  await until(async () => !(await getTargets()).some(t => t.targetId === popup.targetId));
 }

 step = 'measure one-click analysis';
 const reference = await send('Page.captureScreenshot', {
  format: 'png', clip: { x: 36, y: 190, width: 350, height: 102, scale: 1 }
 }, lessonSession);
 const measurements = [];
 const countBrowserTabs = () => evaluate(worker.targetId, 'chrome.tabs.query({}).then(tabs => tabs.length)');
 const initialTabCount = await countBrowserTabs();
 const practicePages = live ? [lesson] : [
  lesson, fixtureOrigin + '/practice/arrays?topic=map', fixtureOrigin + '/mod/page/view.php?id=57',
  fixtureOrigin + '/mod/page/view.php?id=57', fixtureOrigin + '/practice/arrays?topic=reduce#example'
 ];
 for (const [index, url] of practicePages.entries()) {
  step = 'measure one-click analysis sample ' + (index + 1);
  if (index && url === practicePages[index - 1]) {
   const previous = await evaluate(learningPage, 'performance.timeOrigin');
   await send('Page.reload', {}, lessonSession);
   await until(() => evaluate(learningPage, `performance.timeOrigin !== ${previous}`).catch(() => false));
  } else if (index) {
   await navigateLesson(url);
  }
  const start = await clickToolbar(learningPage, url);
  if (!live && index === 0) {
   await until(() => analysisCount === 1);
   assert.equal((await getTargets()).some(t => t.url.startsWith(prefix + 'src/popup/popup.html?results=')), false);
   await clickToolbar(learningPage, url);
  }
  const popup = await waitForPopup();
  if (index === 0) {
   const requestId = new URL(popup.url).searchParams.get('results');
   const events = [
    ...(await readStageLogs(worker.targetId)), ...backendStages, ...(await readStageLogs(popup.targetId))
   ].filter(entry => entry.requestId === requestId);
   const stages = [
    'EXTENSION_CLICKED', 'SCREENSHOT_CAPTURED', 'BACKEND_REQUEST_SENT', 'BACKEND_REQUEST_RECEIVED',
    'CLAUDE_ANALYSIS_COMPLETED', 'DEEPSEEK_ANALYSIS_COMPLETED', 'AI_RESPONSES_RECEIVED',
    'RESULTS_SAVED', 'POPUP_OPENED'
   ];
   assert.deepEqual(events.map(entry => entry.stage).sort(), [...stages].sort());
   assert.ok(events.every(entry => entry.durationMs >= 0 && Number.isFinite(Date.parse(entry.timestamp))));
   if (!live) assert.ok(events.every(entry => entry.status === 'PASS'));
   console.log(JSON.stringify({ mode: live ? 'live' : 'mock', stageTimings: Object.fromEntries(stages.map(stage => {
    const { status, durationMs, httpStatus, error, source } = events.find(entry => entry.stage === stage);
    return [stage, { status, durationMs, httpStatus, error, source }];
   })) }));
  }
  const states = await evaluate(popup.targetId,
   'Array.from(document.querySelectorAll(".ai-card[data-state]"), card => card.dataset.state)');
  if (live) {
   const outcomes = await evaluate(popup.targetId, `Array.from(document.querySelectorAll(".ai-card[data-state]"), card => ({
    provider: card.dataset.modelId,
    state: card.dataset.state,
    requiresCredit: card.querySelector(".ai-model-response").textContent === "The provider requires available API credit."
   }))`);
   console.log(JSON.stringify({ liveOutcomes: outcomes }));
  }
  assert.deepEqual(states, ['success', 'success'], 'Provider result states');
  if (!live) assert.ok(await evaluate(popup.targetId,
   'Array.from(document.querySelectorAll(".ai-model-status")).every(status => status.textContent === "Mock result")'));
  if (!live && index === 0) {
   if (process.env.SNAPZIVEX_BENCH_SCREENSHOTS === '1') {
    const directory = path.join(project, 'screenshots');
    mkdirSync(directory, { recursive: true });
    writeFileSync(path.join(directory, 'synthetic-lesson.png'), Buffer.from(
     (await send('Page.captureScreenshot', { format: 'png' }, lessonSession)).data, 'base64'
    ));
    const { sessionId } = await send('Target.attachToTarget', { targetId: popup.targetId, flatten: true });
    writeFileSync(path.join(directory, 'mock-results.png'), Buffer.from(
     (await send('Page.captureScreenshot', { format: 'png' }, sessionId)).data, 'base64'
    ));
    await send('Target.detachFromTarget', { sessionId });
   }
   const { sessionId } = await send('Target.attachToTarget', { targetId: popup.targetId, flatten: true });
   const click = await send('Runtime.evaluate', {
    expression: 'document.querySelector(".ai-copy").click()', userGesture: true
   }, sessionId);
   assert.equal(click.exceptionDetails, undefined);
   await until(() => evaluate(popup.targetId, 'document.querySelector(".ai-copy-feedback").textContent === "Copied"'));
   await send('Target.detachFromTarget', { sessionId });
   assert.ok(await evaluate(popup.targetId, `(() => {
    const response = document.querySelector(".ai-model-response");
    response.textContent += "\\nReadable synthetic response.".repeat(100);
    const scroller = document.scrollingElement;
    scroller.scrollTop = 100;
    return scroller.scrollTop > 0;
   })()`));
  }
  const elapsed = performance.now() - start;
  assert.equal(await countBrowserTabs(), initialTabCount);
  assert.equal(analysisCount, index + 1);
  const captureTarget = await evaluate(worker.targetId, 'globalThis.benchmarkTarget');
  assert.equal(captureTarget.tabId, Number(new URL(popup.url).searchParams.get('tab')));
  assert.equal(captureTarget.captureWindowId, captureTarget.windowId);
  assert.equal(captureTarget.url, url);
  assert.ok(await evaluate(popup.targetId, `(() => {
   const cards = Array.from(document.querySelectorAll(".ai-card"));
   return document.querySelector(".popup-container").getBoundingClientRect().width === 300 &&
    cards.map(card => card.dataset.modelId).join(",") === "claude,deepseek" &&
    cards.every(card => card.classList.contains("glass-surface") && card.querySelector(".ai-model-response").textContent.trim());
  })()`));
  assert.deepEqual(await evaluate(worker.targetId,
   'Promise.all([chrome.storage.session.get("pendingAnalysisResults"), chrome.alarms.get("expireAnalysisResults")])'), [{}, null]);
  const encoded = await evaluate(worker.targetId, `(() => {
   const screenshot = globalThis.benchmarkScreenshot;
   delete globalThis.benchmarkScreenshot;
   return screenshot;
  })()`);
  const metrics = await evaluate(popup.targetId, `(async () => {
   async function imagePixels(src, width, height, x, y) {
    const image = new Image();
    image.src = src;
    await image.decode();
    const context = new OffscreenCanvas(image.naturalWidth, image.naturalHeight).getContext("2d");
    context.drawImage(image, 0, 0);
    return { width: image.naturalWidth, height: image.naturalHeight, pixels: context.getImageData(x,y,width,height).data };
   }
   const capture = await imagePixels(${JSON.stringify(encoded)},350,102,36,190);
   const original = await imagePixels("data:image/png;base64," + ${JSON.stringify(reference.data)},350,102,0,0);
   const luma = (data,j) => data[j]*0.2126+data[j+1]*0.7152+data[j+2]*0.0722;
   let textPixels = 0, retained = 0, lumaError = 0;
   for (let j = 0; j < capture.pixels.length; j += 4) {
    const expected = luma(original.pixels,j);
    if (expected < 90) {
     const actual = luma(capture.pixels,j);
     textPixels++;
     retained += Number(actual < 120);
     lumaError += Math.abs(expected - actual);
    }
   }
   return { width: capture.width, height: capture.height, textPixels,
    retainedTextPercent:100*retained/textPixels, meanTextLumaError:lumaError/textPixels };
  })()`);
  measurements.push({ ...metrics, clickToResultsMs: elapsed });
  assert.ok(metrics.textPixels > 0 && metrics.retainedTextPercent >= 95);
  await evaluate(popup.targetId, 'window.close()').catch(() => {});
  await send('Target.closeTarget', { targetId: popup.targetId }).catch(() => {});
  await until(async () => !(await getTargets()).some(t => t.targetId === popup.targetId))
   .catch(() => { throw new Error("Chrome did not close the result view after the benchmark sample"); });
  await until(() => evaluate(worker.targetId, `(async () => {
   const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
   return (await chrome.action.getPopup({tabId:tab.id})) === "";
  })()`)).catch(() => { throw new Error("Toolbar popup registration remained after the view closed"); });
 }

 if (!live) {
  step = 'recover manually after Chrome refuses automatic opening and stops the worker';
  await navigateLesson(lesson);
  await evaluate(worker.targetId, `(() => {
   chrome.action.openPopup = () => Promise.reject(new Error("Simulated popup refusal"));
  })()`);
  await clickToolbar(learningPage, lesson);
  await until(() => evaluate(worker.targetId, `(async () => {
   const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
   return (await chrome.action.getBadgeText({tabId:tab.id})) === "OK";
  })()`));
  assert.equal(analysisCount, practicePages.length + 1);
  assert.equal((await getTargets()).some(t => t.url.startsWith(prefix + 'src/popup/popup.html?results=')), false);
  const { sessionId: extensionSession } = await send('Target.attachToTarget', { targetId: setup, flatten: true });
  await send('ServiceWorker.enable', {}, extensionSession);
  await send('ServiceWorker.stopAllWorkers', {}, extensionSession);
  await until(async () => !(await getWorker()));
  await clickToolbar(learningPage, lesson);
  const popup = await waitForPopup();
  assert.equal(await evaluate(popup.targetId, 'document.querySelector("#analysis-status").textContent'), 'Analysis complete');
  worker = await until(getWorker);
  assert.equal(await countBrowserTabs(), initialTabCount);
  await evaluate(popup.targetId, 'window.close()').catch(() => {});
  await send('Target.closeTarget', { targetId: popup.targetId }).catch(() => {});
  await until(async () => !(await getTargets()).some(t => t.targetId === popup.targetId));
  await send('Target.detachFromTarget', { sessionId: extensionSession });

  step = 'expire an unopened result through the Chrome alarm';
  await evaluate(worker.targetId, `
   globalThis.originalOpenPopup = chrome.action.openPopup;
   chrome.action.openPopup = () => Promise.reject(new Error("Simulated popup refusal"));
  `);
  await clickToolbar(learningPage, lesson);
  await until(() => evaluate(worker.targetId, `(async () => {
   const { pendingAnalysisResults: pending } = await chrome.storage.session.get("pendingAnalysisResults");
   return pending && (await chrome.action.getBadgeText({ tabId: pending.tabId })) === "OK";
  })()`));
  const expiredTab = await evaluate(worker.targetId, `(async () => {
   const { pendingAnalysisResults: pending } = await chrome.storage.session.get("pendingAnalysisResults");
   pending.expiresAt = Date.now() + 250;
   await chrome.storage.session.set({ pendingAnalysisResults: pending });
   await chrome.alarms.create("expireAnalysisResults", { when: pending.expiresAt });
   return pending.tabId;
  })()`);
  await until(() => evaluate(worker.targetId, `(async () => {
   const { pendingAnalysisResults: pending } = await chrome.storage.session.get("pendingAnalysisResults");
   return !pending && !(await chrome.action.getPopup({ tabId: ${expiredTab} })) &&
    !(await chrome.action.getBadgeText({ tabId: ${expiredTab} }));
  })()`));
  await evaluate(worker.targetId, 'chrome.action.openPopup = globalThis.originalOpenPopup; delete globalThis.originalOpenPopup');

  step = 'recover a stale warning popup with no saved result';
  await evaluate(worker.targetId, `(async () => {
   const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
   const popup = "src/popup/popup.html?" + new URLSearchParams({ results: crypto.randomUUID(), tab: tab.id });
   await chrome.action.setPopup({ tabId: tab.id, popup });
   await chrome.action.setBadgeText({ tabId: tab.id, text: "!" });
  })()`);
  await clickToolbar(learningPage, lesson);
  const stalePopup = await waitForPopup('document.querySelector("#analysis-status")?.textContent.includes("Results expired")');
  assert.ok(await evaluate(worker.targetId, `(async () => {
   const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
   return !(await chrome.action.getPopup({ tabId: tab.id })) && !(await chrome.action.getBadgeText({ tabId: tab.id }));
  })()`));
  await evaluate(stalePopup.targetId, 'window.close()').catch(() => {});
  await send('Target.closeTarget', { targetId: stalePopup.targetId }).catch(() => {});
  await until(async () => !(await getTargets()).some(t => t.targetId === stalePopup.targetId));
  await clickToolbar(learningPage, lesson);
  const freshPopup = await waitForPopup();
  await evaluate(freshPopup.targetId, 'window.close()').catch(() => {});
  await send('Target.closeTarget', { targetId: freshPopup.targetId }).catch(() => {});
  await until(async () => !(await getTargets()).some(t => t.targetId === freshPopup.targetId));
 }

 for (const [blocked, message, settings] of [
  [sensitive, 'editable fields or embedded content'],
  [privateRoute, 'section may contain private information'],
  [address + '/unapproved', 'origin is unapproved', true]
 ]) {
  step = 'check blocking for ' + new URL(blocked).pathname;
  const sameOrigin = blocked.startsWith(fixtureOrigin);
  if (sameOrigin) await navigateLesson(blocked);
  const target = sameOrigin ? learningPage : await create(blocked);
  await expectNotice(target, blocked, message, settings);
  assert.equal(analysisCount, practicePages.length + (live ? 0 : 3));
  assert.ok(!(await getTargets()).some(t => t.url.startsWith(prefix + 'src/popup/popup.html?results=')));
  if (!sameOrigin) await send('Target.closeTarget', { targetId: target });
 }
 console.log(JSON.stringify({ qualityOverride: comparisonQuality, measurements, requestBytes, requestTimings,
  approvedCaptures: analysisCount, automaticPopups: practicePages.length, manualPopupsAfterWorkerStop: Number(!live),
  unopenedResultsExpired: Number(!live), blockedPageNotices: 3, missingSessionTokenNotices: Number(!live),
  orphanedPopupsRecovered: Number(!live), localPreviewsWithoutBackend: Number(!live),
  popupCopyAndScrollingVerified: !live, normalAnalysisOpenedTabs: 0 }));
 step = 'measure card construction and motion';
 const cards = await create(prefix+'src/popup/popup.html?results=tab');
 await until(() => evaluate(cards, 'Boolean(document.querySelector(".theme-toggle"))'));
 const cardMetrics = await evaluate(cards,`(async () => {
   const { createAICard } = await import(chrome.runtime.getURL("src/components/ai-card/ai-card.js"));
   const model = { id:"sample", initials:"S", name:"Sample", color:"#456abc" };
   const result = {state:"success",message:"A const binding cannot be reassigned."};
   const samples=[];
   for(let run=0;run<7;run++){
     const start=performance.now();
     for(let i=0;i<2000;i++){
       const card=createAICard(model,result);
       if (card.dataset.state !== result.state) throw new Error("Unexpected card state");
     }
     samples.push(performance.now()-start);
   }
   return samples;
 })()`);
 const {sessionId}=await send('Target.attachToTarget',{targetId:cards,flatten:true});
 await send('Emulation.setEmulatedMedia',{features:[
  {name:'prefers-reduced-motion',value:'reduce'},
  {name:'prefers-color-scheme',value:'light'}
 ]},sessionId);
 const themeStates = await evaluate(cards, `(() => {
  const toggle = document.querySelector(".theme-toggle");
  return Array.from({ length: 3 }, (_, index) => {
   const state = [toggle.title, document.documentElement.dataset.theme];
   if (index < 2) toggle.click();
   return state;
  });
 })()`);
 assert.deepEqual(themeStates, [
  ['Current theme: dark', 'dark'], ['Current theme: light', 'light'], ['Current theme: system', 'light']
 ]);
 await send('Emulation.setEmulatedMedia',{features:[
  {name:'prefers-reduced-motion',value:'reduce'},
  {name:'prefers-color-scheme',value:'dark'}
 ]},sessionId);
 await until(() => evaluate(cards, 'document.documentElement.dataset.theme === "dark"'));
 const motion = await send('Runtime.evaluate',{expression:'getComputedStyle(document.querySelector(".theme-toggle")).transitionDuration',returnByValue:true},sessionId);
 await send('Target.detachFromTarget',{sessionId});
 console.log(JSON.stringify({cardMetrics, verifiedThemes: ['dark', 'light', 'system'], reducedMotionTransition:motion.result.value}));
 await send('Browser.close').catch(()=>{});
} catch (error) {
 console.error(step + ': ' + error.message);
 process.exitCode = 1;
} finally {
 console.debug = originalDebug;
 if (child && child.exitCode === null) child.kill();
 await Promise.all([backend,page].map(srv=>new Promise(resolve=>srv.close(resolve))));
 if (path.dirname(scratch) === base && path.basename(scratch).startsWith('snapzivex-browser-test-')) {
  for (let i=0;i<10;i++) {
   try { rmSync(scratch,{recursive:true,force:true}); break; }
   catch { await delay(150); }
  }
 }
}
