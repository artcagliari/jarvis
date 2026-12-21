// Jarvis.app — janela nativa que liga o motor (servidor Python) e mostra a interface.
const { app, BrowserWindow, session, systemPreferences, shell, dialog, clipboard } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const ENGINE = path.join(os.homedir(), 'Library/Application Support/Jarvis/motor');
const LOG = path.join(os.homedir(), 'Library/Logs/Jarvis.log');
const PORT = 8765;
const URL = `http://127.0.0.1:${PORT}/`;

let server = null;
const note = (t) => { try { fs.appendFileSync(LOG, `[app ${new Date().toLocaleString('pt-BR')}] ${t}\n`); } catch {} };
let win = null;

// ---- modo ferramenta: Jarvis --ler-site <url>  (usado pelo cérebro pra ler sites feitos em JavaScript)
const LER = process.argv.indexOf('--ler-site');
if (LER > -1) {
  const url = process.argv[LER + 1];
  app.setPath('userData', path.join(os.tmpdir(), `jarvis-ler-site-${process.pid}`));
  if (app.dock) app.dock.hide();
  const done = (txt, code = 0) => process.stdout.write(txt + '\n', () => app.exit(code));
  app.whenReady().then(async () => {
    const w = new BrowserWindow({ show: false, width: 1280, height: 900 });
    const guard = setTimeout(() => done('(o site demorou demais pra responder)', 1), 30000);
    try { await w.loadURL(url); } catch (e) { /* SPA às vezes reclama, segue */ }
    await new Promise((r) => setTimeout(r, 3500)); // espera o JavaScript montar a página
    try {
      const out = await w.webContents.executeJavaScript(`(() => {
        const links = [...document.querySelectorAll('a[href]')].slice(0, 100)
          .map(a => '- ' + (a.innerText.trim().replace(/\\s+/g, ' ') || '(sem texto)') + ' -> ' + a.href).join('\\n');
        return '# ' + document.title + '\\n' + location.href + '\\n\\n' + document.body.innerText + '\\n\\n## Links\\n' + links;
      })()`);
      clearTimeout(guard);
      done(out);
    } catch (e) { clearTimeout(guard); done('(não consegui ler: ' + e.message + ')', 1); }
  });
} else {
  main();
}

