# 套图工坊本地代理：浏览器 -> 本机8799 -> MengMaAI（绕过对方CORS拦截）
# 用法：python mengma-proxy.py  然后把套图工坊图片Base URL改为 http://127.0.0.1:8799/v1
# Key只经过你自己的电脑，不落盘。Ctrl+C停止。改上游：python mengma-proxy.py https://其他域名
import sys,urllib.request,urllib.error
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
UP=(sys.argv[1] if len(sys.argv)>1 else "https://mengmaai.pro").rstrip("/")
class H(BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin","*")
        self.send_header("Access-Control-Allow-Methods","GET,POST,OPTIONS")
        self.send_header("Access-Control-Allow-Headers","*")
        self.send_header("Access-Control-Allow-Private-Network","true")
    def do_OPTIONS(self):
        self.send_response(204);self._cors();self.end_headers()
    def _go(self,method):
        n=int(self.headers.get("Content-Length") or 0)
        body=self.rfile.read(n) if n else None
        req=urllib.request.Request(UP+self.path,data=body,method=method)
        for k,v in self.headers.items():
            if k.lower() not in ("host","content-length","connection","origin","referer"):
                req.add_header(k,v)
        try:
            with urllib.request.urlopen(req,timeout=300) as r:
                data=r.read();code=r.status;ct=r.headers.get("Content-Type","application/json")
        except urllib.error.HTTPError as e:
            data=e.read();code=e.code;ct=e.headers.get("Content-Type","application/json")
        except Exception as e:
            data=('{"error":"proxy: %s"}'%e).encode();code=502;ct="application/json"
        self.send_response(code);self._cors()
        self.send_header("Content-Type",ct);self.send_header("Content-Length",str(len(data)))
        self.end_headers();self.wfile.write(data)
    def do_GET(self):self._go("GET")
    def do_POST(self):self._go("POST")
    def log_message(self,*a):pass
print("代理已启动 http://127.0.0.1:8799 -> "+UP+"  (Ctrl+C停止)")
ThreadingHTTPServer(("127.0.0.1",8799),H).serve_forever()
