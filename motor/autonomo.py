"""Modo autônomo de vídeo: aprova sozinho os comandos de trabalho do Estúdio.

O Jarvis pode rodar sem perguntar comandos de vídeo/arte (ffmpeg, video, npx remotion,
mover/copiar/apagar dentro das pastas de trabalho) desde que TUDO no comando:
  - use só programas da lista abaixo;
  - mexa só em ~/Documents/Jarvis/Marketing, ~/Documents/Jarvis/Remotion,
    ~/Documents/Jarvis/Projetos (a pasta dele) ou /tmp;
  - não mova, apague nem sobrescreva o que é do Arthur (Anexos, Meus arquivos, _modelos);
  - não tenha rede, envio, osascript, python/node soltos, `..` nem crase.
Qualquer coisa fora disso continua indo para o cartão "Pode / Não".
"""
import os
import re
import shlex

HOME = os.path.expanduser("~")
RAIZES = [os.path.join(HOME, "Documents/Jarvis/" + d) for d in ("Marketing", "Remotion", "Projetos")] + ["/tmp", "/private/tmp"]
PROTEGIDAS = ("Anexos", "Meus arquivos", "_modelos")

# programas liberados (só leitura ou trabalho de mídia)
LEITURA = {"ls", "cat", "head", "tail", "wc", "grep", "egrep", "sort", "uniq", "cut", "tr", "awk", "echo", "printf",
           "pwd", "date", "stat", "file", "du", "basename", "dirname", "realpath", "test", "[", "true", "false",
           "sleep", "wait", "pgrep", "which", "ffprobe", "mdfind", "mdls", "jq", "diff", "cmp", "md5", "shasum", "tee", "xargs-no"}
TRABALHO = {"cd", "mkdir", "touch", "cp", "mv", "rm", "rmdir", "ffmpeg", "sips", "video", "sed", "find", "open", "zip", "unzip"}
PALAVRAS = {"for", "in", "do", "done", "if", "then", "else", "elif", "fi", "while", "set", "export", "local", "{", "}", "!"}
OPERADORES = {"&&", "||", ";", "|", "&", "(", ")", ";;"}
REDIR = {">", ">>", "<", "2>", "2>>", "&>", ">|"}

NUNCA = re.compile(r"`|\bsudo\b|://|\bosascript\b|\bwhatsapp\b|\bemail\b|\bmeta\b|\bcurl\b|\bwget\b|\bssh\b|\bscp\b|\bgit\b|\bnpm\b|\bpip\b|\bbrew\b|\bpython|\bnode\b|\bperl\b|\bruby\b|\beval\b|\bsource\b|\bchmod\b|\bchown\b|\bdefaults\b|\bkill")


def _sem_heredoc(cmd: str) -> str:
    """Tira o corpo dos heredocs (é texto para o cat, não comando)."""
    out, linhas, i = [], cmd.split("\n"), 0
    while i < len(linhas):
        l = linhas[i]
        out.append(l)
        m = re.search(r"<<-?\s*['\"]?(\w+)['\"]?", l)
        if m:
            fim = m.group(1)
            i += 1
            while i < len(linhas) and linhas[i].strip() != fim:
                i += 1
        i += 1
    return "\n".join(out)


def _expande(tok: str, vars_: dict) -> str:
    tok = re.sub(r"\$\{?(\w+)\}?", lambda m: vars_.get(m.group(1), HOME if m.group(1) == "HOME" else "\0"), tok)
    if tok.startswith("~"):
        tok = HOME + tok[1:]
    return tok


def _dentro(p: str) -> bool:
    p = os.path.normpath(p)
    return any(p == r or p.startswith(r + "/") for r in RAIZES)


LEGIVEIS = [os.path.join(HOME, d) for d in ("Documents", "Downloads", "Desktop", "Library/Application Support/Jarvis/motor")] + RAIZES


def _legivel(p: str) -> bool:
    p = os.path.normpath(p)
    return any(p == r or p.startswith(r + "/") for r in LEGIVEIS)


PY_MODULOS = {"pathlib", "json", "re", "sys", "textwrap", "math", "difflib", "collections"}
PY_PROIBIDO = re.compile(r"\b(os|subprocess|shutil|socket|urllib|http|requests|ctypes|importlib|pickle|marshal|tempfile|signal|multiprocessing|threading|asyncio)\b|__\w+__|\b(eval|exec|compile|open|getattr|setattr|globals|locals|input|breakpoint)\s*\(|\.(unlink|rmdir|rename|symlink_to|hardlink_to|chmod|touch|mkdir|home|expanduser|glob|rglob|iterdir|walk)\b|\.\./|\\x|\\u")