function main() {

// ---------------------------------------------------------------- WhatsApp dentro do Jarvis
// A aba WhatsApp é um <webview> com sessão própria (persist:whatsapp): você entra uma vez pelo QR code.
// O cérebro lê e manda mensagens pela ferramenta "whatsapp", que fala com esta ponte local
// (só 127.0.0.1 e com uma senha guardada num arquivo que só o Arthur lê).
const crypto = require('crypto');
const WA_PORT = 8767;
const WA_TOKEN_FILE = path.join(os.homedir(), 'Library/Application Support/Jarvis/whatsapp.token');
const CHROME_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
let waWC = null;
// Aba Instagram/Facebook: o Meta Business Suite (agendador oficial e grátis). Só domínios da Meta ficam ali dentro.
const META = /^https:\/\/([a-z0-9-]+\.)*(facebook\.com|fb\.com|instagram\.com|fbcdn\.net|facebook\.net|meta\.com|messenger\.com|accountscenter\.facebook\.com)(\/|$)/i;
const META_HOME = 'https://business.facebook.com/latest/home';
const META_COMPOSER = 'https://business.facebook.com/latest/composer/';
const MKT_DIR = path.join(os.homedir(), 'Documents/Jarvis/Marketing');
let metaWC = null;

function setupWhatsAppSession() {
  const ok = (p) => ['notifications', 'clipboard-sanitized-write', 'fullscreen'].includes(p);
  for (const part of ['persist:whatsapp', 'persist:email', 'persist:meta']) {
    const s = session.fromPartition(part);
    s.setUserAgent(CHROME_UA);
    s.setPermissionRequestHandler((_wc, perm, cb) => cb(ok(perm)));
    s.setPermissionCheckHandler((_wc, perm) => ok(perm));
  }
}

app.on('web-contents-created', (_e, wc) => {
  if (wc.getType() !== 'webview') return;
  // na aba E-mail, login e páginas do próprio provedor abrem ali dentro; o resto (links de e-mails) vai pro navegador
  const PROVEDOR = /^https:\/\/([a-z0-9-]+\.)*(google\.com|gmail\.com|youtube\.com|live\.com|microsoft\.com|microsoftonline\.com|office\.com|outlook\.com|apple\.com|icloud\.com|yahoo\.com)(\/|$)/i;
  const isMeta = wc.session === session.fromPartition('persist:meta');
  wc.setWindowOpenHandler(({ url }) => {
    if (wc.session === session.fromPartition('persist:email') && PROVEDOR.test(url)) { wc.loadURL(url); return { action: 'deny' }; }
    if (isMeta && META.test(url)) { wc.loadURL(url); return { action: 'deny' }; }
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // a aba WhatsApp só fica no WhatsApp; a de e-mail pode passar pelas telas de login (só https)
  wc.on('will-navigate', (ev, url) => {
    const isWA = wc.session === session.fromPartition('persist:whatsapp');
    if (isWA ? !/^https:\/\/web\.whatsapp\.com\//.test(url) : isMeta ? !META.test(url) : !/^https:/.test(url)) { ev.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); }
  });
  wc.on('did-navigate', (_ev, url) => { if (/web\.whatsapp\.com/.test(url)) waWC = wc; });
  if (isMeta) metaWC = wc;
  wc.on('destroyed', () => { if (waWC === wc) waWC = null; if (metaWC === wc) metaWC = null; });
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const js = (code) => waWC.executeJavaScript(code, true);
const norm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f\ufe0f\u200d]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
// grafia solta: a voz escreve "Arthur" e o contato é "Artur" (th/t, ph/f, y/i, letras dobradas)
const loose = (t) => norm(t).replace(/th/g, 't').replace(/ph/g, 'f').replace(/y/g, 'i').replace(/(.)\1+/g, '$1').replace(/\s+/g, ' ');
const variantes = (nome) => [...new Set([nome, loose(nome)])];

async function waState() {
  if (!waWC || waWC.isDestroyed()) return 'fechado';
  return js(`document.querySelector('#pane-side') ? 'pronto' : (document.querySelector('canvas[aria-label], [data-ref]') ? 'qr' : 'carregando')`);
}

async function click(x, y, wc = waWC) {
  wc.sendInputEvent({ type: 'mouseMove', x, y });
  wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
  wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
}
async function key(keyCode, modifiers = []) {
  waWC.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
  if (keyCode.length === 1) waWC.sendInputEvent({ type: 'char', keyCode, modifiers });
  waWC.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
}

// texto de um elemento contando os emojis (o WhatsApp desenha emoji como <img alt="❤️">)
const TXT_FN = `const TXT = (el) => { let t = ''; const w = (n) => { for (const c of n.childNodes) { if (c.nodeType === 3) t += c.nodeValue; else if (c.tagName === 'IMG') t += c.getAttribute('alt') || ''; else if (c.nodeType === 1) w(c); } }; w(el); return t.replace(/\\s+/g, ' ').trim(); };`;
const LIST_JS = `(() => { ${TXT_FN}
  const side = document.querySelector('#pane-side'); if (!side) return null;
  const seen = new Set(), out = [];
  for (const r of side.querySelectorAll('[role="listitem"], [role="row"]')) {
    const spans = [...r.querySelectorAll('span[title]')];
    const nome = spans[0] && (TXT(spans[0]) || spans[0].getAttribute('title')); if (!nome || seen.has(nome)) continue; seen.add(nome);
    const fixada = !!r.querySelector('[data-icon*="pin" i], [aria-label*="fixad" i], [aria-label*="pinned" i]');
    const ul = [...r.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')).find((a) => /unread|não lida|nao lida|não lidas/i.test(a)) || '';
    const n = ul.match(/\\d+/);
    const rc = spans[0].getBoundingClientRect();
    out.push({ nome, fixada, ultima: (spans[1] && spans[1].getAttribute('title')) || '', naoLidas: ul ? (n ? +n[0] : 1) : 0, x: rc.left + 10, y: rc.top + rc.height / 2 });
  }
  return out;
})()`;

async function conversas() { return (await js(LIST_JS)) || []; }

// caixa de busca: o WhatsApp muda essa parte de tempos em tempos, então tenta vários jeitos
const SEARCH_JS = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 30 && r.height > 8; };
  const inMain = (e) => !!e.closest('#main, footer');
  const sels = ['#side [contenteditable="true"]', '#side input[type="text"]', '#side input:not([type])', '#side [role="textbox"]',
    'input[aria-label*="esquis" i]', 'input[aria-label*="earch" i]', '[contenteditable="true"][aria-label*="esquis" i]', '[contenteditable="true"][aria-label*="earch" i]',
    'input[placeholder*="esquis" i]', 'input[placeholder*="earch" i]', '[contenteditable="true"][data-tab="3"]'];
  for (const s of sels) for (const e of document.querySelectorAll(s)) {
    if (!vis(e) || inMain(e)) continue;
    const r = e.getBoundingClientRect();
    return { x: r.left + Math.min(30, r.width / 2), y: r.top + r.height / 2, txt: ('value' in e ? e.value : e.innerText || '').trim(), sel: s };
  }
  return null;
})()`;
async function buscar(nome) {
  const box = await js(SEARCH_JS);
  if (!box) throw new Error('Não achei a busca do WhatsApp.');
  await click(box.x, box.y); await sleep(250);
  if (box.txt) { await key('a', ['meta']); await key('Backspace'); await sleep(150); }
  waWC.insertText(nome);
  // espera os resultados da busca aparecerem (até ~5 s), em vez de um tempo fixo
  for (let i = 0; i < 20; i++) {
    await sleep(250);
    if (await js(`!!document.querySelector('#pane-side [aria-label*="esultados" i] [role="row"], #pane-side [aria-label*="esults" i] [role="row"]')`)) break;
  }
  await sleep(500);
}
async function limparBusca() {
  const box = await js(SEARCH_JS);
  if (box && box.txt) { await click(box.x, box.y); await sleep(120); await key('a', ['meta']); await key('Backspace'); await sleep(300); }
  await key('Escape');
}
// diagnóstico: só a ESTRUTURA da página (sem nomes nem mensagens), para consertar seletores
const DIAG_JS = `(() => {
  const d = (e) => ({ tag: e.tagName.toLowerCase(), role: e.getAttribute('role'), type: e.getAttribute('type'), ce: e.getAttribute('contenteditable'),
    aria: e.getAttribute('aria-label'), ph: e.getAttribute('placeholder'), dataTab: e.getAttribute('data-tab'), noSide: !!e.closest('#side'), noMain: !!e.closest('#main') });
  const side = document.querySelector('#pane-side');
  const row = side && side.querySelector('[role="listitem"], [role="row"]');
  return {
    temSide: !!document.querySelector('#side'), temPaneSide: !!side,
    campos: [...document.querySelectorAll('input, [contenteditable="true"], [role="textbox"], [role="searchbox"]')].slice(0, 12).map(d),
    linhas: side ? { listitem: side.querySelectorAll('[role="listitem"]').length, row: side.querySelectorAll('[role="row"]').length, gridcell: side.querySelectorAll('[role="gridcell"]').length } : null,
    primeiraLinha: row ? { spanTitle: row.querySelectorAll('span[title]').length, dirAuto: row.querySelectorAll('[dir="auto"]').length, ariaLabels: [...row.querySelectorAll('[aria-label]')].length } : null,
  };
})()`;

// abre a conversa: primeiro na lista visível, senão pela busca do WhatsApp
async function abrir(nome, exato) {
  const want = loose(nome);
  const match = (l) => {
    const eq = l.filter((c) => loose(c.nome) === want);
    if (eq.length) return eq;
    return exato ? [] : l.filter((c) => loose(c.nome).includes(want));
  };
  let hits = match(await conversas());
  for (const v of variantes(nome)) {
    if (hits.length) break;
    await buscar(v);
    hits = match(await conversas());
  }
  if (!hits.length) throw new Error(`Não achei a conversa "${nome}".`);
  if (hits.length > 1 && !hits.every((h) => h.nome === hits[0].nome)) {
    const e = new Error(`Mais de uma conversa parecida com "${nome}": ${hits.slice(0, 6).map((h) => h.nome).join(', ')}. Diga o nome exato.`); e.opcoes = hits.map((h) => h.nome); throw e;
  }
  await click(hits[0].x, hits[0].y); await sleep(1300);
  const head = await aberta();
  if (norm(head) !== norm(hits[0].nome)) throw new Error(`Abri "${head || '?'}" em vez de "${hits[0].nome}". Tente de novo.`);
  return hits[0].nome;
}

// nome da conversa aberta agora (com emoji)
async function aberta() {
  return js(`(() => { ${TXT_FN} const h = document.querySelector('#main header span[title], #main header [dir="auto"]'); return h ? (TXT(h) || h.getAttribute('title') || '') : ''; })()`);
}

async function ler(nome, n) {
  const quem = await abrir(nome, false);
  const msgs = await js(`(() => [...document.querySelectorAll('#main [data-pre-plain-text]')].slice(-${Math.max(1, Math.min(n, 80))}).map((el) => ({
    de: el.closest('.message-out') ? 'Arthur' : null,
    meta: el.getAttribute('data-pre-plain-text'),
    texto: (el.querySelector('.selectable-text') || el).innerText.trim(),
  })))()`);
  return { conversa: quem, mensagens: msgs.map((m) => { const mm = /^\[([^\]]+)\]\s*([^:]*):/.exec(m.meta || ''); return { quando: mm ? mm[1] : '', de: m.de || (mm ? mm[2].trim() : ''), texto: m.texto }; }) };
}

async function enviar(nome, texto) {
  if (!texto || !texto.trim()) throw new Error('Mensagem vazia.');
  const quem = await abrir(nome, true);
  const box = await js(`(() => { const b = document.querySelector('#main footer div[contenteditable="true"]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + 20, y: r.top + r.height / 2, txt: b.innerText.trim() }; })()`);
  if (!box) throw new Error('Não achei o campo de mensagem.');
  if (box.txt) throw new Error('Já tem um texto escrito nessa conversa; não mandei nada para não misturar.');
  await click(box.x, box.y); await sleep(200);
  const linhas = texto.replace(/\r/g, '').split('\n');
  for (let i = 0; i < linhas.length; i++) { if (i) await key('Enter', ['shift']); if (linhas[i]) waWC.insertText(linhas[i]); }
  await sleep(300);
  await key('Enter'); await sleep(900);
  const left = await js(`(() => { const b = document.querySelector('#main footer div[contenteditable="true"]'); return b ? b.innerText.trim() : ''; })()`);
  if (left) throw new Error('O texto ficou no campo e não foi enviado.');
  return { conversa: quem, enviado: true };
}

// ---------------------------------------------------------------- Meta Business Suite
const mjs = (code) => metaWC.executeJavaScript(code, true);
async function metaState() {
  if (!metaWC || metaWC.isDestroyed()) return 'fechado';
  const url = metaWC.getURL();
  if (/login|checkpoint|two_step|recover/i.test(url) || !/business\.facebook\.com/.test(url)) return /business\.facebook\.com/.test(url) ? 'login' : (/facebook\.com|instagram\.com/.test(url) ? 'login' : 'carregando');
  const temLogin = await mjs(`!!document.querySelector('input[name="email"], input[name="pass"], form[action*="login"]')`).catch(() => false);
  return temLogin ? 'login' : 'pronto';
}
// prepara um post no criador do Business Suite: abre o criador, escreve a legenda e anexa as mídias.
// NUNCA clica em Publicar/Agendar: quem confirma é o Arthur, na tela.
async function metaPreparar(texto, arquivos) {
  const files = [];
  for (const f of arquivos) {
    const real = fs.realpathSync(path.resolve(String(f).replace(/^~(?=\/)/, os.homedir())));
    if (!real.startsWith(fs.realpathSync(MKT_DIR) + path.sep)) throw new Error(`Só anexo arquivos de Documentos/Jarvis/Marketing (recebi ${f}).`);
    if (!/\.(jpe?g|png|webp|gif|mp4|mov|m4v)$/i.test(real)) throw new Error(`Formato não aceito: ${path.basename(real)} (use jpg, png, webp, mp4 ou mov).`);
    files.push(real);
  }
  if (texto) clipboard.writeText(texto); // reserva: se não der para digitar, é só colar com ⌘V
  await metaWC.loadURL(META_COMPOSER).catch(() => {});
  let ed = null;
  for (let i = 0; i < 40 && !ed; i++) {
    await sleep(500);
    ed = await mjs(`(() => { const e = [...document.querySelectorAll('[contenteditable="true"][role="textbox"], div[contenteditable="true"]')].find((x) => { const r = x.getBoundingClientRect(); return r.width > 150 && r.height > 20; }); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + 20, y: r.top + 12 }; })()`).catch(() => null);
  }
  const feito = { legenda: 'copiada (cole com ⌘V)', midias: files.length ? 'não anexadas' : 'nenhuma' };
  if (ed && texto) {
    metaWC.focus(); await click(ed.x, ed.y, metaWC); await sleep(300);
    metaWC.insertText(texto); await sleep(500);
    const ok = await mjs(`[...document.querySelectorAll('[contenteditable="true"]')].some((e) => e.innerText.includes(${JSON.stringify(texto.slice(0, 30))}))`).catch(() => false);
    if (ok) feito.legenda = 'escrita no post';
  }
  if (files.length) {
    const dbg = metaWC.debugger;
    try {
      if (!dbg.isAttached()) dbg.attach('1.3');
      const { root } = await dbg.sendCommand('DOM.getDocument', { depth: -1, pierce: true });
      const { nodeIds } = await dbg.sendCommand('DOM.querySelectorAll', { nodeId: root.nodeId, selector: 'input[type="file"]' });
      let alvo = null;
      for (const id of nodeIds) {
        const { attributes = [] } = await dbg.sendCommand('DOM.getAttributes', { nodeId: id });
        const acc = (attributes[attributes.indexOf('accept') + 1] || '');
        if (attributes.includes('accept') ? /image|video/.test(acc) : !alvo) alvo = id;
        if (/image/.test(acc) && /video/.test(acc)) { alvo = id; break; }
      }
      if (alvo) { await dbg.sendCommand('DOM.setFileInputFiles', { nodeId: alvo, files }); feito.midias = `${files.length} anexada(s)`; }
    } catch (e) { feito.midias = 'não anexadas (' + e.message + ')'; }
    finally { try { dbg.detach(); } catch { /* ok */ } }
  }
  return feito;
}

// ---------------------------------------------------------------- Render: HTML da pasta Marketing -> PNG ou PDF
// Usado para artes, quadros de vídeo, capa e e-book. Janela invisível, sem Node, só arquivos da pasta Marketing.
let renderBusy = Promise.resolve();
function dentroMkt(f) {
  const real = fs.realpathSync(path.resolve(String(f).replace(/^~(?=\/)/, os.homedir())));
  if (!real.startsWith(fs.realpathSync(MKT_DIR) + path.sep)) throw new Error(`Só uso arquivos de Documentos/Jarvis/Marketing (recebi ${f}).`);
  return real;
}
function saidaMkt(f) {
  const out = path.resolve(String(f).replace(/^~(?=\/)/, os.homedir()));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  if (!fs.realpathSync(path.dirname(out)).startsWith(fs.realpathSync(MKT_DIR))) throw new Error('A saída precisa ficar em Documentos/Jarvis/Marketing.');
  return out;
}
async function renderizar({ html, saida, tipo = 'png', largura = 1080, altura = 1920, transparente = false }) {
  const src = dentroMkt(html), out = saidaMkt(saida);
  const w = new BrowserWindow({
    show: false, width: +largura, height: +altura, useContentSize: true, transparent: !!transparente, frame: false,
    backgroundColor: transparente ? '#00000000' : '#ffffff',
    webPreferences: { offscreen: tipo === 'png', sandbox: true, nodeIntegration: false, contextIsolation: true, deviceScaleFactor: 1 },
  });
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', (ev) => ev.preventDefault());
  try {
    if (tipo === 'png') w.webContents.setFrameRate(30);
    await w.loadFile(src);
    await w.webContents.executeJavaScript('document.fonts ? document.fonts.ready.then(() => true) : true', true).catch(() => {});
    await sleep(tipo === 'png' ? 700 : 400);
    if (tipo === 'pdf') {
      const pdf = await w.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, margins: { marginType: 'none' } });
      fs.writeFileSync(out, pdf);
    } else {
      const img = await w.webContents.capturePage({ x: 0, y: 0, width: +largura, height: +altura });
      const s = img.getSize();
      fs.writeFileSync(out, (s.width !== +largura ? img.resize({ width: +largura, height: +altura }) : img).toPNG());
    }
    return { ok: true, saida: out };
  } finally { w.destroy(); }
}

function startWhatsAppBridge() {
  let token;
  try { token = fs.readFileSync(WA_TOKEN_FILE, 'utf8').trim(); } catch { /* novo */ }
  if (!token) { token = crypto.randomBytes(24).toString('hex'); fs.writeFileSync(WA_TOKEN_FILE, token, { mode: 0o600 }); }
  fs.chmodSync(WA_TOKEN_FILE, 0o600);
  let busy = Promise.resolve();
  http.createServer((req, res) => {
    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); };
    if (req.headers['x-jarvis-token'] !== token || req.headers.origin) return send(403, { erro: 'sem permissão' });
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 1e5) req.destroy(); });
    req.on('end', () => {
      busy = busy.then(async () => {
        try {
          const u = new globalThis.URL(req.url, 'http://x'); const b = body ? JSON.parse(body) : {};
          if (u.pathname === '/render' && req.method === 'POST') { const r = renderBusy.then(() => renderizar(b)); renderBusy = r.catch(() => {}); return send(200, await r); }
          if (u.pathname.startsWith('/meta/')) {
            const ms = await metaState();
            if (u.pathname === '/meta/status') return send(200, { estado: ms, url: metaWC && !metaWC.isDestroyed() ? metaWC.getURL().split('?')[0] : '' });
            if (ms === 'fechado') return send(409, { erro: 'A aba Instagram do Jarvis ainda não foi aberta: o Arthur precisa clicar nela uma vez.' });
            const publico = u.pathname === '/meta/ler' || (u.pathname === '/meta/abrir' && u.searchParams.get('onde') === 'biblioteca');
            if (ms === 'login' && !publico) return send(409, { erro: 'O Meta Business Suite está pedindo login: o Arthur precisa entrar na aba Instagram do Jarvis.' });
            if (u.pathname === '/meta/abrir') {
              const onde = u.searchParams.get('onde'), q = u.searchParams.get('q') || '';
              const alvo = onde === 'criar' ? META_COMPOSER : onde === 'biblioteca'
                ? `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=BR&media_type=all&search_type=keyword_unordered&q=${encodeURIComponent(q)}` : META_HOME;
              await metaWC.loadURL(alvo).catch(() => {}); await sleep(onde === 'biblioteca' ? 5000 : 0); return send(200, { ok: true });
            }
            if (u.pathname === '/meta/ler') {
              // só leitura: o texto visível da página aberta (ex.: anúncios da Biblioteca de Anúncios)
              for (let i = 0; i < 3; i++) { await mjs('window.scrollBy(0, document.body.scrollHeight)').catch(() => {}); await sleep(1500); }
              const t = await mjs('document.body.innerText').catch(() => '');
              return send(200, { url: metaWC.getURL().split('#')[0], texto: String(t).slice(0, 25000) });
            }
            if (u.pathname === '/meta/preparar' && req.method === 'POST') return send(200, await metaPreparar(String(b.texto || ''), Array.isArray(b.arquivos) ? b.arquivos : []));
            return send(404, { erro: 'comando desconhecido' });
          }
          const st = await waState();
          if (u.pathname === '/status') return send(200, { estado: st });
          if (st !== 'pronto') return send(409, { erro: st === 'qr' ? 'O WhatsApp está pedindo o QR code: o Arthur precisa escanear na aba WhatsApp do Jarvis.' : st === 'fechado' ? 'A aba WhatsApp do Jarvis não está aberta.' : 'O WhatsApp ainda está carregando.' });
          if (u.pathname === '/conversas') { const l = await conversas(); const so = u.searchParams.get('naoLidas') === '1'; return send(200, l.filter((c) => !so || c.naoLidas).slice(0, +(u.searchParams.get('n') || 25)).map(({ nome, fixada, ultima, naoLidas }) => ({ nome, fixada, ultima, naoLidas }))); }
          if (u.pathname === '/aberta') return send(200, { nome: await aberta() });
          if (u.pathname === '/diag') {
            const termo = u.searchParams.get('busca');
            if (termo) await buscar(termo);
            const dg = await js(DIAG_JS); const sb = await js(SEARCH_JS); dg.busca = sb ? sb.sel : 'não achou';
            // onde estão as linhas agora (só contagens, sem nomes)
            dg.ondeLinhas = await js(`(() => { const m = {}; for (const r of document.querySelectorAll('[role="row"], [role="listitem"], [role="option"]')) { if (r.closest('#main')) continue; const a = r.parentElement && r.parentElement.closest('[id], [aria-label]'); const k = r.getAttribute('role') + ' em ' + (a ? (a.id ? '#' + a.id : '[aria-label=' + a.getAttribute('aria-label') + ']') : '?') + (r.closest('#pane-side') ? ' (dentro do #pane-side)' : '') + ' titulo:' + (r.querySelector('span[title]') ? 's' : 'n'); m[k] = (m[k] || 0) + 1; } return m; })()`);
            if (termo) await limparBusca();
            return send(200, dg);
          }
          if (u.pathname === '/achar') {
            const nome = u.searchParams.get('nome') || '', want = loose(nome);
            // sempre passa pela busca do WhatsApp: a lista da tela mostra só as recentes e esconderia um xará
            const vistos = new Map();
            const junta = (l) => l.filter((c) => loose(c.nome).includes(want)).forEach((c) => { const k = norm(c.nome); if (!vistos.has(k) || c.fixada) vistos.set(k, c); });
            junta(await conversas());
            for (const v of variantes(nome)) { await buscar(v); junta(await conversas()); }
            await limparBusca();
            const l = [...vistos.values()];
            return send(200, l.slice(0, 10).map((c) => ({ nome: c.nome, fixada: c.fixada })));
          }
          if (u.pathname === '/ler') return send(200, await ler(u.searchParams.get('nome') || '', +(u.searchParams.get('n') || 30)));
          if (u.pathname === '/enviar' && req.method === 'POST') return send(200, await enviar(String(b.nome || ''), String(b.texto || '')));
          send(404, { erro: 'não existe' });
        } catch (e) { send(400, { erro: e.message, opcoes: e.opcoes }); }
      });
    });
  }).listen(WA_PORT, '127.0.0.1').on('error', (e) => note('ponte do WhatsApp: ' + e.message));
}

