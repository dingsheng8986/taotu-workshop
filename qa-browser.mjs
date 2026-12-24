// Real-browser QA via Chrome DevTools Protocol. Usage: node qa-browser.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const candidates = [
  process.env.CHROME,
  join(process.env.HOME, '.cache/ms-playwright/chromium-1255/chrome-linux64/chrome'),
  '/opt/meta-chromium/chrome',
].filter(Boolean);
const chrome = candidates.find(p => existsSync(p));
if (!chrome) { console.error('No Chrome binary found'); process.exit(2); }
const profile = mkdtempSync(join(tmpdir(), 'taotu-qa-'));
const proc = spawn(chrome, ['--headless=new','--disable-gpu','--no-sandbox',
  '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1600,1200', 'about:blank'],
  { stdio: ['ignore','pipe','pipe'] });
let wsUrl = '';
proc.stderr.on('data', d => { const m = String(d).match(/DevTools listening on (ws:\/\/\S+)/); if (m) wsUrl = m[1]; });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 100 && !wsUrl; i++) await sleep(100);
if (!wsUrl) { console.error('Chrome DevTools did not start'); proc.kill(); process.exit(2); }

// Browser-level WS -> create target
function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url); let id = 0; const pending = new Map(); const events = [];
    ws.onopen = () => resolve({ ws, events,
      send(method, params = {}, sessionId) { return new Promise((res, rej) => {
        const mid = ++id; pending.set(mid, { res, rej });
        ws.send(JSON.stringify({ id: mid, method, params, ...(sessionId ? { sessionId } : {}) }));
      }); } });
    ws.onerror = reject;
    ws.onmessage = ev => { const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id);
        msg.error ? p.rej(new Error(JSON.stringify(msg.error))) : p.res(msg.result); }
      else events.push(msg); };
  });
}
const browser = await connect(wsUrl);
const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
const S = (m, p) => browser.send(m, p, sessionId);
await S('Page.enable'); await S('Runtime.enable');
const errors = [];
const origEvents = browser.events;
async function evaluate(expr) {
  const r = await S('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || ''));
  return r.result.value;
}
let pass = 0, fail = 0;
function check(name, ok, extra = '') { console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' ' + extra : '')); ok ? pass++ : fail++; }

await S('Page.navigate', { url: 'file://' + join(here, 'index.html') + '?demo=1' });
for (let i = 0; i < 60; i++) { await sleep(500);
  const n = await evaluate('document.querySelectorAll(".result-card").length').catch(() => 0);
  if (n >= 7) break; }
check('demo generates 7 result cards', await evaluate('document.querySelectorAll(".result-card").length') === 7);
check('defaults taobao/China/zh/1:1', await evaluate('[$("platform").value,$("country").value,$("language").value,$("ratio").value].join("/")') === 'taobao/中国/zh/1:1',
  await evaluate('[$("platform").value,$("country").value,$("language").value,$("ratio").value].join("/")'));
check('result images are real data URLs', await evaluate('[...document.querySelectorAll(".result-card img")].every(i=>i.src.startsWith("data:image")&&i.naturalWidth>0)'));
check('selling layouts differ', await evaluate('new Set(state.plan.filter(p=>p.type==="selling").map(p=>p.layoutId)).size') >= 3,
  await evaluate('state.plan.filter(p=>p.type==="selling").map(p=>p.layoutId).join(",")'));
const shotDemo = await S('Page.captureScreenshot', { format: 'png' });
writeFileSync(join(here, 'qa-demo2.png'), Buffer.from(shotDemo.data, 'base64'));
check('layout skeleton widths 80/380', await evaluate('Math.round(document.querySelector(".side-nav").getBoundingClientRect().width)+"/"+Math.round(document.querySelector(".controls").getBoundingClientRect().width)') === '80/380',
  await evaluate('Math.round(document.querySelector(".side-nav").getBoundingClientRect().width)+"/"+Math.round(document.querySelector(".controls").getBoundingClientRect().width)'));
