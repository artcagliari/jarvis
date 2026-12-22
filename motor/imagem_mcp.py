"""ChatGPT Image como ferramenta do Jarvis (servidor MCP por stdio, só biblioteca padrão).

O Claude continua no comando: quando precisa de uma foto, chama gerar_imagem e esta ponte roda o Codex CLI,
que usa o login da assinatura do ChatGPT. Não há chave de API. Tudo é salvo dentro da pasta Marketing (Estúdio).
"""
import base64
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

CASA = Path(os.path.expanduser(os.environ.get("JARVIS_HOME", "~/Documents/Jarvis"))).resolve()
ROOT = CASA / "Marketing"
LIMITE = 8 * 60
PROTEGIDAS = ("Anexos", "Meus arquivos", "_modelos")  # o que é do Artur não recebe arquivo gerado
atual: subprocess.Popen | None = None


def achar_codex() -> str | None:
    nomes = [os.environ.get("JARVIS_CODEX", ""), shutil.which("codex") or "",
             "/Applications/Codex.app/Contents/Resources/codex", "/Applications/ChatGPT.app/Contents/Resources/codex"]
    # a extensão oficial da OpenAI para o VS Code já traz o Codex; a mais nova primeiro
    arq = "macos-aarch64" if os.uname().machine == "arm64" else "macos-x86_64"
    versao = lambda p: [int(n) for n in re.findall(r"\d+", p.name)]
    for ed in (".vscode", ".cursor"):
        exts = sorted((Path.home() / ed / "extensions").glob("openai.chatgpt-*"), key=versao, reverse=True)
        nomes += [str(d / "bin" / arq / "codex") for d in exts]
    return next((n for n in nomes if n and os.path.isfile(n) and os.access(n, os.X_OK)), None)


def destino(d: str) -> Path:
    """Sempre dentro da pasta Marketing (seguindo atalhos) e sem escrever por cima de nada."""
    p = (ROOT / re.sub(r"^(~/Documents/Jarvis/)?Marketing/", "", d.strip())).expanduser().resolve()
    if p.suffix.lower() not in (".png", ".jpg", ".jpeg"):
        raise ValueError("O destino precisa terminar em .png ou .jpg.")
    if not p.is_relative_to(ROOT.resolve()) or p.parent == ROOT.resolve():
        raise ValueError("O destino precisa ficar em uma pasta de projeto, por exemplo Meu projeto/capa.png.")
    topo = p.relative_to(ROOT.resolve()).parts[0]
    if topo in PROTEGIDAS or topo.startswith("."):
        raise ValueError(f"A pasta {topo} é protegida. Use a pasta do projeto.")
    p.parent.mkdir(parents=True, exist_ok=True)
    livre, i = p, 2
    while livre.exists():
        livre, i = p.with_name(f"{p.stem}-v{i}{p.suffix}"), i + 1
    return livre


def referencia(r: str) -> str:
    p = (ROOT / os.path.expanduser(re.sub(r"^Marketing/", "", r.strip()))).resolve()
    if not p.is_relative_to(ROOT.resolve()):
        raise ValueError("A referência precisa estar na pasta Marketing: " + r)
    if not p.is_file() or p.suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp", ".gif"):
        raise ValueError("Não achei essa imagem de referência: " + r)
    return str(p)


