"""Ferramenta meta: prepara posts no Meta Business Suite (aba Instagram do Jarvis). Nunca publica."""
import json, os, sys, urllib.request, urllib.error

TOKEN = os.path.expanduser("~/Library/Application Support/Jarvis/whatsapp.token")
BASE = "http://127.0.0.1:8767"
AJUDA = """Uso:
  meta status                     se a aba Instagram está aberta e logada
  meta abrir [criar]              abre o início (ou o criador de post) na aba
  meta abrir biblioteca "termo"   abre a Biblioteca de Anúncios da Meta (pública) buscando o termo, no Brasil
  meta ler                        texto da página aberta na aba (ex.: os anúncios da biblioteca)
  meta preparar --texto "legenda" [--arquivo caminho ...]
      abre o criador de post, escreve a legenda e anexa fotos/vídeos de ~/Documents/Jarvis/Marketing.
      NÃO publica nem agenda: o Arthur confere e clica em Publicar ou Agendar na tela."""


def call(path, body=None):
    try:
        tok = open(TOKEN).read().strip()
    except OSError:
        sys.exit("O Jarvis não está aberto.")
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"x-jarvis-token": tok, "content-type": "application/json"},
                                 method="POST" if body is not None else "GET")
    try:
        with urllib.request.urlopen(req, timeout=90) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        sys.exit(json.load(e).get("erro", str(e)))
    except urllib.error.URLError:
        sys.exit("O Jarvis não está aberto.")


def main(a):
    cmd = a[0] if a else ""
    if cmd == "status":
        r = call("/meta/status")
        print({"pronto": "pronto (logado no Business Suite)", "login": "pedindo login: o Arthur precisa entrar na aba Instagram",
               "fechado": "a aba Instagram ainda não foi aberta: peça ao Arthur para clicar nela", "carregando": "carregando"}.get(r["estado"], r["estado"]))
    elif cmd == "abrir":
        if len(a) > 1 and a[1] == "biblioteca":
            import urllib.parse
            call("/meta/abrir?onde=biblioteca&q=" + urllib.parse.quote(" ".join(a[2:]))); print("ok: biblioteca aberta; use `meta ler` para ver os anúncios")
        else:
            call("/meta/abrir?onde=" + ("criar" if "criar" in a[1:] else "inicio")); print("ok")
    elif cmd == "ler":
        r = call("/meta/ler"); print(r["url"]); print(r["texto"])
    elif cmd == "preparar":
        texto, arqs, i = "", [], 1
        while i < len(a):
            if a[i] == "--texto" and i + 1 < len(a): texto = a[i + 1]; i += 2
            elif a[i] == "--arquivo" and i + 1 < len(a): arqs.append(os.path.abspath(os.path.expanduser(a[i + 1]))); i += 2
            else: sys.exit(f"Não entendi '{a[i]}'.\n" + AJUDA)
        if not texto and not arqs: sys.exit(AJUDA)
        for f in arqs:
            if not os.path.isfile(f): sys.exit(f"Arquivo não existe: {f}")
        r = call("/meta/preparar", {"texto": texto, "arquivos": arqs})
        print(f"Post montado no criador. Legenda: {r['legenda']}. Mídias: {r['midias']}.")
        print("Falta o Arthur escolher a conta (Instagram/Facebook), conferir e clicar em Publicar ou Agendar.")
    else:
        print(AJUDA)


if __name__ == "__main__":
    main(sys.argv[1:])
