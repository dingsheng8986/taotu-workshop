// 套图工坊本地代理：浏览器 -> 本机8799 -> MengMaAI（绕过对方CORS拦截）
// 用法：双击 mengma-proxy.bat（推荐），或 node mengma-proxy.js
// 然后套图工坊里 Base URL 填 http://127.0.0.1:8799/v1
// Key 只经过你自己的电脑，不落盘。Ctrl+C 或关窗口停止。
// 改上游：node mengma-proxy.js https://其他域名
const http = require("http"), https = require("https");
const UP = (process.argv[2] || "https://mengmaai.pro").replace(/\/$/, "");
const UP_URL = new URL(UP);
const PORT = 8799;
const TIMEOUT_MS = 300000; // 生图单张约40-120秒，超时放宽到300秒
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "authorization,content-type",
  "Access-Control-Allow-Private-Network": "true", // https页面调127.0.0.1需要
  "Access-Control-Max-Age": "86400"
};
function sendJson(res, code, obj) {
  const data = JSON.stringify(obj);
  res.writeHead(code, Object.assign({}, CORS, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(data)
  }));
  res.end(data);
}
const server = http.createServer((req, res) => {
  if (req.method === "OPTIONS") { // 预检直接放行，不转发上游
    res.writeHead(204, Object.assign({}, CORS, { "Content-Length": "0" }));
    return res.end();
  }
  const pathOnly = req.url.split("?")[0];
  if (req.method === "GET" && (pathOnly === "/" || pathOnly === "/healthz")) {
    return sendJson(res, 200, { ok: true, upstream: UP_URL.hostname });
  }
  const u = new URL(UP + req.url);
  const headers = Object.assign({}, req.headers);
  delete headers.host; delete headers.origin; delete headers.referer;
  delete headers.connection; delete headers["accept-encoding"];
  headers.host = u.host;
  const lib = u.protocol === "https:" ? https : http;
  const upReq = lib.request(u, { method: req.method, headers }, upRes => {
    const resHeaders = Object.assign({}, CORS);
    for (const k of Object.keys(upRes.headers)) {
      const lk = k.toLowerCase();
      if (lk === "connection" || lk === "transfer-encoding" ||
          lk.indexOf("access-control-allow-") === 0) continue;
      resHeaders[k] = upRes.headers[k]; // 含 content-type / content-length，原样透传
    }
    res.writeHead(upRes.statusCode, resHeaders);
    upRes.pipe(res); // 流式回传，大响应不截断
    console.log(req.method, req.url, "->", upRes.statusCode);
  });
  upReq.setTimeout(TIMEOUT_MS, () => {
    upReq.destroy(new Error("上游超时（300秒）"));
  });
  upReq.on("error", e => {
    console.log(req.method, req.url, "代理转发失败:", e.message);
    if (!res.headersSent) sendJson(res, 502, { error: "proxy: " + e.message });
    else res.destroy();
  });
  req.on("error", () => upReq.destroy());
  req.pipe(upReq); // 流式转发请求体（multipart大文件不整包进内存）
});
server.on("error", e => {
  if (e.code === "EADDRINUSE") {
    console.log("【提示】端口 8799 已被占用：本地代理可能已经在运行了，不要重复打开。");
    console.log("如果工具里检测不到代理，先关掉之前那个黑窗口，再重新双击 mengma-proxy.bat。");
  } else {
    console.log("【提示】代理启动失败：", e.message);
  }
  process.exit(1);
});
server.listen(PORT, "127.0.0.1", () => {
  console.log("==============================================");
  console.log(" MengMa 本地代理已启动，不要关这个窗口！");
  console.log(" 监听：http://127.0.0.1:8799  ->  " + UP);
  console.log(" 套图工坊里 Base URL 填：http://127.0.0.1:8799/v1");
  console.log(" 关掉这个窗口 = 停止代理。Ctrl+C 也可停止。");
  console.log("==============================================");
});