def rodar_codex(codex: str, pedido: str, refs: list[str]) -> Path:
    global atual
    fora = ("OPENAI_API_KEY", "CODEX_API_KEY", "JARVIS_PORT")
    env = {k: v for k, v in os.environ.items() if k not in fora}
    vazia = tempfile.mkdtemp(prefix="jarvis-codex-")  # o Codex trabalha numa pasta vazia, só leitura: não vê os arquivos do Artur
    args = [codex, "exec", "--json", "--ephemeral", "--skip-git-repo-check", "-s", "read-only", "-c", 'model_reasoning_effort="low"',
            "-C", vazia, *["--image=" + r for r in refs], "-"]
    try:
        atual = subprocess.Popen(args, cwd=vazia, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        try:
            saida, erro = atual.communicate(pedido, timeout=LIMITE)
        except subprocess.TimeoutExpired:
            atual.kill()
            atual.communicate()
            raise ValueError("O ChatGPT demorou demais e o pedido foi cancelado.")
        codigo = atual.returncode
    finally:
        atual = None
        shutil.rmtree(vazia, ignore_errors=True)
    thread = disse = problema = ""
    for linha in saida.splitlines():
        try:
            ev = json.loads(linha)
        except ValueError:
            continue
        item = ev.get("item") or {}
        if ev.get("type") == "thread.started":
            thread = ev.get("thread_id") or ""
        elif ev.get("type") == "item.completed" and item.get("type") == "agent_message":
            disse = item.get("text") or ""
        elif ev.get("type") in ("error", "turn.failed"):
            problema = ev.get("message") or (ev.get("error") or {}).get("message") or problema
    if re.fullmatch(r"[\w-]+", thread):
        pasta = Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex") / "generated_images" / thread
        imgs = sorted(pasta.glob("*.png"), key=lambda f: f.stat().st_mtime, reverse=True)
        if imgs:
            return imgs[0]
    motivo = problema or disse or ("\n".join(erro.strip().splitlines()[-3:]) if codigo else "")
    raise ValueError("O ChatGPT não devolveu imagem." + (f" Motivo: {motivo}" if motivo else ""))


def sips(*a):
    subprocess.run(["/usr/bin/sips", *map(str, a)], check=True, capture_output=True, timeout=60)


def gerar(a: dict) -> list:
    pedido = str(a.get("pedido") or "").strip()
    if not pedido:
        raise ValueError("Faltou descrever a imagem.")
    codex = achar_codex()
    if not codex:
        raise ValueError("Não achei o Codex neste Mac. Instale a extensão oficial da OpenAI no VS Code (ou o Codex CLI) e entre com a conta do ChatGPT.")
    destino(str(a.get("destino") or ""))  # valida antes de gastar o limite do plano
    refs = [referencia(str(r)) for r in (a.get("referencias") or [])[:5]]
    texto = ("Use your built-in image generation tool exactly once. Do not run shell commands, do not read files or skills, do not edit files, and do not use any API key or CLI fallback.\n"
             + ("The attached images are references: follow them as the request says.\n" if refs else "")
             + ("The background must be transparent.\n" if a.get("transparente") else "")
             + "When the image is done, reply only \"ok\". If you cannot generate it, reply with the reason in one sentence.\n\nImage request:\n" + pedido)
    src = rodar_codex(codex, texto, refs)
    dst = destino(str(a["destino"]))
    if dst.suffix.lower() == ".png":
        shutil.copyfile(src, dst)
    else:
        sips("-s", "format", "jpeg", "-s", "formatOptions", "90", src, "--out", dst)
    rel = dst.relative_to(ROOT.resolve()).as_posix()
    out = [{"type": "text", "text": f"Imagem salva em Marketing/{rel} (aparece no Estúdio). Para ligar a um roteiro, use \"{rel}\" em arquivos."}]
    with tempfile.TemporaryDirectory() as tmp:  # miniatura para o Claude ver e julgar o resultado
        try:
            mini = Path(tmp) / "m.jpg"
            sips("-Z", "900", "-s", "format", "jpeg", "-s", "formatOptions", "75", src, "--out", mini)
            out.append({"type": "image", "data": base64.b64encode(mini.read_bytes()).decode(), "mimeType": "image/jpeg"})
        except (OSError, subprocess.SubprocessError):
            pass
    return out


T = {"type": "string"}
TOOL = {
    "name": "gerar_imagem",
    "description": "Cria uma foto ou ilustração NOVA com o ChatGPT Image (conta ChatGPT do Artur, consome o limite do plano) e salva no Estúdio. Leva cerca de 1 minuto. "
                   "Serve para foto de capa, post, story, fundo de vídeo e de arte. Devolve o caminho salvo e uma miniatura. "
                   "Não use para editar (texto, corte, cor, tamanho, montagem): isso é o Claude que faz, com HTML e video quadro.",
    "inputSchema": {"type": "object", "required": ["pedido", "destino"], "properties": {
        "pedido": {**T, "description": "Descrição completa: assunto, estilo, luz, enquadramento, proporção (9:16, 4:5, 1:1), onde deixar espaço vazio para o texto e o que evitar. Sem texto na foto."},
        "destino": {**T, "description": "Pasta do projeto e nome dentro de Marketing, em .png ou .jpg, ex.: Bati Palma/capa.jpg. Se já existir, salva como -v2."},
        "referencias": {"type": "array", "items": T, "description": "Até 5 imagens da pasta Marketing (inclusive Anexos e Meus arquivos) só como referência de estilo ou de produto."},
        "transparente": {"type": "boolean", "description": "Fundo transparente (use destino .png)."}}},
}
_fila, _saida = threading.Lock(), threading.Lock()


def responder(msg: dict):
    with _saida:
        sys.stdout.write(json.dumps({"jsonrpc": "2.0", **msg}) + "\n")
        sys.stdout.flush()


def chamar(id_, args):
    with _fila:  # uma imagem por vez
        try:
            res = {"content": gerar(args)}
        except Exception as e:  # a equipe recebe o motivo e decide o que fazer
            res = {"content": [{"type": "text", "text": str(e)}], "isError": True}
    responder({"id": id_, "result": res})


def sair(*_):
    if atual and atual.poll() is None:
        atual.kill()
    os._exit(0)


def main():
    signal.signal(signal.SIGTERM, sair)
    signal.signal(signal.SIGINT, sair)
    for linha in sys.stdin:
        try:
            req = json.loads(linha)
        except ValueError:
            continue
        m, id_, par = req.get("method"), req.get("id"), req.get("params") or {}
        if id_ is None:
            continue
        if m == "initialize":
            responder({"id": id_, "result": {"protocolVersion": par.get("protocolVersion", "2025-06-18"), "capabilities": {"tools": {}}, "serverInfo": {"name": "chatgpt", "version": "1.0"}}})
        elif m == "tools/list":
            responder({"id": id_, "result": {"tools": [TOOL]}})
        elif m == "tools/call":
            threading.Thread(target=chamar, args=(id_, par.get("arguments") or {}), daemon=True).start()
        elif m == "ping":
            responder({"id": id_, "result": {}})
        else:
            responder({"id": id_, "error": {"code": -32601, "message": "método desconhecido"}})
    sair()


if __name__ == "__main__":
    main()