check('generate button original label', await evaluate('$("btnGenerate").textContent.includes("一键生成套图与商品上架文案（7张）")'),
  await evaluate('$("btnGenerate").textContent'));
check('listing copy generated', await evaluate('($("copyOutput").value||$("copyOutput").textContent||"").length') > 100);
await evaluate('$("btnLayoutPicker").click()'); await sleep(600);
check('layout picker shows 70 layouts', await evaluate('document.querySelectorAll("#layoutGrid > *").length') >= 70,
  String(await evaluate('document.querySelectorAll("#layoutGrid > *").length')));
check('layout modal 4 category cards', await evaluate('document.querySelectorAll("[data-layoutcat]").length') === 4);
await evaluate('document.querySelector("[data-layoutcat=leftright]").click()'); await sleep(400);
check('leftright filter narrows layouts', await evaluate('document.querySelectorAll("#layoutGrid > *").length') < 70 && await evaluate('document.querySelectorAll("#layoutGrid > *").length') > 0,
  String(await evaluate('document.querySelectorAll("#layoutGrid > *").length')));
await evaluate('$("btnLayoutConfirm").click()'); await sleep(300);
await evaluate('$("btnAiWrite").click()'); await sleep(800);
check('AI write fills brief (local rules)', await evaluate('$("pBrief").value.length') > 50);
await evaluate('(()=>{const t=$("styleToggle"); if(t&&!t.checked){t.checked=true;t.dispatchEvent(new Event("change"))}})()');
await sleep(300);
const styleBtn = await evaluate('!$("analyzeRow").hidden && !!$("btnAnalyze")');
check('style analysis entry appears', !!styleBtn);
await evaluate('document.querySelector("[data-act=edit]")?.click()'); await sleep(500);
check('edit modal opens', await evaluate('!!document.querySelector("#editModal.open,#editModal:not([hidden])") && $("editModal").offsetParent!==null || getComputedStyle($("editModal")).display!=="none"'));
await evaluate('(()=>{const t=$("editHeadline"); if(t){t.value="QA改过的标题"} $("btnEditApply").click()})()'); await sleep(800);
check('edit re-renders with new title', await evaluate('state.results[0].title') === 'QA改过的标题');
const zipInfo = await evaluate(`(async()=>{ const files=state.results.map((r,i)=>({name:"img"+i+".png",data:dataUrlToBytes(r.dataUrl)}));
  const z=zipStore(files); return {head:String.fromCharCode(z[0],z[1]),size:z.length}; })()`);
check('ZIP store builds from real results', zipInfo.head === 'PK' && zipInfo.size > 100000, JSON.stringify(zipInfo));
await evaluate('$("btnAddBatch").click()'); await sleep(400);
check('batch queue accepts current product', await evaluate('state.batch.length') >= 1);
await evaluate('$("btnHistory").click()'); await sleep(500);
check('history modal has records', await evaluate('document.querySelectorAll("#historyList > *").length') >= 1,
  String(await evaluate('document.querySelectorAll("#historyList > *").length')));

// Mode switching aligns with original defaults/labels
await evaluate('document.querySelector("[data-close=editModal]")?.click()'); await sleep(300);
await evaluate('document.querySelector("[data-mode=aplus]").click()'); await sleep(400);
check('aplus defaults amazon/US/en + label', await evaluate('[$("platform").value,$("country").value,$("language").value].join("/")') === 'amazon/美国/en'
  && await evaluate('$("btnGenerate").textContent.includes("一键生成A+详情与商品上架文案（7张）")')
  && await evaluate('$("heroTitle").textContent') === 'AI A+详情图',
  await evaluate('$("btnGenerate").textContent'));
await evaluate('document.querySelector("[data-mode=fashion]").click()'); await sleep(400);
check('fashion 3:4 + 6张 + upload title', await evaluate('$("ratio").value') === '3:4'
  && await evaluate('$("btnGenerate").textContent.includes("一键生成服饰穿戴图（6张）")')
  && await evaluate('$("uploadTitle").textContent') === '上传服装图',
  await evaluate('$("btnGenerate").textContent'));
