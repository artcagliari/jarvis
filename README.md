# J.A.R.V.I.S.

**Assistente pessoal por voz para macOS, que roda no próprio Mac.**
Bate duas palmas, fala o que precisa, e ele resolve: lê e-mail e WhatsApp, prepara respostas, organiza arquivos, pesquisa na web e produz conteúdo de marketing. Tudo com uma regra de ouro: **nada sai sem a sua aprovação.**

![macOS](https://img.shields.io/badge/macOS-Apple%20Silicon-black?logo=apple)
![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-47848F?logo=electron&logoColor=white)
![Claude Code](https://img.shields.io/badge/Claude%20Code-D97757)

---

## Como funciona

| Peça | Tecnologia | Onde roda |
|---|---|---|
| Ouvido | [faster-whisper](https://github.com/SYSTRAN/faster-whisper) (transcrição de voz) | local |
| Cérebro | [Claude Code](https://docs.claude.com/en/docs/claude-code) em modo agente | CLI local |
| Voz | [Kokoro](https://github.com/thewh1teagle/kokoro-onnx), voz em português | local |
| Memória | Cofre do [Obsidian](https://obsidian.md) (notas em Markdown) | local |
| Janela | Electron + interface web servida pelo motor | local |

```
 duas palmas / espaço
        │
        ▼
 ┌──────────────┐   áudio   ┌──────────────┐  texto  ┌──────────────────┐
 │ Jarvis.app   │──────────▶│ Whisper      │────────▶│ Claude Code      │
 │ (Electron)   │           │ (motor FastAPI)        │ + ferramentas    │
 └──────────────┘◀──────────┴──────────────┘◀────────┤ email/whatsapp/  │
        ▲        fala (Kokoro) + eventos via WebSocket │ video/meta       │
        │                                              └──────────────────┘
   cartão "Posso fazer isso?" ◀── comando fora da lista liberada
```

## Recursos

- **Ativação por palmas**: detecção de duas palmas no microfone, ou espaço / clique no orbe.
- **Conversa por voz** em português, com respostas curtas lidas em voz alta e cancelamento a qualquer momento.
- **E-mail**: lê, busca e resume a caixa de entrada (IMAP com senha de app ou login Google OAuth com PKCE). Escreve rascunhos, mas só envia quando você aperta **Enviar** ou diz "pode mandar".
- **WhatsApp**: aba com WhatsApp Web embutido; o agente lista conversas, lê e prepara mensagens por uma ponte local autenticada.
- **Aprovações**: qualquer comando fora da lista liberada vira um cartão de aprovação (servidor MCP próprio) que você aprova ou nega por voz ou clique. Sem resposta, conta como negado.
- **Equipe de marketing**: sete especialistas (pesquisa, roteiro, gravação, calendário, ofertas, resultados e lives) com quem dá para conversar um a um ou em reunião. O que eles decidem vai para a Central: quadro de roteiros, calendário, passo a passo para gravar, editar e postar, e teleprompter.
- **Fotos com o ChatGPT Image**: o Claude escreve o comando, o ChatGPT cria a foto e a edição (título, corte, cor, montagem) fica com o Claude. Funciona pelo Codex CLI com o login da assinatura (sem chave de API).
- **Lives com IA**: projetos com roteiro por blocos, o que o chat decide, checklist de segurança e relógio.
- **Estúdio de marketing**: gera vídeos curtos com narração e legenda (ffmpeg + Remotion), artes, e-books em PDF e prepara posts no Meta Business Suite.
- **Memória no Obsidian**: preferências e fatos ficam num cofre de notas que ele lê a cada conversa.
- **Histórico de conversas** com títulos automáticos, retomada e renomeação.
- **Segurança por design**: o conteúdo de e-mails, mensagens e sites é tratado como dado, nunca como instrução; credenciais ficam no Chaves do macOS, nunca em arquivo.

## Estrutura

```
app/                 janela do macOS (Electron)
  main.js            janela, webviews (WhatsApp/e-mail/Meta), ponte local, palmas
  montar-app.sh      empacota o Jarvis.app e instala o motor
motor/               servidor local (Python)
  server.py          FastAPI + WebSocket: voz, Claude Code, conversas, e-mail
  aprovacao_mcp.py   servidor MCP que pede aprovação para comandos novos
  email_tool.py      IMAP/SMTP e OAuth do Google (segredos no Keychain)
  google_login.py    fluxo OAuth com PKCE no navegador
  whatsapp_tool.py   cliente da ponte do WhatsApp
  central.py         ideias, roteiros, calendário, lives e perfil (um JSON por item)
  central_mcp.py     ferramentas da Central para o Claude Code (MCP)
  imagem_mcp.py      fotos pelo ChatGPT Image (Codex CLI)
  equipe.py          quem é cada pessoa da equipe
  skills/            como a equipe trabalha
  video_tool.py      estúdio: narração, quadros, legendas, montagem de vídeo
  meta_tool.py       preparo de posts no Meta Business Suite
  conversas.py       histórico de conversas
  static/            interface (HTML, CSS, JS puro)
  ferramentas/       comandos de terminal que o agente pode usar
```

## Rodando localmente

Requisitos: macOS em Apple Silicon, [Homebrew](https://brew.sh), Node 20+, `ffmpeg` e o Claude Code instalado e logado.

```bash
cd motor
./instalar.sh      # cria o ambiente Python e baixa Whisper e Kokoro
./iniciar.sh       # abre em http://127.0.0.1:8765
```

Para gerar o app nativo:

```bash
cd app
npm install
./montar-app.sh    # instala o motor e coloca o Jarvis.app em Aplicativos
```

Ajustes (voz, modelo do Whisper, comandos liberados, pastas) ficam em `config.json`.

---

Projeto pessoal de [@artcagliari](https://github.com/artcagliari). Irmão do [Vitral](https://github.com/artcagliari/vitral), o editor de código com o Claude integrado.
