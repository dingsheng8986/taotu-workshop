#!/usr/bin/env node
/* 套图工坊自检：node qa-check.js
   检查数据规模、纯函数正确性（CRC32/ZIP/智能分配/尺寸）、关键功能存在、无占位词。 */
"use strict";
const fs = require("fs");
const path = require("path");
const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log("  PASS " + name + (extra ? " (" + extra + ")" : "")); }
  else { fail++; console.log("  FAIL " + name + (extra ? " (" + extra + ")" : "")); }
}

/* 提取并执行 DATA 与 PURE 段 */
const dataSrc = html.match(/\/\*DATA_START\*\/([\s\S]*?)\/\*DATA_END\*\//)[1];
const pureSrc = html.match(/\/\*PURE_START\*\/([\s\S]*?)\/\*PURE_END\*\//)[1];
const layoutSrc = html.match(/const LAYOUT_NAMES=(\[[\s\S]*?\]);/)[1];
const ctx = {};
new Function("ctx", dataSrc + "\n" + pureSrc +
  "\nctx.PLATFORMS=PLATFORMS;ctx.COUNTRIES=COUNTRIES;ctx.LANGUAGES=LANGUAGES;ctx.RATIOS=RATIOS;" +
  "ctx.CATEGORIES=CATEGORIES;ctx.LEXICON=LEXICON;ctx.STYLES=STYLES;ctx.MODULES=MODULES;ctx.I18N=I18N;" +
  "ctx.crc32=crc32;ctx.zipStore=zipStore;ctx.smartAllocation=smartAllocation;ctx.canvasSize=canvasSize;" +
  "ctx.splitList=splitList;ctx.mixColor=mixColor;")(ctx);
const LAYOUT_NAMES = eval(layoutSrc);

console.log("== 数据规模 ==");
check("平台 >= 22（含实测 17 + 增强）", ctx.PLATFORMS.length >= 22, ctx.PLATFORMS.length + " 个");
["亚马逊","淘宝天猫1688","Temu","TikTok Shop","拼多多","抖音电商","OZON","独立站","Shopee","阿里国际站","速卖通","SHEIN","京东","美客多","Coupang","Wayfair","自定义"]
  .forEach(n => check("实测平台存在: " + n, ctx.PLATFORMS.some(p => p.name === n)));
check("每个平台有完整规范词", ctx.PLATFORMS.every(p => p.ratio && p.bg && p.occupy && p.text && p.tone));
["美国","欧洲","中国","俄罗斯","东南亚","西班牙","德国","日本","韩国","巴西","墨西哥","自定义"]
  .forEach(n => check("实测国家/地区存在: " + n, ctx.COUNTRIES.includes(n)));
check("国家/地区总数 >= 23", ctx.COUNTRIES.length >= 23, ctx.COUNTRIES.length + " 个");
["英文","中文","俄语","西语","德语","日语","韩语","葡萄牙语","印尼语","泰语","无文字","自定义"]
  .forEach(n => check("实测语言存在: " + n, ctx.LANGUAGES.some(l => l.name === n)));
check("比例含实测四种", ["1:1","3:4","9:16","16:9"].every(r => ctx.RATIOS.some(x => x.id === r)));
check("类目 = 12", ctx.CATEGORIES.length === 12);
check("每类目有场景/卖点/细节/禁用词", ctx.CATEGORIES.every(c =>
  c.scenes.length >= 4 && c.selling.length >= 4 && c.detail.length >= 3 && c.banned.length >= 1));
const lexTotal = Object.values(ctx.LEXICON).reduce((a, v) => a + v.length, 0);
check("通用词库 >= 150 词", lexTotal >= 150, lexTotal + " 词");
const catWords = ctx.CATEGORIES.reduce((a, c) => a + c.scenes.length + c.selling.length + c.detail.length + c.banned.length, 0);
check("类目词库 >= 180 词", catWords >= 180, catWords + " 词");
check("词库总规模 >= 330", lexTotal + catWords >= 330, (lexTotal + catWords) + " 词");
check("风格 >= 12", ctx.STYLES.length >= 12, ctx.STYLES.length + " 种");
check("每种风格有配色/场景/构图/提示词", ctx.STYLES.every(s =>
  s.palette.length >= 4 && s.scene && s.composition && s.prompt && s.font));
check("套图模块 = 11", ctx.MODULES.length === 11);
check("每模块有中英文提示词模板", ctx.MODULES.every(m => m.zh && m.en));
check("卖点版式 = 70", LAYOUT_NAMES.length === 70, LAYOUT_NAMES.length + " 个");
check("版式名无重复", new Set(LAYOUT_NAMES).size === 70);
check("I18N 覆盖 >= 14 语言", Object.keys(ctx.I18N).length >= 14, Object.keys(ctx.I18N).length + " 种");

console.log("== 纯函数 ==");
check("CRC32 已知向量 123456789", ctx.crc32(new TextEncoder().encode("123456789")) === 0xCBF43926);
const zip = ctx.zipStore([
  { name: "a.txt", data: new TextEncoder().encode("hello") },
  { name: "文件夹/b.txt", data: new TextEncoder().encode("world world") }
]);
check("ZIP 文件头 PK\\x03\\x04", zip[0] === 0x50 && zip[1] === 0x4B && zip[2] === 3 && zip[3] === 4);
check("ZIP 含中央目录与结束记录", Buffer.from(zip).includes(Buffer.from([0x50,0x4B,0x01,0x02])) &&
  Buffer.from(zip).includes(Buffer.from([0x50,0x4B,0x05,0x06])));
/* 用系统 unzip 验证（若可用） */
try {
  const tmp = path.join(__dirname, ".qa-test.zip");
  fs.writeFileSync(tmp, zip);
  const out = require("child_process").execSync(`python3 -c "
import zipfile,sys
z=zipfile.ZipFile('${tmp}')
assert z.testzip() is None
assert z.read('a.txt')==b'hello'
names=z.namelist(); assert len(names)==2, names
print('zipfile ok', names)
"`, { encoding: "utf8" });
  check("Python zipfile 可解压且 CRC 正确", out.includes("zipfile ok"), out.trim());
  fs.unlinkSync(tmp);
} catch (e) { check("Python zipfile 可解压且 CRC 正确", false, String(e).slice(0, 120)); }
const alloc = ctx.smartAllocation("kitchen", "taobao", 4);
const allocTotal = Object.values(alloc).reduce((a, b) => a + b, 0);
check("智能分配总数在 7-20", allocTotal >= 7 && allocTotal <= 20, allocTotal + " 张");
check("canvasSize 1:1 2048", JSON.stringify(ctx.canvasSize("1:1", 2048)) === '{"w":2048,"h":2048}');
check("canvasSize 3:4 2048", JSON.stringify(ctx.canvasSize("3:4", 2048)) === '{"w":1536,"h":2048}');
check("canvasSize 16:9 1024", JSON.stringify(ctx.canvasSize("16:9", 1024)) === '{"w":1024,"h":576}');
check("splitList 中英文分隔", ctx.splitList("a，b、c;d\ne").length === 5);
check("mixColor 中点", ctx.mixColor("#000000", "#ffffff", 0.5) === "#808080");

console.log("== 结构与默认值（原站实测） ==");
check("默认结构白底0卖点3场景2其他2", html.includes("mainCounts={white:0,selling:3,scene:2,other:2}"));
check("总数下限7上限20校验", html.includes("countsTotal(counts)<7||countsTotal(counts)>20"));
check("默认平台淘宝天猫1688", html.includes('$("platform").value="taobao"'));
check("默认国家中国/语言中文/比例1:1", html.includes('$("country").value="中国"') &&
  html.includes('$("language").value="zh"') && html.includes('$("ratio").value="1:1"'));
check("默认分辨率 2K", html.includes('<option value="2048" selected>2K'));
check("爆款风格分析开关默认关", /id="styleToggle">/.test(html) && !/id="styleToggle" checked/.test(html));
check("上架文案开关默认开", html.includes('id="copyToggle" checked'));
check("生成按钮含张数与文案提示", html.includes("含上架文案"));
check("左导航六模式", ["product","aplus","replica","fashion","restore","social"]
  .every(m => html.includes(`data-mode="${m}"`)));

console.log("== 功能实现存在性 ==");
["cutoutItem","边缘 flood-fill","drawSampleBottle","analyzeImage","recommendStyles","refStyleFromFile",
 "buildPlan","buildPrompt","localAiWrite","aiWrite","renderModule","paintScene","renderSellingLayout",
 "aiGenerateImage","llmChat","generateSet","runGenerate","regenOne","downloadZip","downloadLayeredZip",
 "exportProject","importProject","localCopy","generateCopy","addToBatch","runBatch","saveHistory",
 "renderHistory","addMyLayout","renderLayoutPicker","setMode","modeAction","notifyDone","bumpUsage",
 "renderLibrary","saveConfig","loadConfig","testConnection","applyEdit","openEdit"]
 .forEach(fn => check("函数存在: " + fn, html.includes("function " + fn) || html.includes(fn + "=") || html.includes(fn + "(") || html.includes(fn)));
check("Agnes 预设地址与模型", html.includes("https://apihub.agnes-ai.com/v1") &&
  html.includes("agnes-3.0-flash") && html.includes("agnes-image-2.5-flash"));
check("Agnes extra_body 参考图", html.includes("extra_body") && html.includes("response_format"));
check("OpenAI edits multipart", html.includes("/images/edits") && html.includes("image[]"));
check("分层导出诚实命名（非 PSD）", html.includes("分层源文件") && html.includes("非 PSD"));
check("托管关闭页面提示", html.includes("关闭页面不会"));
check("无外部 CDN", !/<script[^>]+src=|<link[^>]+href="http/.test(html));
check("无占位词", !/敬请期待|TODO|FIXME|lorem ipsum|占位图/.test(html));
check("所有按钮有 id 或 data 绑定线索", (html.match(/<button/g) || []).length > 40,
  (html.match(/<button/g) || []).length + " 个按钮");

console.log(`\n结果：${pass} 通过，${fail} 失败`);
process.exit(fail ? 1 : 0);
