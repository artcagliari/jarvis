"""Central de conteúdo do Jarvis: ideias, roteiros, calendário, lives, radar e perfil da marca.

Cada item é um arquivo JSON em Marketing/.central/<coleção>/<id>.json. A tela e a equipe (Claude)
gravam pelo mesmo caminho, `salvar`, então as regras valem para os dois.
"""
import datetime
import json
import os
import re
import shutil
import threading
import uuid
from pathlib import Path

ETAPAS = ("ideia", "roteiro", "gravar", "editar", "agendar", "publicado")
FORMATOS = ("reels", "carrossel", "story", "post", "video", "live")
CANAIS = ("instagram", "tiktok", "youtube", "linkedin", "facebook")
ETAPAS_LIVE = ("ideia", "preparando", "agendada", "feita")
NIVEIS = ("começo", "médio", "avançado")

# listas que a pessoa marca na tela, por formato, quando a equipe não escreveu uma própria
PASSOS = {
    "gravar": ["Celular na vertical, lente limpa e modo avião ligado", "Luz de frente (janela ou luminária), nunca atrás", "Microfone perto da boca e 5 segundos de teste ouvidos no fone",
               "Tela do Mac sem notificações, abas pessoais ou senhas", "Gravar o gancho 3 vezes, de jeitos diferentes", "Gravar cada cena separada, com 1 segundo de sobra antes e depois"],
    "editar": ["Escolher o gancho mais forte e cortar tudo antes da primeira palavra", "Tirar silêncios, repetições e respiros longos", "Colocar legenda grande, fora da área dos botões do app",
               "Mudar algo na tela a cada 3 a 5 segundos (zoom, corte, texto)", "Conferir o volume: voz clara, música bem baixa", "Assistir uma vez sem som e uma vez no celular"],
    "postar": ["Escolher a capa com o título legível em tamanho pequeno", "Colar a legenda e conferir os nomes marcados", "Marcar como conteúdo de IA se mostrar cena ou pessoa realista feita por IA",
               "Publicar ou agendar no horário combinado", "Ficar 20 minutos respondendo os comentários", "Anotar os números depois de 48 horas"],
}

_TXT, _LONGO = 300, 6000
_trava = threading.RLock()


class Erro(ValueError):
    """Pedido inválido: a mensagem vai para a tela ou para a equipe."""


def _t(v, n=_TXT) -> str:
    return str(v if v is not None else "").strip()[:n]


def _lista(v, n=20, tam=_TXT) -> list:
    if isinstance(v, str):
        v = [x for x in re.split(r"[\n,]", v) if x.strip()]
    return [_t(x, tam) for x in (v or []) if _t(x, tam)][:n] if isinstance(v, (list, tuple)) else []


def _um(v, opcoes, nome):
    v = _t(v).lower()
    if v not in opcoes:
        raise Erro(f"{nome} precisa ser um destes: {', '.join(opcoes)}.")
    return v


def _data(v) -> str:
    v = _t(v)
    if not v:
        return ""
    try:
        return datetime.date.fromisoformat(v).isoformat()
    except ValueError:
        raise Erro("data precisa ser AAAA-MM-DD, por exemplo 2026-12-28.")


def _hora(v) -> str:
    v = _t(v)
    if v and not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", v):
        raise Erro("hora precisa ser HH:MM, por exemplo 19:00.")
    return v


def _passos(v) -> list:
    out = []
    for x in v or []:
        t, ok = (x.get("t"), bool(x.get("ok"))) if isinstance(x, dict) else (x, False)
        if _t(t):
            out.append({"t": _t(t), "ok": ok})
    return out[:30]


def _objs(v, campos: dict, n=40) -> list:
    return [{c: _t(x.get(c), tam) for c, tam in campos.items()} for x in (v or []) if isinstance(x, dict)][:n]


def _link(v) -> str:
    v = _t(v, 600)
    return v if re.match(r"https?://", v) else ""


def _fontes(v) -> list:
    return [{"titulo": _t(x.get("titulo")) or _link(x.get("url")), "url": _link(x.get("url"))} for x in (v or []) if isinstance(x, dict) and _link(x.get("url"))][:12]


def _numeros(v) -> dict:
    out = {}
    for k in ("views", "curtidas", "comentarios", "salvos", "compartilhamentos", "seguidores"):
        try:
            if isinstance(v, dict) and str(v.get(k, "")).strip() != "":
                out[k] = max(0, int(float(v[k])))
        except (TypeError, ValueError):
            raise Erro(f"{k} precisa ser um número.")
    return out