def _python_seguro(corpo: str) -> tuple[bool, str]:
    """Script python que só lê/edita texto (Path.read_text/write_text, json, re) dentro das pastas de trabalho."""
    if len(corpo) > 40000:
        return False, "script python grande demais"
    for m in re.finditer(r"^\s*(?:from\s+([\w.]+)\s+import|import\s+([\w., ]+))", corpo, re.M):
        mods = [x.strip().split(" ")[0].split(".")[0] for x in (m.group(1) or m.group(2)).split(",")]
        fora = [x for x in mods if x not in PY_MODULOS]
        if fora:
            return False, "python importa " + ", ".join(fora)
    p = PY_PROIBIDO.search(corpo)
    if p:
        return False, "python usa " + p.group(0)
    for m in re.finditer(r"([\"'])((?:/|~/)[^\"'\n]*)\1", corpo):
        e = _expande(m.group(2), {})
        if not _dentro(e):
            return False, f"python mexe fora das pastas de trabalho: {m.group(2)[:60]}"
    return True, ""


def _troca_python(cmd: str) -> tuple[str, str]:
    """Troca `python3 - <<EOF ... EOF` seguro por `pyedit` (o corpo some depois com os heredocs)."""
    linhas, i = cmd.split("\n"), 0
    while i < len(linhas):
        m = re.search(r"\bpython3?(\s+-I)?\s+-(?=\s|$)([^<\n]*)<<-?\s*['\"]?(\w+)['\"]?", linhas[i])
        if m:
            fim, j = m.group(3), i + 1
            while j < len(linhas) and linhas[j].strip() != fim:
                j += 1
            ok, motivo = _python_seguro("\n".join(linhas[i + 1:j]))
            if not ok:
                return cmd, motivo
            linhas[i] = linhas[i][:m.start()] + "pyedit" + m.group(2) + linhas[i][m.end(2):]
            i = j
        i += 1
    return "\n".join(linhas), ""