await evaluate('document.querySelector("[data-mode=social]").click()'); await sleep(400);
check('social tiktok/US/en/3:4 + label', await evaluate('[$("platform").value,$("country").value,$("language").value,$("ratio").value].join("/")') === 'tiktok/美国/en/3:4'
  && await evaluate('$("btnGenerate").textContent') === '生成带货图文'
  && await evaluate('!$("socialBlock").hidden && !$("socialCopyCard").hidden'));
// 带货图文模板库卡片墙
await sleep(900);
check('template wall cards >= 44', await evaluate('document.querySelectorAll("#tplGrid .tpl-card").length') >= 44,
  String(await evaluate('document.querySelectorAll("#tplGrid .tpl-card").length')));
check('template category tabs = 12', await evaluate('document.querySelectorAll("[data-tplcat]").length') === 12,
  await evaluate('[...document.querySelectorAll("[data-tplcat]")].map(b=>b.textContent).join("/")'));
check('template wall visible, hero card hidden', await evaluate('!$("socialLib").hidden && $("heroCard").hidden && !$("resultsEmpty").hidden'));
check('template previews rendered (canvas painted)', await evaluate('(()=>{const c=document.querySelector("[data-tplthumb]");if(!c)return false;const d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;let nz=0;for(let i=0;i<d.length;i+=401)if(d[i]||d[i+1]||d[i+2])nz++;return nz>20})()'));
await evaluate('document.querySelectorAll(".modal-back.open").forEach(m=>m.classList.remove("open"));document.querySelector(".results-wrap").scrollTop=0'); await sleep(700);
const shotTpl = await S('Page.captureScreenshot', { format: 'png' });
writeFileSync(join(here, 'qa-templates.png'), Buffer.from(shotTpl.data, 'base64'));
await evaluate("document.querySelector('[data-tplcat=\"女装\"]').click()"); await sleep(500);
check('category filter narrows to 4 女装 cards', await evaluate('document.querySelectorAll("#tplGrid .tpl-card").length') === 4
  && await evaluate('document.querySelector("#tplGrid .tpl-card .tpl-name").textContent') === '显瘦通勤穿搭',
  await evaluate('document.querySelectorAll("#tplGrid .tpl-card").length + " " + document.querySelector("#tplGrid .tpl-card .tpl-name").textContent'));
await evaluate('document.querySelector("#tplGrid .tpl-card").click()'); await sleep(600);
check('click template selects + switches to template genmode', await evaluate('document.querySelector("#tplGrid .tpl-card").classList.contains("on")')
  && await evaluate('document.querySelector("[data-genmode=template]").classList.contains("on")')
  && await evaluate('!!state.socialTplId'));
check('template frame filled into brief box', await evaluate('$("pMain").value.includes("带货图文模板：显瘦通勤穿搭")'));
check('template style/layout applied + plan titles follow flow', await evaluate('state.styleId') === 'cream'
  && await evaluate('state.selectedLayouts[0]') === 'layout-2'
  && await evaluate('state.plan[0].title') === '久坐显胯宽',
  await evaluate('state.styleId + "/" + state.selectedLayouts[0] + "/" + state.plan.map(p=>p.title).join(",")'));
await evaluate('document.querySelector("[data-genmode=ai]").click()'); await sleep(400);
check('AI genmode clears template binding', await evaluate('state.socialTplId === null && !document.querySelector("#tplGrid .tpl-card.on")'));
await evaluate("document.querySelector('[data-tplcat=\"全部模板\"]').click()"); await sleep(400);
check('back to all templates >= 44', await evaluate('document.querySelectorAll("#tplGrid .tpl-card").length') >= 44);
await evaluate('document.querySelector("#tplGrid .tpl-card").click()'); await sleep(400);
await evaluate('$("btnGenerate").click()');
for (let i = 0; i < 60; i++) { await sleep(500);
  if (await evaluate('state.socialView') === 'results' && await evaluate('document.querySelectorAll(".result-card").length') >= 6) break; }
