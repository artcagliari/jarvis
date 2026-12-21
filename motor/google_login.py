"""Entrar no Gmail com o login do Google (OAuth para app de computador, com PKCE).

O Arthur cria um cliente OAuth "App para computador" no Google Cloud dele e escolhe o arquivo JSON na aba E-mail.
O login acontece no Safari; o Google devolve para um endereço local temporário (127.0.0.1, porta aleatória),
e o Jarvis guarda o acesso no Chaves do Mac. Escopo: https://mail.google.com/ (IMAP e SMTP do Gmail).
"""
import base64, hashlib, json, secrets, threading, urllib.parse
from http.server import BaseHTTPRequestHandler, HTTPServer

import email_tool as et

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
SCOPE = "https://mail.google.com/ openid email"
estado = {"fase": "parado", "erro": None, "email": None}
_srv = None

PAGINA = """<!doctype html><meta charset=utf-8><title>Jarvis</title>
<body style="margin:0;height:100vh;display:grid;place-items:center;background:#04070d;color:#dfe7f2;font-family:-apple-system">
<div style="text-align:center;max-width:460px"><div style="font-size:40px">%s</div><h2>%s</h2><p style="color:#8392a6">%s</p></div></body>"""


def ler_cliente(texto: str) -> dict:
    try:
        j = json.loads(texto)
    except Exception:
        raise et.Falha("Esse arquivo não é o JSON do cliente OAuth.")
    c = j.get("installed") or j.get("web") or j
    cid, sec = c.get("client_id", ""), c.get("client_secret", "")
    if not cid.endswith(".apps.googleusercontent.com") or not sec:
        raise et.Falha("Esse JSON não tem client_id e client_secret do Google.")
    if "web" in j:
        raise et.Falha("Esse cliente é do tipo Aplicativo da Web. Crie um do tipo App para computador.")
    return {"client_id": cid, "client_secret": sec}


def iniciar(texto_cliente: str) -> str:
    global _srv
    cli = ler_cliente(texto_cliente)
    if _srv:
        try:
            _srv.shutdown()
        except Exception:
            pass
    state = secrets.token_urlsafe(24)
    verifier = secrets.token_urlsafe(64)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")

    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def responder(self, ok, titulo, texto):
            self.send_response(200)
            self.send_header("content-type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write((PAGINA % ("✓" if ok else "✕", titulo, texto)).encode())

        def do_GET(self):
            q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            if q.get("state", [""])[0] != state:
                return self.responder(False, "Link inválido", "Comece de novo pela aba E-mail do Jarvis.")
            if "error" in q:
                estado.update(fase="erro", erro="Você não permitiu o acesso no Google.")
                self.responder(False, "Acesso não permitido", "Nada foi guardado. Pode fechar esta aba.")
            else:
                try:
                    tok = et.post_form(et.TOKEN_URL, {"code": q.get("code", [""])[0], "client_id": cli["client_id"], "client_secret": cli["client_secret"],
                                                      "redirect_uri": redirect, "grant_type": "authorization_code", "code_verifier": verifier})
                    if not tok.get("refresh_token"):
                        raise et.Falha("O Google não mandou o acesso permanente. Tente de novo.")
                    payload = tok.get("id_token", "..").split(".")[1]
                    addr = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4))).get("email", "").lower()
                    if not addr:
                        raise et.Falha("Não consegui ler o seu endereço de e-mail.")
                    et.kc_set(et.OAUTH_SERVICE, addr, json.dumps({**cli, "refresh_token": tok["refresh_token"]}))
                    et.save_cfg({"address": addr, "imap": "imap.gmail.com", "smtp": "smtp.gmail.com", "smtp_port": 465, "auth": "google"})
                    et.checar()
                    estado.update(fase="ok", erro=None, email=addr)
                    self.responder(True, "Pronto, Arthur!", f"O Jarvis já está lendo {addr}. Pode fechar esta aba e voltar para o Jarvis.")
                except Exception as e:  # noqa: BLE001
                    estado.update(fase="erro", erro=str(e))
                    self.responder(False, "Não deu certo", str(e))
            threading.Thread(target=self.server.shutdown, daemon=True).start()

    _srv = HTTPServer(("127.0.0.1", 0), H)
    redirect = f"http://127.0.0.1:{_srv.server_port}/"
    threading.Thread(target=_srv.serve_forever, daemon=True).start()
    t = threading.Timer(600, lambda s=_srv: s.shutdown())  # 10 minutos para entrar
    t.daemon = True
    t.start()
    estado.update(fase="esperando", erro=None, email=None)
    return AUTH_URL + "?" + urllib.parse.urlencode({
        "client_id": cli["client_id"], "redirect_uri": redirect, "response_type": "code", "scope": SCOPE,
        "access_type": "offline", "prompt": "consent", "state": state,
        "code_challenge": challenge, "code_challenge_method": "S256"})
