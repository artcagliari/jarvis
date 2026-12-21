#!/bin/bash
# Monta o Jarvis.app e coloca em Aplicativos.
set -e
cd "$(dirname "$0")"
MOTOR="$HOME/Library/Application Support/Jarvis/motor"

echo "→ Instalando o motor em $MOTOR"
mkdir -p "$MOTOR"
rsync -a --delete --exclude projetos --exclude __pycache__ --exclude .sessao ../motor/ "$MOTOR/"

echo "→ Empacotando o app"
npx @electron/packager . Jarvis --platform=darwin --arch=arm64 --icon=icon.icns \
  --app-bundle-id=com.arthur.jarvis --extend-info=extend.plist \
  --ignore='^/(dist|icon\.svg|montar-app\.sh|extend\.plist)' --overwrite --out=dist >/dev/null
codesign --force --deep --sign - -r='designated => identifier "com.arthur.jarvis"' dist/Jarvis-darwin-arm64/Jarvis.app

echo "→ Colocando em Aplicativos"
rm -rf /Applications/Jarvis.app
ditto dist/Jarvis-darwin-arm64/Jarvis.app /Applications/Jarvis.app
echo "Pronto: abra o Jarvis pelo Launchpad ou Spotlight."