check('social generate shows results + back-to-templates entry', await evaluate('state.socialView') === 'results'
  && await evaluate('!$("btnBackTpl").hidden && $("socialLib").offsetParent === null || $("resultsEmpty").hidden')
  && await evaluate('state.results[0].title') === '不会搭显邋遢',
  await evaluate('state.results.map(r=>r.title).join(",")'));
await evaluate('$("btnBackTpl").click()'); await sleep(500);
check('back to template library wall', await evaluate('state.socialView') === 'templates' && !await evaluate('$("resultsEmpty").hidden')
  && await evaluate('document.querySelectorAll("#tplGrid .tpl-card").length') >= 44);
await evaluate('document.querySelector("[data-mode=restore]").click()'); await sleep(400);
check('restore scenes visible', await evaluate('!$("restoreScenes").hidden && document.querySelectorAll("[data-scene]").length') === 5);
await evaluate('document.querySelector("[data-mode=replica]").click()'); await sleep(400);
check('replica ref block visible', await evaluate('!$("replicaRef").hidden'));
await evaluate('document.querySelector("[data-mode=product]").click()'); await sleep(400);
check('back to product defaults', await evaluate('[$("platform").value,$("country").value,$("language").value,$("ratio").value].join("/")') === 'taobao/中国/zh/1:1');

// Real upload path: fresh page, upload a product PNG through the file input
await evaluate('localStorage.clear()');
await S('Page.navigate', { url: 'file://' + join(here, 'index.html') });
await sleep(1500);
check('empty state hero visible', await evaluate('!$("resultsEmpty").hidden && $("heroTitle").textContent') === 'AI商品套图');
check('generate disabled before upload', await evaluate('$("btnGenerate").disabled') === true);
const shotHome = await S('Page.captureScreenshot', { format: 'png' });
writeFileSync(join(here, 'qa-home2.png'), Buffer.from(shotHome.data, 'base64'));
await evaluate('$("btnApi").click()'); await sleep(500);
check('api modal opens with mengma preset', await evaluate('$("apiModal").classList.contains("open") && !!document.querySelector("[data-preset=mengma]")'));
const shotApi = await S('Page.captureScreenshot', { format: 'png' });
writeFileSync(join(here, 'qa-api2.png'), Buffer.from(shotApi.data, 'base64'));
await evaluate('document.querySelector("[data-close=apiModal]").click()'); await sleep(300);
await evaluate('(()=>{$("pName").value="陶瓷马克杯450ml";$("pSelling").value="大容量、握感舒适、易清洗";$("pAudience").value="上班族";$("pScene").value="办公桌、早餐桌";$("pParams").value="容量：450ml\\n材质：陶瓷";buildPlan()})()');
const doc = await S('DOM.getDocument', {});
const node = await S('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#fileInput' });
await S('DOM.setFileInputFiles', { nodeId: node.nodeId, files: [join(here, 'qa-product.png')] });
for (let i = 0; i < 30; i++) { await sleep(400);
  if (await evaluate('state.images.length') >= 1) break; }
check('real product image uploads and cutouts', await evaluate('state.images.length===1 && !!state.images[0].cutOk'));
await evaluate('$("btnGenerate").click()');
for (let i = 0; i < 60; i++) { await sleep(500);
  if (await evaluate('document.querySelectorAll(".result-card").length') >= 7) break; }
check('uploaded product generates full set', await evaluate('document.querySelectorAll(".result-card").length') === 7);
const shot = await S('Page.captureScreenshot', { format: 'png' });
writeFileSync(join(here, 'qa-real.png'), Buffer.from(shot.data, 'base64'));

const consoleErrors = origEvents.filter(e => e.method === 'Runtime.exceptionThrown').length;
check('no uncaught page exceptions', consoleErrors === 0, String(consoleErrors));
origEvents.filter(e=>e.method==='Runtime.exceptionThrown').forEach(e=>console.log('EXC', JSON.stringify(e.params?.exceptionDetails?.exception?.description||e.params).slice(0,600)));
console.log(`\nBrowser QA: ${pass} passed, ${fail} failed`);
proc.kill();
process.exit(fail ? 1 : 0);
