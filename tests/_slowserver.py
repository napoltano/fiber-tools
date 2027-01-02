# Server di prova che può rispondere lentissimo alla pagina principale (se esiste il file indicato in SLOW_FLAG).
import http.server, os, sys, time, functools
FLAG=os.environ.get('SLOW_FLAG','/tmp/ft_slow')
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
    def end_headers(self):
        self.send_header('Cache-Control','no-store'); super().end_headers()
    def do_GET(self):
        if os.path.exists(FLAG) and self.path.split('?')[0] in ('/','/index.html'): time.sleep(8)
        super().do_GET()
root=sys.argv[2] if len(sys.argv)>2 else '.'
http.server.ThreadingHTTPServer(('127.0.0.1',int(sys.argv[1])),functools.partial(H,directory=root)).serve_forever()
