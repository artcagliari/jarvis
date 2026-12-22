"""Ferramentas da Central de conteúdo para o Claude Code (servidor MCP por stdio, só biblioteca padrão).
Cada chamada vai para o motor do Jarvis, que valida, grava e atualiza a tela na hora."""
import json
import os
import sys
import urllib.error
import urllib.request

URL = f"http://127.0.0.1:{int(os.environ.get('JARVIS_PORT', '8765'))}/api/central/ferramenta"
T, L = {"type": "string"}, {"type": "array", "items": {"type": "string"}}


def obj(props, req=()):
    return {"type": "object", "properties": props, "required": list(req)}


def lista(**campos):
    return {"type": "array", "items": obj({k: {"type": "string", "description": v} for k, v in campos.items()})}


FONTES = lista(titulo="nome da página", url="endereço https")
TOOLS = [
    ("conteudos", "Lista os conteúdos do quadro (ideia, roteiro, gravar, editar, agendar, publicado), com id e data. Consulte antes de criar, para não repetir.",
     obj({"etapa": T, "de": {**T, "description": "AAAA-MM-DD"}, "ate": {**T, "description": "AAAA-MM-DD"}})),
    ("ver_conteudo", "Mostra um conteúdo completo pelo id.", obj({"id": T}, ["id"])),
    ("salvar_conteudo", "Cria um conteúdo (sem id) ou muda só os campos enviados (com id). Aparece na hora na tela do Artur.", obj({
        "id": {**T, "description": "vazio para criar"}, "titulo": {**T, "description": "curto e concreto"},
        "etapa": {"type": "string", "enum": ["ideia", "roteiro", "gravar", "editar", "agendar", "publicado"]},
        "formato": {"type": "string", "enum": ["reels", "carrossel", "story", "post", "video", "live"]},
        "canais": {"type": "array", "items": {"type": "string", "enum": ["instagram", "tiktok", "youtube", "linkedin", "facebook"]}},
        "pilar": T, "objetivo": T, "publico": T, "gancho": {**T, "description": "a primeira frase escolhida"}, "ganchos": {**L, "description": "outras opções de gancho"},
        "porque": {**T, "description": "por que deve funcionar, em 1 ou 2 frases"}, "esforco": {**T, "description": "tempo real para fazer, ex.: 40 min"}, "duracao": {**T, "description": "ex.: 30 s"},
        "cenas": lista(tempo="ex.: 0-3s", fala="o que o Artur diz", tela="texto que aparece", acao="como gravar: plano, enquadramento, o que mostrar"),
        "legenda": T, "hashtags": L, "cta": T, "capa": {**T, "description": "texto e imagem da capa"},
        "data": {**T, "description": "AAAA-MM-DD"}, "hora": {**T, "description": "HH:MM"},
        "gravar": {**L, "description": "passos da gravação"}, "editar": {**L, "description": "passos da edição"}, "postar": {**L, "description": "passos da postagem"},
        "arquivos": {**L, "description": "caminhos dentro de Marketing, ex.: Projeto/video.mp4"}, "fontes": FONTES, "link": {**T, "description": "endereço do post publicado"},
        "resultados": obj({k: {"type": "number"} for k in ("views", "curtidas", "comentarios", "salvos", "compartilhamentos", "seguidores")}), "notas": T, "autor": {**T, "description": "quem da equipe fez"}})),
    ("projetos_live", "Lista os projetos de live completos.", obj({})),
    ("salvar_projeto", "Cria ou muda um projeto de treino ou live (aba Lives).", obj({
        "id": T, "titulo": T, "etapa": {"type": "string", "enum": ["ideia", "preparando", "agendada", "feita"]}, "nivel": {"type": "string", "enum": ["começo", "médio", "avançado"]},
        "resumo": T, "porque": {**T, "description": "por que prende quem assiste"}, "ia": {**T, "description": "o que a IA faz ao vivo"}, "chat": {**T, "description": "o que o chat decide"}, "stack": L,
        "preparo": {**T, "description": "tempo para preparar"}, "duracao": T, "blocos": lista(min="minutos, ex.: 10", titulo="nome do bloco", fazer="o que o Artur faz", chat="o que o chat faz"),
        "construir": {**L, "description": "passos para construir antes"}, "checklist": {**L, "description": "conferir antes de entrar ao vivo"}, "clipes": {**L, "description": "cortes para virar Reels"},
        "cuidados": L, "data": T, "hora": T, "fontes": FONTES, "notas": T, "autor": T})),
    ("salvar_radar", "Guarda uma referência ou tendência no Radar. Precisa do endereço da fonte.", obj({
        "id": T, "titulo": T, "url": T, "plataforma": T, "formato": T, "porque": {**T, "description": "por que funcionou"}, "usar": {**T, "description": "como o Artur usaria"}, "autor": T}, ["titulo", "url"])),
    ("perfil_marca", "Sem campos: lê o perfil do Artur como criador. Com campos: atualiza só o que ele confirmou.", obj({
        "nome": T, "nicho": T, "publico": T, "tom": T, "objetivo": T, "pilares": L, "canais": L, "aparece": {**T, "description": "se aparece em vídeo"}, "tempo": {**T, "description": "tempo por semana"},
        "evitar": T, "referencias": L, "meta_semana": {"type": "integer"}, "a_confirmar": {**L, "description": "o que ainda falta perguntar (lista inteira)"}})),
    ("analise", "Médias de views por hora, formato, pilar e canal, tiradas dos resultados anotados.", obj({})),
]
TOOLS = [{"name": n, "description": d, "inputSchema": s} for n, d, s in TOOLS]


def chamar(nome, args):
    req = urllib.request.Request(URL, data=json.dumps({"nome": nome, "args": args}).encode(), headers={"Content-Type": "application/json", "x-jarvis": "1"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return False, json.dumps(json.loads(r.read())["resultado"], ensure_ascii=False)
    except urllib.error.HTTPError as e:
        try:
            return True, json.loads(e.read()).get("detail", str(e))
        except ValueError:
            return True, str(e)
    except (OSError, ValueError) as e:
        return True, f"O motor do Jarvis não respondeu ({e})."


def main():
    for line in sys.stdin:
        try:
            req = json.loads(line)
        except ValueError:
            continue
        m, id_ = req.get("method"), req.get("id")
        if id_ is None:
            continue
        msg = {"jsonrpc": "2.0", "id": id_}
        if m == "initialize":
            msg["result"] = {"protocolVersion": req.get("params", {}).get("protocolVersion", "2025-06-18"), "capabilities": {"tools": {}}, "serverInfo": {"name": "central", "version": "1.0"}}
        elif m == "tools/list":
            msg["result"] = {"tools": TOOLS}
        elif m == "tools/call":
            erro, txt = chamar(req["params"].get("name"), req["params"].get("arguments") or {})
            msg["result"] = {"content": [{"type": "text", "text": txt}], "isError": erro}
        elif m == "ping":
            msg["result"] = {}
        else:
            msg["error"] = {"code": -32601, "message": "método desconhecido"}
        sys.stdout.write(json.dumps(msg) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
