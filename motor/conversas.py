"""Conversas do Jarvis: cada conversa separada, com título, salva em disco e no Obsidian.

- ~/Documents/Jarvis/Conversas/<id>.json  → a conversa (falas do Arthur e respostas do Jarvis)
- ~/Documents/Jarvis/Conversas/.atual      → id da conversa aberta
- Cofre/Conversas/<data> <título>.md       → cópia legível no Obsidian (dá pra buscar "naquela conversa…")
- Cofre/Conversas/Índice de conversas.md   → lista de todas, da mais nova pra mais velha
"""
import datetime
import json
import re
import uuid
from pathlib import Path

HOME: Path = Path.home() / "Documents" / "Jarvis"
VAULT: Path = HOME / "Cofre"


def _dir() -> Path:
    d = HOME / "Conversas"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _notes() -> Path:
    d = VAULT / "Conversas"
    d.mkdir(parents=True, exist_ok=True)
    return d


def agora() -> str:
    return datetime.datetime.now().astimezone().isoformat(timespec="seconds")


def local(ts: str) -> datetime.datetime:
    try:
        return datetime.datetime.fromisoformat(ts.replace("Z", "+00:00")).astimezone()
    except (ValueError, AttributeError):
        return datetime.datetime.now().astimezone()


# ------------------------------------------------------------------ guardar e ler
def carregar(cid: str) -> dict | None:
    if not re.fullmatch(r"[0-9a-f]{6,32}", cid or ""):
        return None
    p = _dir() / f"{cid}.json"
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return None


