"""Uma vez só: descobre em quais apps cada conversa importada mexeu (pelo horário, nos transcripts).

Uso: python atualizar_projetos.py <pasta dos transcripts> <JARVIS_HOME> [--gravar]
"""
import sys
from pathlib import Path

import conversas as cv


def main(src, home, gravar=False):
    cv.HOME = Path(home)
    cv.VAULT = cv.HOME / "Cofre"
    proj = cv.HOME / "Projetos"
    convs = [cv.carregar(i["id"]) for i in cv.listar()]
    convs = sorted([c for c in convs if c and c.get("sessao")], key=lambda c: c["inicio"])
    for i, c in enumerate(convs):
        arq = Path(src) / f"{c['sessao']}.jsonl"
        if not arq.exists():
            continue
        prox = next((d["inicio"] for d in convs[i + 1:] if d["sessao"] == c["sessao"]), None)
        achados = cv.projetos_no_transcript(arq, c["inicio"], prox, proj)
        print(f"{c['titulo'][:45]:47} → {', '.join(achados) or '(nenhum app)'}")
        if gravar and achados:
            cv.juntar_projetos(c, achados)
            cv.salvar(c)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], "--gravar" in sys.argv)
