"""Ponte de aprovação: o Claude Code pergunta aqui quando quer rodar algo que não
está liberado, e esta ponte pergunta ao Arthur na tela do Jarvis.

É um servidor MCP mínimo (JSON por linha no stdin/stdout), só com biblioteca padrão.
A ferramenta `aprovar` fica esperando a resposta do Arthur (botão ou voz) e devolve
{"behavior": "allow", "updatedInput": ...} ou {"behavior": "deny", "message": ...}.
"""
import json
import os
import sys
import urllib.request

PORT = int(os.environ.get("JARVIS_PORT", "8765"))
URL = f"http://127.0.0.1:{PORT}/api/aprovacao"

TOOL = {
    "name": "aprovar",
    "description": "Pede ao Arthur aprovação para uma ação que não está liberada.",
    "inputSchema": {
        "type": "object",
        "properties": {
            "tool_name": {"type": "string"},
            "input": {"type": "object"},
            "tool_use_id": {"type": "string"},
        },
        "required": ["tool_name", "input"],
    },
}


def ask_arthur(args: dict) -> dict:
    body = json.dumps({"tool_name": args.get("tool_name", ""), "input": args.get("input") or {}}).encode()
    req = urllib.request.Request(URL, data=body, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=15 * 60) as r:
            ans = json.loads(r.read())
    except Exception as e:  # Jarvis fechado, sem resposta etc.: na dúvida, nega
        return {"behavior": "deny", "message": f"Não consegui perguntar ao Arthur ({e})."}
    if ans.get("allow"):
        return {"behavior": "allow", "updatedInput": args.get("input") or {}}
    return {"behavior": "deny", "message": ans.get("message") or "O Arthur negou. Não tente de novo por outro caminho; pergunte o que ele prefere."}


def reply(id_, result=None, error=None):
    msg = {"jsonrpc": "2.0", "id": id_}
    if error:
        msg["error"] = error
    else:
        msg["result"] = result
    sys.stdout.write(json.dumps(msg) + "\n")
    sys.stdout.flush()


def main():
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except json.JSONDecodeError:
            continue
        method, id_ = req.get("method"), req.get("id")
        if id_ is None:  # notificação
            continue
        if method == "initialize":
            reply(id_, {
                "protocolVersion": req.get("params", {}).get("protocolVersion", "2025-06-18"),
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "jarvis", "version": "1.0"},
            })
        elif method == "tools/list":
            reply(id_, {"tools": [TOOL]})
        elif method == "tools/call":
            p = req.get("params", {})
            if p.get("name") != "aprovar":
                reply(id_, error={"code": -32601, "message": "ferramenta desconhecida"})
                continue
            decision = ask_arthur(p.get("arguments") or {})
            reply(id_, {"content": [{"type": "text", "text": json.dumps(decision)}]})
        elif method == "ping":
            reply(id_, {})
        else:
            reply(id_, error={"code": -32601, "message": "método desconhecido"})


if __name__ == "__main__":
    main()