def salvar(c: dict):
    c["fim"] = c["falas"][-1]["ts"] if c.get("falas") else c.get("inicio", agora())
    tmp = _dir() / f".{c['id']}.tmp"
    tmp.write_text(json.dumps(c, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(_dir() / f"{c['id']}.json")
    escrever_nota(c)


def listar() -> list[dict]:
    out = []
    for p in _dir().glob("*.json"):
        try:
            c = json.loads(p.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            continue
        ult = next((f["texto"] for f in reversed(c.get("falas", [])) if f["quem"] == "arthur"), "")
        out.append({"id": c["id"], "titulo": c.get("titulo") or "Conversa nova", "inicio": c.get("inicio"), "fim": c.get("fim") or c.get("inicio"),
                    "n": sum(1 for f in c.get("falas", []) if f["quem"] == "arthur"), "previa": ult[:90],
                    "projetos": list(reversed(c.get("projetos", [])))})
    out.sort(key=lambda c: c["fim"] or "", reverse=True)
    return out


def atual_id() -> str | None:
    try:
        cid = (_dir() / ".atual").read_text().strip()
        return cid if carregar(cid) else None
    except FileNotFoundError:
        return None


def marcar_atual(cid: str):
    (_dir() / ".atual").write_text(cid)


def nova(sessao: str | None = None, titulo: str = "") -> dict:
    c = {"id": uuid.uuid4().hex[:12], "titulo": titulo, "sessao": sessao, "inicio": agora(), "falas": []}
    salvar(c)
    marcar_atual(c["id"])
    return c


def atual(sessao_existente: str | None = None) -> dict:
    """A conversa aberta. Se não existir nenhuma, cria (aproveitando a sessão do Claude que já existir)."""
    cid = atual_id()
    c = carregar(cid) if cid else None
    return c or nova(sessao=sessao_existente)


def juntar_projetos(c: dict, novos):
    """Guarda os apps em que a conversa mexeu (o mais recente por último)."""
    lst = [p for p in c.get("projetos", []) if p not in novos] + [p for p in dict.fromkeys(novos) if p]
    c["projetos"] = lst


def registrar(cid: str, pergunta: str, resposta: str, sessao: str | None, projetos=()):
    c = carregar(cid)
    if not c:
        return None
    ts = agora()
    c["falas"].append({"quem": "arthur", "texto": pergunta, "ts": ts})
    if resposta:
        c["falas"].append({"quem": "jarvis", "texto": resposta, "ts": ts})
    if sessao:
        c["sessao"] = sessao
    if projetos:
        juntar_projetos(c, list(projetos))
    salvar(c)
    return c


def renomear(cid: str, titulo: str) -> dict | None:
    c = carregar(cid)
    if not c:
        return None
    velho = nota_path(c)
    c["titulo"] = limpar_titulo(titulo)
    if velho.exists():
        velho.unlink()  # a nota troca de nome junto com o título
    salvar(c)
    return c


def limpar_titulo(t: str) -> str:
    t = re.sub(r"[\r\n\t]+", " ", t or "").strip().strip('"\'“”.').strip()
    return t[:70] or "Conversa"


# ------------------------------------------------------------------ Obsidian
def _nome_arquivo(t: str) -> str:
    return re.sub(r'[\\/:*?"<>|#^\[\]]+', "-", t).strip(" .-")[:70] or "Conversa"


def nota_path(c: dict) -> Path:
    d = local(c.get("inicio", "")).strftime("%Y-%m-%d %Hh%M")
    return _notes() / f"{d} {_nome_arquivo(c.get('titulo') or 'Conversa nova')}.md"


def escrever_nota(c: dict):
    if not c.get("falas"):
        return
    ini, fim = local(c.get("inicio", "")), local(c.get("fim", ""))
    linhas = [
        "---",
        f"data: {ini:%Y-%m-%d}",
        f"inicio: \"{ini:%H:%M}\"",
        f"fim: \"{fim:%H:%M}\"",
        "tags: [conversa-jarvis]",
        "---",
        f"# {c.get('titulo') or 'Conversa nova'}",
        "",
    ]
    if c.get("resumo"):
        linhas += [f"> {c['resumo']}", ""]
    if c.get("projetos"):
        linhas += ["Apps: " + ", ".join(f"[[{p}]]" for p in reversed(c["projetos"])), ""]
    for f in c["falas"]:
        hora = local(f["ts"]).strftime("%H:%M")
        if f["quem"] == "arthur":
            linhas += [f"**Arthur** · {hora}", "", f["texto"].strip(), ""]
        else:
            linhas += ["**Jarvis**", "", f["texto"].strip(), ""]
    nota_path(c).write_text("\n".join(linhas), encoding="utf-8")
    escrever_indice()


def escrever_indice():
    linhas = ["# Índice de conversas", "", "Todas as conversas com o Jarvis, da mais nova para a mais antiga.", ""]
    dia = None
    for item in listar():
        c = carregar(item["id"])
        if not c or not c.get("falas"):
            continue
        d = local(c["inicio"])
        if d.date() != dia:
            dia = d.date()
            linhas += ["", f"## {d:%d/%m/%Y}"]
        linhas.append(f"- {d:%H:%M} [[{nota_path(c).stem}|{c.get('titulo') or 'Conversa nova'}]] ({item['n']} pedidos)")
    (_notes() / "Índice de conversas.md").write_text("\n".join(linhas) + "\n", encoding="utf-8")


# ------------------------------------------------------------------ título automático
def precisa_titulo(c: dict) -> bool:
    return not c.get("titulo") and any(f["quem"] == "arthur" for f in c.get("falas", []))


def prompt_titulo(c: dict) -> str:
    falas = "\n".join(f"{'Arthur' if f['quem'] == 'arthur' else 'Jarvis'}: {f['texto'][:400]}" for f in c["falas"][:6])
    return ("Dê um título curto (3 a 7 palavras, em português, sem aspas, sem ponto final) que diga do que trata esta conversa "
            "entre o Arthur e o assistente Jarvis. Responda só o título.\n\n" + falas)


# ------------------------------------------------------------------ apps tocados (para conversas importadas)
PROJ_RX = re.compile(r"/Documents/Jarvis/Projetos/([^/\s'\"`]+)/")


def projetos_no_transcript(jsonl: Path, desde: str, ate: str | None, proj_dir: Path) -> list[str]:
    """Apps que o Jarvis criou/editou/rodou entre dois horários de uma sessão."""
    ini = local(desde)
    fim = local(ate) if ate else None
    achados = []
    for line in open(jsonl, encoding="utf-8"):
        try:
            e = json.loads(line)
        except json.JSONDecodeError:
            continue
        if e.get("type") != "assistant" or not e.get("timestamp"):
            continue
        t = local(e["timestamp"])
        if t < ini or (fim and t >= fim):
            continue
        for b in (e.get("message") or {}).get("content") or []:
            if b.get("type") != "tool_use" or b.get("name") not in ("Write", "Edit", "MultiEdit", "Bash"):
                continue
            inp = b.get("input") or {}
            alvo = inp.get("file_path") or inp.get("command") or ""
            for nome in PROJ_RX.findall(alvo + " "):
                if (proj_dir / nome).is_dir():
                    achados.append(nome)
            if b.get("name") == "Bash":
                for nome in re.findall(r"(?:^|&&|;)\s*cd\s+([\w.-]+)", alvo):
                    if (proj_dir / nome).is_dir():
                        achados.append(nome)
    return list(dict.fromkeys(reversed(achados)))[::-1]  # únicos, o mais recente por último