def avaliar(cmd: str) -> tuple[bool, str]:
    """(True, "") se pode rodar sozinho; senão (False, motivo)."""
    if not cmd or len(cmd) > 40000:
        return False, "vazio ou grande demais"
    cmd, motivo_py = _troca_python(cmd)
    if motivo_py:
        return False, motivo_py
    corpo = _sem_heredoc(cmd)
    if NUNCA.search(corpo):
        return False, "tem algo que sempre pergunta: " + NUNCA.search(corpo).group(0)
    # funções de shell: nome(){ corpo } -> o corpo é conferido como os outros comandos; chamar a função vale
    funcoes = set(re.findall(r"(?:^|[\s;&|])(\w+)\s*\(\)\s*\{", corpo))
    corpo = re.sub(r"(?:^|(?<=[\s;&|]))(\w+)\s*\(\)\s*\{", " ; ", corpo)
    corpo = re.sub(r"(?<=[\s;])\}(?=[\s;]|$)", " ; ", corpo)
    corpo = re.sub(r"\d?>&\d", " ", corpo)
    corpo = re.sub(r"\d?>>?\s*/dev/null", " ", corpo)
    corpo = corpo.replace("$(", " ; ( ").replace("\n", " ; ")
    try:
        lx = shlex.shlex(corpo, posix=True, punctuation_chars=";&|()<>")
        lx.whitespace_split = True
        toks = list(lx)
    except ValueError as e:
        return False, f"não entendi o comando ({e})"
    vars_: dict = {}
    cwd = None  # o shell do Claude guarda a pasta da chamada anterior: só confia num cd absoluto
    seg: list[str] = []
    segs: list[list[str]] = []
    for t in toks:
        if t in OPERADORES or t in ("&&;", ";;"):
            if seg:
                segs.append(seg)
            seg = []
        else:
            seg.append(t)
    if seg:
        segs.append(seg)
    for s in segs:
        # atribuições VAR=valor no começo
        while s and re.match(r"^\w+=", s[0]):
            k, v = s[0].split("=", 1)
            v = _expande(v, vars_)
            if v.startswith("/") and not _legivel(v.split("\0")[0] or "/"):
                return False, f"variável {k} aponta para fora dos documentos"
            vars_[k] = v
            s = s[1:]
        if not s:
            continue
        while s and s[0] in PALAVRAS:
            if s[0] == "for" and len(s) >= 2:
                vars_[s[1]] = "\0"
                s = []
                break
            if s[0] in ("set", "export", "local"):
                s = []
                break
            s = s[1:]
        if not s or s[0] == "in":
            continue
        prog = os.path.basename(s[0])
        args = s[1:]
        if prog == "pyedit":
            if not cwd or not _dentro(cwd):
                return False, "python sem cd para as pastas de trabalho"
            for a in args:
                e = _expande(a, vars_).split("\0")[0]
                if e.startswith("/") and not _dentro(e):
                    return False, f"python recebe caminho de fora: {a}"
            continue
        if prog in funcoes:
            for a in args:
                e = _expande(a, vars_).split("\0")[0]
                if e.startswith("/") and not _legivel(e):
                    return False, f"função usa caminho fora dos documentos: {a}"
            continue
        if prog not in LEITURA and prog not in TRABALHO:
            if prog == "npx" and args and args[0] in ("remotion", "tsc"):
                if args[0] == "remotion" and len(args) > 1 and args[1] not in ("render", "still", "compositions"):
                    return False, "npx remotion " + args[1]
            else:
                return False, f"programa fora da lista: {prog}"
        if prog == "find" and any(a in ("-delete", "-exec", "-execdir", "-ok") for a in args):
            return False, "find que apaga ou executa"
        if prog == "open" and any(a.startswith("-") and a not in ("-R",) for a in args):
            return False, "open com opção"
        if prog == "cd":
            alvo = _expande(args[0], vars_) if args else HOME
            if "\0" in alvo:
                return False, "cd para variável desconhecida"
            if alvo.startswith("/"):
                cwd = os.path.normpath(alvo)
            elif cwd:
                cwd = os.path.normpath(os.path.join(cwd, alvo))
            if cwd and not _legivel(cwd):
                return False, f"cd para fora dos documentos: {args[0] if args else '~'}"
            continue
        sed_i = prog == "sed" and any(a.startswith("-i") for a in args)
        escreve = prog in ("mv", "rm", "rmdir", "cp", "touch", "mkdir", "sips", "zip", "unzip") or sed_i
        if escreve and cwd and not _dentro(cwd):
            return False, "pasta atual fora das pastas de trabalho"
        prox_redir = False
        nao_flag = [x for x in args if not x.startswith("-") and x not in REDIR]
        for a in args:
            if a in REDIR:
                prox_redir = True
                continue
            e = _expande(a, vars_)
            desconhecida = "\0" in e
            if desconhecida:
                e = e.split("\0")[0]
            if prog == "ffmpeg":
                i = args.index(a)
                eh_caminho = i == len(args) - 1 or (i > 0 and args[i - 1] == "-i")
            else:
                eh_caminho = e.startswith("/") or ((escreve and not sed_i) or prox_redir or prog == "open") and not a.startswith("-")
            if not eh_caminho or (not e and not desconhecida):
                prox_redir = False
                continue
            if desconhecida and not e:
                if prog == "ffmpeg" and "-n" not in args and not (args.index(a) > 0 and args[args.index(a) - 1] == "-i"):
                    return False, "ffmpeg sem -n gravando em caminho de variável"
                if prog in ("rm", "rmdir", "mv", "cp", "sips"):
                    return False, "apagar/mover com variável que não sei o valor"
                prox_redir = False
                continue
            if not e.startswith("/") and not cwd:
                if escreve or prox_redir or prog in ("ffmpeg", "open"):
                    if not (prog == "ffmpeg" and args.index(a) > 0 and args[args.index(a) - 1] == "-i"):
                        return False, "caminho relativo sem cd antes (pasta atual desconhecida)"
                prox_redir = False
                continue
            p = os.path.normpath(e if e.startswith("/") else os.path.join(cwd, e))
            saida = prox_redir or (escreve and prog not in ("cp", "zip") ) or (prog in ("cp", "zip") and a == nao_flag[-1]) or (prog == "ffmpeg" and a == args[-1])
            if prog == "ffmpeg" and args.index(a) > 0 and args[args.index(a) - 1] == "-i":
                saida = False
            if prog == "sips" and "--out" in args:
                saida = args.index(a) > args.index("--out")
            if saida:
                if not _dentro(p):
                    return False, f"escreve fora das pastas de trabalho: {a}"
                if any(("/" + x + "/") in (p + "/") for x in PROTEGIDAS):
                    if not (prog == "mkdir" and "/Anexos/" not in p + "/"):
                        return False, f"mexeria em arquivo do Arthur: {a}"
                if prog in ("rm", "rmdir") and not ("/.trabalho/" in p + "/" or "/Remotion/public/" in p + "/" or p.startswith(("/tmp/", "/private/tmp/"))):
                    return False, f"apagar fora de .trabalho: {a}"
            else:
                if prog == "open" and not _dentro(p):
                    return False, f"abre algo fora das pastas de trabalho: {a}"
                if not _legivel(p):
                    return False, f"lê fora dos documentos: {a}"
            prox_redir = False
    return True, ""


if __name__ == "__main__":
    import sys
    print(avaliar(sys.stdin.read()))
