"""Stands in for Supabase in tests: serves web/ and passes /rest/v1/rpc/<name> to the test database as anon."""
import http.server, json, subprocess, sys, pathlib, re, mimetypes
ROOT = pathlib.Path(__file__).resolve().parent.parent / 'web'
def sql(fn, args):
    q = lambda v: 'null' if v is None else '$qq$' + (json.dumps(v) if isinstance(v, (dict, list)) else str(v)) + '$qq$'
    s = f"set role anon; select to_json(x) from public.{fn}({', '.join(k + ' => ' + q(v) for k, v in args.items())}) x"
    return subprocess.run(['psql', '-h', '/tmp', '-p', '5498', '-U', 'postgres', '-qAt', '-v', 'ON_ERROR_STOP=1'], input=s, capture_output=True, text=True)
class H(http.server.BaseHTTPRequestHandler):
    def out(self, code, b, t='application/json'):
        self.send_response(code); self.send_header('Content-Type', t); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        p = self.path.split('?')[0].strip('/') or 'index.html'; f = ROOT / p
        if p == 'config.js': return self.out(200, b"window.DUKA={URL:'',KEY:'k'};DUKA.URL=location.origin", 'text/javascript')
        self.out(200, f.read_bytes(), mimetypes.guess_type(p)[0] or 'text/plain') if f.is_file() else self.out(404, b'')
    def do_POST(self):
        a = json.loads(self.rfile.read(int(self.headers['Content-Length'])) or '{}'); fn = self.path.split('/')[-1]
        if not re.fullmatch(r'pos_\w+', fn): return self.out(404, b'{}')
        r = sql(fn, a)
        self.out(200, (r.stdout.strip() or 'null').encode()) if r.returncode == 0 else self.out(400, json.dumps({'message': r.stderr.split('ERROR:')[-1].split('\n')[0].strip()}).encode())
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1])), H).serve_forever()
