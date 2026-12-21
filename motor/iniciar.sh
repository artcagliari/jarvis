#!/bin/bash
cd "$(dirname "$0")"
PORT=$(.venv/bin/python -c "import json; print(json.load(open('config.json')).get('port', 8765))")
( sleep 2; open "http://127.0.0.1:$PORT" ) &
echo "JARVIS em http://127.0.0.1:$PORT  (Ctrl+C pra desligar)"
exec .venv/bin/python server.py