CENA = {"tempo": 20, "fala": 900, "tela": 300, "acao": 600}
BLOCO = {"min": 8, "titulo": 120, "fazer": 900, "chat": 500}

CAMPOS = {
    "conteudos": {
        "titulo": _t, "etapa": lambda v: _um(v, ETAPAS, "etapa"), "formato": lambda v: _um(v, FORMATOS, "formato"),
        "canais": lambda v: [_um(x, CANAIS, "canal") for x in _lista(v)], "pilar": _t, "objetivo": _t, "publico": _t,
        "gancho": lambda v: _t(v, 500), "ganchos": lambda v: _lista(v if isinstance(v, list) else [v], 6, 500), "porque": lambda v: _t(v, 1200),
        "esforco": lambda v: _t(v, 60), "duracao": lambda v: _t(v, 40), "cenas": lambda v: _objs(v, CENA),
        "legenda": lambda v: _t(v, 3000), "hashtags": lambda v: _lista(v, 15, 60), "cta": _t, "capa": lambda v: _t(v, 400),
        "data": _data, "hora": _hora, "gravar": _passos, "editar": _passos, "postar": _passos, "arquivos": lambda v: _lista(v, 20, 500),
        "fontes": _fontes, "resultados": _numeros, "link": _link, "notas": lambda v: _t(v, _LONGO), "autor": _t, "projeto": _t,
    },
    "projetos": {
        "titulo": _t, "etapa": lambda v: _um(v, ETAPAS_LIVE, "etapa"), "nivel": lambda v: _um(v, NIVEIS, "nivel"), "resumo": lambda v: _t(v, 1200),
        "porque": lambda v: _t(v, 1200), "ia": lambda v: _t(v, 1200), "chat": lambda v: _t(v, 1200), "stack": lambda v: _lista(v, 12, 80),
        "preparo": _t, "duracao": lambda v: _t(v, 40), "blocos": lambda v: _objs(v, BLOCO), "construir": _passos, "checklist": _passos,
        "clipes": lambda v: _lista(v if isinstance(v, list) else [v], 10, 400), "cuidados": lambda v: _lista(v if isinstance(v, list) else [v], 10, 400),
        "data": _data, "hora": _hora, "fontes": _fontes, "notas": lambda v: _t(v, _LONGO), "autor": _t,
    },
    "radar": {
        "titulo": _t, "url": _link, "plataforma": _t, "formato": _t, "porque": lambda v: _t(v, 1200), "usar": lambda v: _t(v, 1200), "autor": _t,
    },
}
MARCA = {
    "nome": _t, "nicho": lambda v: _t(v, 600), "publico": lambda v: _t(v, 600), "tom": lambda v: _t(v, 600), "objetivo": lambda v: _t(v, 600),
    "pilares": lambda v: _lista(v if isinstance(v, list) else [v], 6, 200), "canais": lambda v: [_um(x, CANAIS, "canal") for x in _lista(v)],
    "aparece": _t, "tempo": _t, "evitar": lambda v: _t(v, 600), "referencias": lambda v: _lista(v if isinstance(v, list) else [v], 12, 300),
    "meta_semana": lambda v: max(1, min(21, int(v))), "a_confirmar": lambda v: _lista(v if isinstance(v, list) else [v], 12, 300),
}
PADRAO = {"conteudos": {"etapa": "ideia", "formato": "reels", "canais": []}, "projetos": {"etapa": "ideia", "nivel": "começo"}, "radar": {}}


