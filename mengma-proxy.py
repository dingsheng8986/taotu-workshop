# 套图工坊本地代理：浏览器 -> 本机8799 -> MengMaAI（绕过对方CORS拦截）
# 用法：双击 mengma-proxy.bat（推荐），或 python mengma-proxy.py
# 然后套图工坊里 Base URL 填 http://127.0.0.1:8799/v1
# Key 只经过你自己的电脑，不落盘。Ctrl+C 或关窗口停止。
# 改上游：python mengma-proxy.py https://其他域名
import sys, json, ssl
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

UP = (sys.argv[1] if len(sys.argv) > 1 else "https://mengmaai.pro").rstrip("/")
UP_PARSED = urlparse(UP)
UP_HOST = UP_PARSED.hostname or "mengmaai.pro"
PORT = 8799
TIMEOUT = 300  # 生图单张约40-120秒，超时放宽到300秒
CORS_HEADERS = [
    ("Access-Control-Allow-Origin", "*"),
    ("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS"),
    ("Access-Control-Allow-Headers", "authorization,content-type"),
    ("Access-Control-Allow-Private-Network", "true"),  # https页面调127.0.0.1需要
    ("Access-Control-Max-Age", "86400"),
]
SKIP_REQ_HEADERS = {"host", "connection", "origin", "referer", "content-length",
                    "transfer-encoding", "accept-encoding"}
SKIP_RES_HEADERS = {"connection", "transfer-encoding", "content-length",
                    "access-control-allow-origin", "access-control-allow-methods",
                    "access-control-allow-headers", "access-control-allow-private-network"}


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def _send_cors(self):
        for k, v in CORS_HEADERS:
            self.send_header(k, v)

    def _send_json(self, code, obj):
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self._send_cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def do_OPTIONS(self):
        # 预检直接放行，不转发上游
        self.send_response(204)
        self._send_cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _health(self):
        self._send_json(200, {"ok": True, "upstream": UP_HOST})

    def _go(self, method):
        if method == "GET" and self.path.split("?")[0] in ("/", "/healthz"):
            self._health()
            return
        length = int(self.headers.get("Content-Length") or 0)
        if UP_PARSED.scheme == "https":
            conn = http.client.HTTPSConnection(
                UP_HOST, UP_PARSED.port or 443, timeout=TIMEOUT,
                context=ssl.create_default_context())
        else:
            conn = http.client.HTTPConnection(
                UP_HOST, UP_PARSED.port or 80, timeout=TIMEOUT)
        path = (UP_PARSED.path.rstrip("/") + self.path) or "/"
        try:
            conn.putrequest(method, path, skip_host=True, skip_accept_encoding=True)
            conn.putheader("Host", UP_PARSED.netloc)
            for k, v in self.headers.items():
                if k.lower() not in SKIP_REQ_HEADERS:
                    conn.putheader(k, v)
            if length or method in ("POST", "PUT"):
                conn.putheader("Content-Length", str(length))
            conn.endheaders()
            # 流式转发请求体（multipart大文件不整包进内存、不截断）
            remaining = length
            while remaining > 0:
                chunk = self.rfile.read(min(65536, remaining))
                if not chunk:
                    break
                conn.send(chunk)
                remaining -= len(chunk)
            res = conn.getresponse()
            self.send_response(res.status)
            self._send_cors()
            res_len = res.getheader("Content-Length")
            for k, v in res.getheaders():
                if k.lower() not in SKIP_RES_HEADERS:
                    self.send_header(k, v)
            if res_len is not None:
                self.send_header("Content-Length", res_len)
                self.end_headers()
                while True:
                    chunk = res.read(65536)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
            else:
                # 上游没给长度：chunked流式回传
                self.send_header("Transfer-Encoding", "chunked")
                self.end_headers()
                while True:
                    chunk = res.read(65536)
                    if not chunk:
                        break
                    self.wfile.write(("%x\r\n" % len(chunk)).encode("ascii"))
                    self.wfile.write(chunk + b"\r\n")
                self.wfile.write(b"0\r\n\r\n")
            print(method, self.path, "->", res.status, flush=True)
        except (BrokenPipeError, ConnectionResetError):
            pass  # 浏览器取消了请求，不用报错
        except Exception as e:
            print(method, self.path, "代理转发失败:", e, flush=True)
            try:
                self._send_json(502, {"error": "proxy: " + str(e)})
            except Exception:
                pass
        finally:
            try:
                conn.close()
            except Exception:
                pass

    def do_GET(self):
        self._go("GET")

    def do_POST(self):
        self._go("POST")

    def do_PUT(self):
        self._go("PUT")

    def do_DELETE(self):
        self._go("DELETE")

    def log_message(self, *a):
        pass


def main():
    try:
        server = ThreadingHTTPServer(("127.0.0.1", PORT), H)
    except OSError as e:
        if e.errno in (98, 10048) or "Address already in use" in str(e):
            print("【提示】端口 8799 已被占用：本地代理可能已经在运行了，不要重复打开。")
            print("如果工具里检测不到代理，先关掉之前那个黑窗口，再重新双击 mengma-proxy.bat。")
        else:
            print("【提示】代理启动失败：", e)
        sys.exit(1)
    print("==============================================")
    print(" MengMa 本地代理已启动，不要关这个窗口！")
    print(" 监听：http://127.0.0.1:8799  ->  " + UP)
    print(" 套图工坊里 Base URL 填：http://127.0.0.1:8799/v1")
    print(" 关掉这个窗口 = 停止代理。Ctrl+C 也可停止。")
    print("==============================================", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("代理已停止。")


if __name__ == "__main__":
    main()