if (!app.requestSingleInstanceLock()) { app.quit(); return; }
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

function ping() {
  return new Promise((ok) => {
    http.get(URL + 'api/config', (r) => { r.resume(); ok(true); }).on('error', () => ok(false));
  });
}

async function startServer() {
  if (await ping()) return; // já está rodando
  const py = path.join(ENGINE, '.venv/bin/python');
  if (!fs.existsSync(py)) {
    dialog.showErrorBox('Jarvis', `Não achei o motor do Jarvis em:\n${ENGINE}\n\nRode o montar-app.sh de novo.`);
    app.quit();
    return;
  }
  const env = {
    ...process.env,
    PYTHONUNBUFFERED: '1',
    // apps abertos pelo Finder vêm com PATH curto: dá acesso a node, npm, brew etc.
    PATH: ['/opt/homebrew/bin', '/usr/local/bin', path.join(os.homedir(), '.local/bin'), '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':'),
  };
  const log = fs.openSync(LOG, 'a');
  server = spawn(py, ['server.py'], { cwd: ENGINE, env, stdio: ['ignore', log, log] });
  server.on('exit', () => { server = null; });
}

async function waitReady(ms = 60000) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    if (await ping()) return true;
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

const LOADING = `data:text/html;charset=utf-8,${encodeURIComponent(`
<body style="margin:0;height:100vh;display:grid;place-items:center;background:radial-gradient(600px 400px at 50% 45%,#0c2338,#02050a);font-family:-apple-system;color:#3fd6ff;-webkit-app-region:drag">
<div style="text-align:center"><div style="font-size:48px;letter-spacing:12px;font-weight:200;text-shadow:0 0 24px rgba(63,214,255,.55)">J.A.R.V.I.S.</div>
<div style="color:#6f86a3;margin-top:14px;letter-spacing:2px">ligando os sistemas…</div></div></body>`)}`;

async function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 900, minHeight: 600,
    backgroundColor: '#04070d',
    titleBarStyle: 'hiddenInset',
    title: 'Jarvis',
    webPreferences: { autoplayPolicy: 'no-user-gesture-required', webviewTag: true, plugins: true },
  });
  win.webContents.on('will-attach-webview', (ev, prefs, params) => {
    const wa = params.partition === 'persist:whatsapp' && /^https:\/\/web\.whatsapp\.com\//.test(params.src);
    const mail = params.partition === 'persist:email' && /^https:\/\//.test(params.src);
    const meta = params.partition === 'persist:meta' && META.test(params.src);
    if (!wa && !mail && !meta) return ev.preventDefault();
    delete prefs.preload; prefs.nodeIntegration = false; prefs.contextIsolation = true;
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|x-apple\.systempreferences):/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.loadURL(LOADING);
  if (await waitReady()) win.loadURL(URL);
  else dialog.showErrorBox('Jarvis', `O motor não ligou. Veja o log em:\n${LOG}`);
}

app.whenReady().then(async () => {
  const allow = (p) => ['media', 'microphone', 'audioCapture', 'speaker-selection'].includes(p);
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(allow(perm)));
  session.defaultSession.setPermissionCheckHandler((_wc, perm) => allow(perm));
  await session.defaultSession.clearCache().catch(() => {}); // sempre a interface mais nova
  setupWhatsAppSession();
  startWhatsAppBridge();
  await startServer();
  createWindow();
  // pede o microfone (o aviso do Mac aparece por cima) e anota a resposta no log
  const before = systemPreferences.getMediaAccessStatus('microphone');
  note(`microfone antes: ${before}`);
  if (before !== 'granted') {
    const ok = await systemPreferences.askForMediaAccess('microphone').catch((e) => `erro ${e}`);
    note(`microfone depois do pedido: ${ok} / ${systemPreferences.getMediaAccessStatus('microphone')}`);
    if (ok === true && win) win.reload();
  }
});

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { if (server) server.kill(); });
app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
}
