// 套图工坊本地代理：浏览器 -> 本机8799 -> MengMaAI（绕过对方CORS拦截）
// 用法：node mengma-proxy.js  然后把套图工坊图片Base URL改为 http://127.0.0.1:8799/v1
const http=require("http"),https=require("https");
const UP=(process.argv[2]||"https://mengmaai.pro").replace(/\/$/,"");
http.createServer((req,res)=>{
  const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"GET,POST,OPTIONS","Access-Control-Allow-Headers":"*","Access-Control-Allow-Private-Network":"true"};
  if(req.method==="OPTIONS"){res.writeHead(204,cors);return res.end()}
  const u=new URL(UP+req.url);
  const headers={...req.headers};delete headers.host;delete headers.origin;delete headers.referer;
  const r=https.request(u,{method:req.method,headers},up=>{
    res.writeHead(up.statusCode,{...cors,"Content-Type":up.headers["content-type"]||"application/json"});
    up.pipe(res)});
  r.on("error",e=>{res.writeHead(502,{...cors,"Content-Type":"application/json"});res.end(JSON.stringify({error:"proxy: "+e.message}))});
  req.pipe(r);
}).listen(8799,"127.0.0.1",()=>console.log("代理已启动 http://127.0.0.1:8799 -> "+UP+"  (Ctrl+C停止)"));
