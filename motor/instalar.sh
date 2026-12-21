#!/bin/bash
# Instala o JARVIS: Python, Whisper (ouvido) e Kokoro (voz). Tudo local e grátis.
set -e
cd "$(dirname "$0")"

if ! command -v uv >/dev/null; then
  echo "Instalando o uv (gerenciador de Python)…"
  brew install uv
fi

echo "→ Criando o ambiente Python…"
uv venv --python 3.12 .venv
uv pip install --python .venv/bin/python -r requirements.txt

echo "→ Baixando a voz Kokoro (~120 MB)…"
mkdir -p models
BASE_URL="https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
[ -f models/kokoro-v1.0.int8.onnx ] || curl -L --fail -o models/kokoro-v1.0.int8.onnx "$BASE_URL/kokoro-v1.0.int8.onnx"
[ -f models/voices-v1.0.bin ] || curl -L --fail -o models/voices-v1.0.bin "$BASE_URL/voices-v1.0.bin"

echo "→ Baixando o Whisper (~480 MB, só na primeira vez)…"
.venv/bin/python -c "import json; from faster_whisper import WhisperModel; WhisperModel(json.load(open('config.json'))['whisper_model'], device='cpu', compute_type='int8')"

echo
echo "Pronto! Agora rode:  ./iniciar.sh"