class Central:
    def __init__(self, marketing: Path):
        self.dir = marketing / ".central"
        for c in CAMPOS:
            (self.dir / c).mkdir(parents=True, exist_ok=True)

    # ------------------------------------------------ arquivos
    def _arq(self, col: str, id_: str) -> Path:
        if col not in CAMPOS:
            raise Erro("coleção desconhecida.")
        if not re.fullmatch(r"[a-z0-9]{6,20}", id_ or ""):
            raise Erro("id inválido.")
        return self.dir / col / f"{id_}.json"

    @staticmethod
    def _ler(f: Path) -> dict | None:
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
            return d if isinstance(d, dict) else None
        except (OSError, ValueError):
            return None

    @staticmethod
    def _gravar(f: Path, d: dict):
        tmp = f.with_name(f".{f.name}.{uuid.uuid4().hex[:6]}.tmp")
        tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")
        os.replace(tmp, f)

    # ------------------------------------------------ itens
    def listar(self, col: str) -> list:
        if col not in CAMPOS:
            raise Erro("coleção desconhecida.")
        itens = [d for f in (self.dir / col).glob("[!.]*.json") if (d := self._ler(f)) and d.get("id")]
        return sorted(itens, key=lambda x: (x.get("data") or "9999", x.get("hora") or "99", -x.get("criado", 0)))

    def ver(self, col: str, id_: str) -> dict:
        d = self._ler(self._arq(col, id_))
        if not d:
            raise Erro(f"não achei o item {id_}.")
        return d

    def salvar(self, col: str, dados: dict) -> dict:
        """Cria (sem id) ou atualiza só os campos enviados (com id)."""
        if col not in CAMPOS:
            raise Erro("coleção desconhecida.")
        if not isinstance(dados, dict):
            raise Erro("dados inválidos.")
        limpos = {k: CAMPOS[col][k](v) for k, v in dados.items() if k in CAMPOS[col]}
        with _trava:
            agora = datetime.datetime.now().timestamp()
            if dados.get("id"):
                d = self.ver(col, str(dados["id"]))
            else:
                if not limpos.get("titulo"):
                    raise Erro("faltou o título.")
                d = {"id": uuid.uuid4().hex[:10], "criado": agora, **PADRAO[col]}
                if col == "conteudos":
                    d.update({k: _passos(v) for k, v in PASSOS.items()})
            if "titulo" in limpos and not limpos["titulo"]:
                raise Erro("o título não pode ficar vazio.")
            if limpos.get("etapa") == "publicado" and d.get("etapa") != "publicado":
                d["publicado_em"] = agora
            for k, v in limpos.items():  # lista de passos vazia volta para a padrão
                d[k] = _passos(PASSOS[k]) if col == "conteudos" and k in PASSOS and not v else v
            d["mudou"] = agora
            self._gravar(self._arq(col, d["id"]), d)
            return d

    def apagar(self, col: str, id_: str) -> dict:
        with _trava:
            d, f = self.ver(col, id_), self._arq(col, id_)
            lix = self.dir / ".lixeira"
            lix.mkdir(exist_ok=True)
            shutil.move(str(f), str(lix / f"{col}-{id_}.json"))
            return d

    def restaurar(self, col: str, id_: str) -> dict:
        with _trava:
            f, orig = self._arq(col, id_), self.dir / ".lixeira" / f"{col}-{id_}.json"
            if not orig.exists():
                raise Erro("esse item não está mais na lixeira.")
            shutil.move(str(orig), str(f))
            return self.ver(col, id_)

    # ------------------------------------------------ perfil
    def marca(self) -> dict:
        return self._ler(self.dir / "marca.json") or {"meta_semana": 3}

    def salvar_marca(self, dados: dict) -> dict:
        try:
            limpos = {k: MARCA[k](v) for k, v in (dados or {}).items() if k in MARCA}
        except (TypeError, ValueError) as e:
            raise Erro(str(e) if isinstance(e, Erro) else "meta_semana precisa ser um número.")
        with _trava:
            d = {**self.marca(), **limpos, "mudou": datetime.datetime.now().timestamp()}
            self._gravar(self.dir / "marca.json", d)
            return d

    # ------------------------------------------------ números
    def analise(self) -> dict:
        """O que os resultados anotados mostram. Só compara grupos com 2 posts ou mais."""
        pub = [c for c in self.listar("conteudos") if c.get("etapa") == "publicado" and c.get("resultados", {}).get("views")]
        def grupo(chave):
            g: dict = {}
            for c in pub:
                for k in chave(c):
                    if k:
                        g.setdefault(k, []).append(c["resultados"]["views"])
            return sorted(({"nome": k, "posts": len(v), "media": round(sum(v) / len(v))} for k, v in g.items() if len(v) >= 2), key=lambda x: -x["media"])
        return {"posts": len(pub), "horas": grupo(lambda c: [(c.get("hora") or "")[:2] and c["hora"][:2] + "h"]), "formatos": grupo(lambda c: [c.get("formato")]),
                "pilares": grupo(lambda c: [c.get("pilar")]), "canais": grupo(lambda c: c.get("canais", []))}

    def tudo(self) -> dict:
        return {**{c: self.listar(c) for c in CAMPOS}, "marca": self.marca(), "analise": self.analise()}

    # ------------------------------------------------ ferramentas da equipe (MCP)
    def resumo(self, etapa="", de="", ate="") -> list:
        return [{k: c.get(k) for k in ("id", "titulo", "etapa", "formato", "canais", "pilar", "data", "hora", "gancho") if c.get(k)} | {"cenas": len(c.get("cenas", []))}
                for c in self.listar("conteudos")
                if (not etapa or c.get("etapa") == etapa) and (not de or c.get("data", "") >= de) and (not ate or (c.get("data") and c["data"] <= ate))]
