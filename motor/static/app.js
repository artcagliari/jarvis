// Jarvis — interface
const $ = (s) => document.querySelector(s);
const S = {
  state: 'sleeping', cfg: {}, ws: null,
  ctx: null, mic: null, micAn: null, outAn: null,
  level: 0, noise: 0.01, rmsHist: [],
  rec: null, vad: null,
  turn: null, liveNote: null, pendingNotes: [],
  project: null, audio: null, unseen: 0, mode: 'hoje', agente: null,
  draft: null, tabs: [], file: null,
};
const STATUS = {
  sleeping: ['Dormindo', ''], idle: ['Pronto pra ouvir', ''], listening: ['Ouvindo…', 'live'],
  transcribing: ['Entendendo…', 'busy'], thinking: ['Pensando…', 'busy'], speaking: ['Falando…', 'live'],
};

// ============================================================ conexão
function connect() {
  const ws = new WebSocket(`ws://${location.host}/ws`);
  ws.onmessage = (e) => onEvent(JSON.parse(e.data));
  ws.onclose = () => setTimeout(connect, 1500);
  S.ws = ws;
}
function send(o) {
  if (S.ws && S.ws.readyState === 1) { S.ws.send(JSON.stringify(o)); return true; }
  addMsg('error', 'Sem conexão com o motor do Jarvis. Fecha e abre o app de novo.');
  return false;
}

// ============================================================ estado
function setState(s) {
  S.state = s;
  const [txt, cls] = STATUS[s] || [s, ''];
  const el = $('#status');
  el.textContent = txt;
  el.className = 'status ' + cls;
  $('#micBtn').classList.toggle('on', s === 'listening');
  const busy = s === 'thinking' || s === 'speaking' || s === 'transcribing';
  $('#btnStop').classList.toggle('hidden', !busy);
  document.querySelector('.send').classList.toggle('hidden', busy);
}

// ============================================================ chat
function addMsg(kind, text) {
  const d = document.createElement('div');
  d.className = 'msg ' + kind;
  d.textContent = text;
  $('#chat').appendChild(d);
  d.scrollIntoView({ block: 'end', behavior: 'smooth' });
  return d;
}
function turnEl() {
  if (!S.turn) {
    S.turn = document.createElement('div');
    S.turn.className = 'msg jarvis';
    S.turn.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';
    $('#chat').appendChild(S.turn);
  }
  return S.turn;
}
function turnAdd(cls, text) {
  const t = turnEl();
  const s = document.createElement('span');
  s.className = cls;
  s.textContent = text;
  const typing = t.querySelector('.typing');
  typing ? t.insertBefore(s, typing) : t.appendChild(s);
  t.scrollIntoView({ block: 'end' });
  return s;
}
function endTurn() {
  if (S.turn) S.turn.querySelector('.typing')?.remove();
  S.turn = null; S.liveNote = null; S.pendingNotes = [];
}

function ask(text) {
  text = text.trim();
  const anexos = ANX.lista.filter((a) => a.p);
  if (ANX.lista.some((a) => a.carregando)) { addMsg('sys', 'espera os anexos terminarem de carregar…'); return false; }
  if (!text && !anexos.length) return;
  if (anexos.length && !S.approvalPending && S.state !== 'thinking') {
    const d = addMsg('user', text || 'Olha isso.');
    const box = document.createElement('div'); box.className = 'msg-anexos';
    anexos.forEach((a) => box.appendChild(anxThumb(a)));
    d.appendChild(box);
    endTurn();
    const sep = document.createElement('div'); sep.className = 'feed-sep';
    sep.textContent = '“' + (text || 'Olha isso.').slice(0, 90) + '” + ' + anexos.length + ' anexo' + (anexos.length > 1 ? 's' : '');
    $('#feed').appendChild(sep);
    S.voz = window.CENTRAL?.voz();
    if (send({ type: 'ask', text, anexos: anexos.map((a) => a.p), agente: S.agente })) { setState('thinking'); turnEl(); ANX.lista = []; anxRender(); }
    return;
  }
  if (!text) return;
  if (S.approvalPending) { addMsg('user', text); send({ type: 'ask', text }); return; } // resposta ao cartão de aprovação
  if (S.state === 'thinking') { addMsg('sys', 'ainda trabalhando no pedido anterior…'); return; }
  addMsg('user', text);
  endTurn();
  const sep = document.createElement('div');
  sep.className = 'feed-sep';
  sep.textContent = '“' + (text.length > 90 ? text.slice(0, 90) + '…' : text) + '”';
  $('#feed').appendChild(sep);
  S.voz = window.CENTRAL?.voz();
  if (send({ type: 'ask', text, agente: S.agente })) { setState('thinking'); turnEl(); }
}

// ============================================================ eventos do motor
const evs = {};
let reloadTimer = null;
const now = () => new Date().toLocaleTimeString('pt-BR');

function onEvent(ev) {
  switch (ev.type) {
    case 'status':
      setState(ev.state);
      break;

    case 'text_delta':
      if (!S.liveNote) { S.liveNote = turnAdd('note', ''); S.pendingNotes.push(S.liveNote); }
      S.liveNote.textContent += ev.text;
      S.liveNote.scrollIntoView({ block: 'end' });
      break;

    case 'text': {
      const n = S.pendingNotes.shift();
      if (n) n.textContent = ev.text; else turnAdd('note', ev.text);
      if (n === S.liveNote) S.liveNote = null;
      break;
    }

    case 'draft_start':
      S.liveNote = null;
      S.draft = { index: ev.index, id: ev.id, name: ev.name, raw: '', path: null, base: null, fetching: false };
      $('#writingPill').classList.remove('hidden');
      break;

    case 'draft_delta':
      if (S.draft && S.draft.index === ev.index) { S.draft.raw += ev.chunk; scheduleDraft(); }
      break;

    case 'tool':
      S.liveNote = null;
      addEvent(ev);
      if (ev.project && ev.project !== S.project) selectProject(ev.project, true);
      if (ev.name === 'Read' && ev.path && !S.draft) openFile(ev.path, { quiet: isVault(ev.path) }); // mostra o que ele está lendo
      break;

    case 'tool_done': {
      const it = evs[ev.id];
      if (it) { it.classList.remove('running'); it.classList.add(ev.ok ? 'ok' : 'fail'); }
      if (S.draft && S.draft.id === ev.id) { S.draft = null; $('#writingPill').classList.add('hidden'); }
      if (ev.path && ev.ok) openFile(ev.path, { quiet: true });
      if (ev.project) {
        clearTimeout(reloadTimer);
        reloadTimer = setTimeout(() => { refreshProjects(); reloadPreview(); refreshFiles(); }, 300);
      }
      break;
    }

    case 'done':
      if (S.turn) S.turn.querySelectorAll('.note').forEach((n) => { if (n.textContent.trim() === ev.text.trim()) n.remove(); });
      turnAdd('final', ev.text);
      endTurn();
      speak(ev.speech, true);
      checkEmail();
      refreshConvs();
      break;

    case 'error':
      endTurn();
      addMsg('error', ev.text);
      setState('idle');
      break;

    case 'central': window.CENTRAL?.mudou(ev); break;

    case 'approval': showApproval(ev); break;

    case 'notice': addMsg('sys', ev.text); speak('Diz pode ou não.', true); break;

    case 'approval_done': {
      const c = document.querySelector(`.msg.approve[data-id="${ev.id}"] .mail-actions`);
      if (c) c.innerHTML = `<span class="mail-done ${ev.allow ? '' : 'no'}">${ev.text}</span>`;
      S.approvalPending = null;
      stopSpeaking();
      setState('thinking');
      break;
    }

    case 'mail_done': {
      const c = document.querySelector(`.msg.mail[data-id="${ev.id}"] .mail-actions`);
      if (c) c.innerHTML = `<span class="mail-done">${ev.text}</span>`;
      break;
    }

    case 'reset':
      $('#chat').innerHTML = ''; endTurn();
      addMsg('sys', 'conversa nova — a anterior ficou salva');
      S.convApps = []; clearPreview();
      $('#convPanel').classList.add('hidden');
      refreshConvs();
      break;

    case 'conversa':
      if (ev.id === S.conv) $('#convName').textContent = ev.titulo;
      refreshConvs();
      break;
  }
}

function addEvent(ev) {
  const d = document.createElement('details');
  d.className = 'ev running' + (ev.cat === 'memoria' ? ' mem' : '');
  d.innerHTML = '<summary><span class="dot"></span><span class="what"></span><span class="when"></span></summary>';
  d.querySelector('.what').textContent = ev.summary;
  d.querySelector('.when').textContent = now();
  if (ev.detail) {
    const pre = document.createElement('pre');
    pre.textContent = ev.detail;
    d.appendChild(pre);
  }
  $('#feed').appendChild(d);
  d.scrollIntoView({ block: 'end' });
  evs[ev.id] = d;
  if (S.mode !== 'activity') {
    S.unseen++;
    $('#actBadge').textContent = S.unseen;
    $('#actBadge').classList.remove('hidden');
  }
}

// ============================================================ conversas (separadas e salvas)
const hhmm = (ts) => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
function dayLabel(ts) {
  const d = new Date(ts), t = new Date(); const y = new Date(); y.setDate(t.getDate() - 1);
  if (d.toDateString() === t.toDateString()) return 'Hoje';
  if (d.toDateString() === y.toDateString()) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });
}
async function refreshConvs() {
  let r;
  try { r = await (await fetch('/api/conversas')).json(); } catch { return; }
  const first = !S.conv;
  S.conv = r.atual;
  const cur = r.lista.find((c) => c.id === r.atual);
  $('#convName').textContent = cur && cur.n ? cur.titulo : 'Conversa nova';
  S.convApps = cur ? [...cur.projetos] : [];
  renderAppTabs();
  const panelOpen = !$('#convPanel').classList.contains('hidden');
  const list = $('#convList');
  list.innerHTML = '';
  let day = null;
  for (const c of r.lista) {
    if (!c.n && c.id !== r.atual) continue;
    const lbl = dayLabel(c.inicio);
    if (lbl !== day) { day = lbl; const h = document.createElement('div'); h.className = 'conv-day'; h.textContent = lbl; list.appendChild(h); }
    const it = document.createElement('div');
    it.className = 'conv-item' + (c.id === r.atual ? ' on' : '');
    it.innerHTML = '<span class="t"></span><span class="h"></span><span class="p"></span>';
    it.querySelector('.t').textContent = c.n ? c.titulo : 'Conversa nova';
    it.querySelector('.h').textContent = hhmm(c.inicio);
    it.querySelector('.p').textContent = c.previa || 'ainda sem pedidos';
    const ren = document.createElement('button'); ren.className = 'ren'; ren.textContent = 'renomear'; ren.title = 'Renomear';
    ren.onclick = (e) => {
      e.stopPropagation();
      const inp = document.createElement('input');
      inp.className = 'ren-in'; inp.value = c.titulo;
      it.querySelector('.t').replaceWith(inp);
      inp.focus(); inp.select();
      inp.onclick = (ev) => ev.stopPropagation();
      let done = false;
      const save = async (ok) => {
        if (done) return; done = true;
        const t = inp.value.trim();
        if (ok && t && t !== c.titulo) await fetch(`/api/conversas/${c.id}/renomear`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ titulo: t }) });
        refreshConvs();
      };
      inp.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') save(true); if (ev.key === 'Escape') save(false); };
      inp.onblur = () => save(true);
    };
    it.querySelector('.t').after(ren);
    it.onclick = () => openConv(c.id);
    const apps = (c.projetos || []).filter(hasPreview);
    if (apps.length) {
      const prev = document.createElement('div');
      prev.className = 'conv-apps';
      if (panelOpen) {
        const th = document.createElement('div');
        th.className = 'conv-thumb';
        const fr = document.createElement('iframe');
        fr.loading = 'lazy'; fr.tabIndex = -1; fr.setAttribute('scrolling', 'no');
        fr.src = previewUrlOf(apps[0]);
        th.appendChild(fr);
        th.onclick = (e) => { e.stopPropagation(); openConv(c.id, apps[0]); };
        prev.appendChild(th);
      }
      const chips = document.createElement('div');
      chips.className = 'conv-chips';
      for (const a of apps) {
        const b = document.createElement('button');
        b.className = 'app-tab'; b.textContent = a;
        b.onclick = (e) => { e.stopPropagation(); openConv(c.id, a); };
        chips.appendChild(b);
      }
      prev.appendChild(chips);
      it.appendChild(prev);
    }
    list.appendChild(it);
  }
  if (first) showConvHistory(r.atual);
}
async function showConvHistory(id) {
  const c = await (await fetch('/api/conversas/' + id)).json();
  $('#chat').innerHTML = ''; endTurn();
  const falas = c.falas || [];
  const start = Math.max(0, falas.length - 60);
  if (start) { const o = document.createElement('div'); o.className = 'older'; o.textContent = `+ ${start} mensagens anteriores no Obsidian (Conversas)`; $('#chat').appendChild(o); }
  for (const f of falas.slice(start)) {
    if (f.quem === 'arthur') addMsg('user', f.texto);
    else { const d = addMsg('jarvis', ''); const s = document.createElement('span'); s.className = 'final'; s.textContent = f.texto; d.appendChild(s); }
  }
  $('#chat').scrollTop = $('#chat').scrollHeight;
}
async function openConv(id, app) {
  if (S.state === 'thinking') { addMsg('sys', 'espera eu terminar o pedido atual'); return; }
  if (id === S.conv) { $('#convPanel').classList.add('hidden'); if (app) selectProject(app); return; }
  const r = await fetch(`/api/conversas/${id}/abrir`, { method: 'POST' });
  if (!r.ok) { addMsg('error', (await r.json()).error || 'não consegui abrir'); return; }
  S.conv = id;
  $('#convPanel').classList.add('hidden');
  await showConvHistory(id);
  await refreshConvs();
  const pick = app || (S.convApps || []).find(hasPreview);
  if (pick) selectProject(pick); else clearPreview();
}

// ============================================================ aprovações
const TOOL_LABEL = { Bash: 'Rodar no terminal', Write: 'Criar arquivo', Edit: 'Editar arquivo', MultiEdit: 'Editar arquivo', Read: 'Ler arquivo', WebFetch: 'Abrir site' };
function showApproval(ev) {
  const card = document.createElement('div');
  card.className = 'msg mail approve';
  card.dataset.id = ev.id;
  S.approvalPending = ev.id;
  card.innerHTML = `<div class="mail-top">Posso fazer isso? <span>· diz "pode" ou "não"</span></div>
    <div class="mail-row"><b></b><span class="a-why"></span></div>
    <pre class="mail-body a-what"></pre>
    <div class="mail-actions"><button class="m-send">Pode</button><button class="m-drop">Não</button></div>`;
  card.querySelector('b').textContent = TOOL_LABEL[ev.tool] || ev.tool;
  card.querySelector('.a-why').textContent = ev.why || '';
  card.querySelector('.a-what').textContent = ev.what;
  const answer = (allow) => fetch('/api/aprovacao/responder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: ev.id, allow }) });
  card.querySelector('.m-send').onclick = () => answer(true);
  card.querySelector('.m-drop').onclick = () => answer(false);
  ($('#chat')).appendChild(card);
  card.scrollIntoView({ block: 'end', behavior: 'smooth' });
  setState('idle');
  speak('Preciso da tua aprovação. ' + (ev.why ? ev.why + '.' : '') + ' Posso?', true);
}

// ============================================================ e-mail: só o Artur envia
let shownDraft = null;
async function checkEmail() {
  let d;
  try { d = await (await fetch('/api/email/pendente')).json(); } catch { return; }
  if (!d || !d.id || d.id === shownDraft) return;
  shownDraft = d.id;
  const card = document.createElement('div');
  card.className = 'msg mail';
  card.dataset.id = d.id;
  card.innerHTML = `<div class="mail-top">Rascunho de e-mail <span>· diz "pode mandar" ou aperta Enviar</span></div>
    <div class="mail-row"><b>Para</b><span class="m-to"></span></div>
    <div class="mail-row"><b>Assunto</b><span class="m-subj"></span></div>
    <div class="mail-body"></div>
    <div class="mail-actions"><button class="m-send">Enviar</button><button class="m-drop">Descartar</button></div>`;
  card.querySelector('.m-to').textContent = d.para;
  card.querySelector('.m-subj').textContent = d.assunto;
  card.querySelector('.mail-body').textContent = d.texto;
  const done = (txt) => { card.querySelector('.mail-actions').innerHTML = `<span class="mail-done">${txt}</span>`; };
  card.querySelector('.m-send').onclick = async () => {
    card.querySelector('.m-send').disabled = true;
    const r = await (await fetch('/api/email/enviar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: d.id }) })).json().catch(() => ({ ok: false, error: 'sem resposta' }));
    if (r.ok) done('✓ Enviado para ' + r.para);
    else { card.querySelector('.m-send').disabled = false; addMsg('error', 'Não consegui enviar: ' + r.error); }
  };
  card.querySelector('.m-drop').onclick = async () => { await fetch('/api/email/descartar', { method: 'POST' }); done('Descartado'); };
  $('#chat').appendChild(card);
  card.scrollIntoView({ block: 'end', behavior: 'smooth' });
}

// ============================================================ código ao vivo
// lê um campo de texto de um JSON que ainda está chegando pela metade
function partialStr(raw, key) {
  const m = raw.match(new RegExp('"' + key + '"\\s*:\\s*"'));
  if (!m) return null;
  const i = m.index + m[0].length;
  let j = i, done = false;
  for (; j < raw.length; j++) {
    const c = raw[j];
    if (c === '\\') { j++; continue; }
    if (c === '"') { done = true; break; }
  }
  let body = raw.slice(i, Math.min(j, raw.length)).replace(/\\u[0-9a-fA-F]{0,3}$/, '').replace(/\\$/, '');
  let value;
  try { value = JSON.parse('"' + body + '"'); } catch { value = body.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\"/g, '"').replace(/\\\\/g, '\\'); }
  return { value, done };
}

let draftTimer = null, previewTimer = null;
function scheduleDraft() {
  if (draftTimer) return;
  draftTimer = setTimeout(() => { draftTimer = null; renderDraft(); }, 50);
}
function projectOf(path) {
  const root = (S.cfg.projects || '') + '/';
  if (!path || !path.startsWith(root)) return null;
  const rest = path.slice(root.length).split('/');
  return rest.length > 1 ? rest[0] : null;
}
const isVault = (p) => !!(p && S.cfg.vault && p.startsWith(S.cfg.vault + '/'));
function renderDraft() {
  const d = S.draft;
  if (!d) return;
  const fp = partialStr(d.raw, 'file_path');
  if (!fp || !fp.done) return;
  if (isVault(fp.value)) { $('#writingPill').classList.add('hidden'); return; } // anotação no Obsidian: não tira o código da frente
  if (d.path !== fp.value) {
    d.path = fp.value;
    addTab(d.path);
    const p = projectOf(d.path);
    if (p && p !== S.project) selectProject(p, true);
  }
  const lang = langOf(d.path);
  if (d.name === 'Write') {
    const c = partialStr(d.raw, 'content');
    const text = c ? c.value : '';
    showCode(text, { lang, live: !(c && c.done), scroll: 'end' });
    // preview ao vivo do HTML enquanto ele escreve
    if (lang === 'html' && projectOf(d.path) && !previewTimer) {
      previewTimer = setTimeout(() => { previewTimer = null; livePreview(d.path, (partialStr(d.raw, 'content') || {}).value || ''); }, 650);
    }
  } else {
    if (d.base === null) {
      if (!d.fetching) {
        d.fetching = true;
        fetch('/api/file?path=' + encodeURIComponent(d.path)).then((r) => r.json())
          .then((j) => { d.base = j.text || ''; renderDraft(); }).catch(() => { d.base = ''; });
      }
      return;
    }
    const old = partialStr(d.raw, 'old_string');
    const nw = partialStr(d.raw, 'new_string');
    if (!old || !old.done) { showCode(d.base, { lang }); return; }
    const at = d.base.indexOf(old.value);
    if (at < 0) { showCode(d.base, { lang }); return; }
    const added = nw ? nw.value : '';
    const text = d.base.slice(0, at) + added + d.base.slice(at + old.value.length);
    const from = d.base.slice(0, at).split('\n').length - 1;
    const to = from + Math.max(0, added.split('\n').length - 1);
    showCode(text, { lang, hot: [from, to], scroll: 'hot' });
  }
}

function langOf(p = '') {
  const ext = p.split('.').pop().toLowerCase();
  if (['html', 'htm', 'vue', 'svelte', 'xml', 'svg'].includes(ext)) return 'html';
  if (['py'].includes(ext)) return 'py';
  if (['sh', 'yml', 'yaml', 'toml', 'rb'].includes(ext)) return 'sh';
  if (['md', 'txt'].includes(ext)) return 'txt';
  return 'js'; // js, ts, jsx, tsx, css, json, php, java…
}

const KW = 'const|let|var|function|return|if|else|for|while|do|switch|case|break|continue|new|class|extends|import|from|export|default|async|await|try|catch|finally|throw|typeof|instanceof|of|in|this|null|undefined|true|false|def|elif|None|True|False|self|lambda|pass|with|as|public|private|protected|static|echo|use|namespace|interface|type|enum|implements|readonly|void|yield';
const RX = {};
function rx(lang) {
  if (RX[lang]) return RX[lang];
  const com = lang === 'py' || lang === 'sh' ? '#[^\\n]*' : '<!--[\\s\\S]*?(?:-->|$)|\\/\\*[\\s\\S]*?(?:\\*\\/|$)|(?<![:\\w])\\/\\/[^\\n]*';
  const str = '"(?:\\\\.|[^"\\\\\\n])*"?|\'(?:\\\\.|[^\'\\\\\\n])*\'?|`(?:\\\\.|[^`\\\\])*`?';
  const tag = lang === 'html' ? '<\\/?[A-Za-z][\\w.-]*|\\/?>' : lang === 'js' ? '<\\/?[A-Za-z][\\w.-]*(?=[\\s>/])' : '(?!)';
  return (RX[lang] = new RegExp(`(${com})|(${str})|(${tag})|\\b(${KW})\\b|\\b(\\d+(?:\\.\\d+)?(?:px|rem|em|vh|vw|ms|s|%)?)\\b`, 'g'));
}
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function highlight(text, lang) {
  // devolve um array de linhas em HTML
  const parts = [];
  if (lang === 'txt') parts.push(['', text]);
  else {
    const re = rx(lang);
    re.lastIndex = 0;
    let last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) parts.push(['', text.slice(last, m.index)]);
      const cls = m[1] ? 't-c' : m[2] ? 't-s' : m[3] ? 't-t' : m[4] ? 't-k' : 't-n';
      parts.push([cls, m[0]]);
      last = re.lastIndex;
      if (m[0].length === 0) re.lastIndex++;
    }
    if (last < text.length) parts.push(['', text.slice(last)]);
  }
  const lines = [''];
  for (const [cls, t] of parts) {
    t.split('\n').forEach((seg, i) => {
      if (i > 0) lines.push('');
      if (seg) lines[lines.length - 1] += cls ? `<span class="${cls}">${esc(seg)}</span>` : esc(seg);
    });
  }
  return lines;
}

function showCode(text, { lang = 'js', live = false, hot = null, scroll = null } = {}) {
  $('#codeEmpty').classList.add('hidden');
  const pre = $('#code');
  pre.classList.remove('hidden');
  const lines = highlight(text, lang);
  if (live) lines[lines.length - 1] += '<span class="caret"></span>';
  pre.innerHTML = lines.map((l, i) => `<span class="ln${hot && i >= hot[0] && i <= hot[1] ? ' hot' : ''}">${l}</span>`).join('');
  const box = $('#codeScroll');
  if (scroll === 'end') box.scrollTop = box.scrollHeight;
  else if (scroll === 'hot' && hot) {
    const el = pre.children[hot[1]] || pre.children[hot[0]];
    if (el) box.scrollTop = Math.max(0, el.offsetTop - box.clientHeight / 2);
  } else if (scroll === 'top') box.scrollTop = 0;
}

function addTab(path) {
  S.tabs = [path, ...S.tabs.filter((p) => p !== path)].slice(0, 6);
  S.file = path;
  renderTabs();
}
function renderTabs() {
  const box = $('#fileTabs');
  box.innerHTML = '';
  for (const p of S.tabs) {
    const b = document.createElement('button');
    b.className = 'tab' + (p === S.file ? ' on' : '');
    b.textContent = p.split('/').pop();
    b.title = p;
    b.onclick = () => openFile(p);
    box.appendChild(b);
  }
}
async function openFile(path, { quiet = false } = {}) {
  if (isVault(path)) quiet = true;
  if (quiet && S.file && S.file !== path) { if (!S.tabs.includes(path)) { S.tabs.push(path); S.tabs = S.tabs.slice(-6); renderTabs(); } return; }
  addTab(path);
  try {
    const j = await (await fetch('/api/file?path=' + encodeURIComponent(path))).json();
    if (j.error) return;
    if (S.draft && S.draft.path === path) return; // ainda escrevendo: a versão ao vivo manda
    showCode(j.text, { lang: langOf(path), scroll: quiet ? null : 'top' });
  } catch { /* ignora */ }
}

// ============================================================ preview
async function refreshProjects() {
  try {
    const list = await (await fetch('/api/projects')).json();
    S.urls = Object.fromEntries(list.map((p) => [p.name, p.url]));
    S.apps = Object.fromEntries(list.map((p) => [p.name, p]));
    renderAppTabs();
    return list;
  } catch { return []; }
}
async function refreshFiles() {
  const sel = $('#fileSel');
  sel.innerHTML = '<option value="">Arquivos…</option>';
  if (!S.project) return;
  try {
    const list = await (await fetch('/api/files?project=' + encodeURIComponent(S.project))).json();
    for (const f of list) {
      const o = document.createElement('option');
      o.value = f.path; o.textContent = f.rel;
      sel.appendChild(o);
    }
  } catch { /* ignora */ }
}
// app com servidor (PHP, Python, Node…) mostra a URL do .preview-url; senão, os arquivos estáticos
function previewUrlOf(name) { return (S.urls && S.urls[name]) || `/preview/${encodeURIComponent(name)}/`; }
function previewUrl() { return previewUrlOf(S.project); }
const hasPreview = (name) => !!(S.apps && S.apps[name] && S.apps[name].index);
// abas com os apps desta conversa (o mais recente primeiro)
function renderAppTabs() {
  const box = $('#appTabs');
  if (!box) return;
  const names = [...(S.convApps || [])];
  if (S.project && !names.includes(S.project)) names.unshift(S.project);
  const shown = names.filter((n) => hasPreview(n) || n === S.project);
  box.innerHTML = shown.length ? '' : '<span class="app-none">nenhum app nesta conversa</span>';
  for (const n of shown) {
    const b = document.createElement('button');
    b.className = 'app-tab' + (n === S.project ? ' on' : '');
    b.textContent = n;
    b.onclick = () => selectProject(n);
    box.appendChild(b);
  }
}
function clearPreview() {
  S.project = null;
  const f = $('#frame');
  f.removeAttribute('srcdoc');
  f.src = 'about:blank';
  $('#url').textContent = '—';
  $('#emptyPreview').classList.remove('hidden');
  refreshFiles();
  renderAppTabs();
}
function selectProject(name, soft) {
  if (!name) return;
  const changed = S.project !== name;
  S.project = name;
  if (S.convApps && !S.convApps.includes(name)) S.convApps.unshift(name);
  renderAppTabs();
  $('#btnOpen').href = previewUrl();
  $('#url').textContent = previewUrl().startsWith('http') ? previewUrl() : `${location.host}/preview/${name}/`;
  if (changed) refreshFiles();
  if (soft && !changed) return;
  reloadPreview();
}
function reloadPreview() {
  if (!S.project) return;
  const f = $('#frame');
  f.removeAttribute('srcdoc');
  const u = previewUrl();
  f.src = u.startsWith('http') ? u : u + '?t=' + Date.now();
  $('#url').textContent = u.startsWith('http') ? u : `${location.host}${u}`;
  $('#btnOpen').href = u;
  $('#emptyPreview').classList.add('hidden');
  const wrap = document.querySelector('.frame-wrap');
  wrap.classList.remove('flash'); void wrap.offsetWidth; wrap.classList.add('flash');
}
function livePreview(path, html) {
  const p = projectOf(path);
  if (!p || !html) return;
  const dir = path.slice((S.cfg.projects + '/').length).split('/').slice(0, -1).map(encodeURIComponent).join('/');
  const base = `<base href="/preview/${dir}/">`;
  const doc = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + base) : base + html;
  $('#frame').srcdoc = doc;
  $('#emptyPreview').classList.add('hidden');
}

// ============================================================ áudio
async function boot() {
  if (S.ctx) return;
  S.ctx = new AudioContext();
  try {
    S.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } });
    const src = S.ctx.createMediaStreamSource(S.mic);
    S.micAn = S.ctx.createAnalyser();
    S.micAn.fftSize = 1024;
    src.connect(S.micAn);
  } catch (e) {
    micBlocked(e);
  }
  S.outAn = S.ctx.createAnalyser();
  S.outAn.fftSize = 1024;
  S.outAn.connect(S.ctx.destination);
  $('#boot').classList.add('out');
  setTimeout(() => $('#boot').remove(), 600);
  setState('idle');
  speak('Às suas ordens, Artur.', false);
}
function micBlocked(e) {
  const d = addMsg('error', '');
  if (e && e.name === 'NotAllowedError') {
    d.innerHTML = '<b>O Mac bloqueou o microfone do Jarvis.</b><br>Abre Ajustes → Privacidade e Segurança → Microfone, liga o Jarvis e abre o app de novo.<br><a href="x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone" target="_blank">Abrir os ajustes do microfone</a>';
  } else {
    d.textContent = 'Sem microfone (' + (e ? e.message : '?') + '). Dá pra conversar escrevendo.';
  }
}

const tbuf = new Float32Array(1024);
function stats(an) {
  if (!an) return { peak: 0, rms: 0 };
  an.getFloatTimeDomainData(tbuf);
  let peak = 0, sum = 0;
  for (let i = 0; i < tbuf.length; i++) { const a = Math.abs(tbuf[i]); if (a > peak) peak = a; sum += tbuf[i] * tbuf[i]; }
  return { peak, rms: Math.sqrt(sum / tbuf.length) };
}

// palmas: pico curto e forte depois de um silêncio, duas vezes seguidas
let lastClap = 0;
function clapCheck(peak, rms, t) {
  const hist = S.rmsHist;
  const before = hist.length ? hist.reduce((a, b) => a + b, 0) / hist.length : 0;
  hist.push(rms); if (hist.length > 8) hist.shift();
  if (S.state !== 'idle' || !$('#optClap').checked) return;
  const thr = Math.max(0.28, S.noise * 14);
  const impulsive = peak / (rms + 1e-6) > 3.2 && before < peak * 0.12;
  if (peak > thr && impulsive && t - lastClap > 140) {
    const gap = t - lastClap;
    lastClap = t;
    if (gap <= 850) { lastClap = 0; startListening(); }
  }
  if (peak < thr) S.noise = S.noise * 0.985 + rms * 0.015;
}

function beep(freq, dur = 0.09) {
  const o = S.ctx.createOscillator(), g = S.ctx.createGain();
  o.frequency.value = freq; o.type = 'sine';
  g.gain.setValueAtTime(0.0001, S.ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.12, S.ctx.currentTime + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, S.ctx.currentTime + dur);
  o.connect(g).connect(S.ctx.destination);
  o.start(); o.stop(S.ctx.currentTime + dur + 0.02);
}

function startListening() {
  if (!S.ctx) { boot(); return; }
  if (!S.mic) { $('#input').focus(); return; }
  if (S.state === 'listening') { stopListening(false); return; }
  if (S.state === 'speaking') stopSpeaking();
  if (S.state === 'thinking' || S.state === 'transcribing') return;
  S.ctx.resume();
  beep(880); setTimeout(() => beep(1320), 90);
  // cada gravação tem as suas próprias variáveis, pra uma nunca misturar com a outra
  const chunks = [];
  const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '';
  const rec = new MediaRecorder(S.mic, mime ? { mimeType: mime } : undefined);
  rec.cancel = false;
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.onstop = () => {
    if (S.rec === rec) S.rec = null;
    if (rec.cancel) { if (S.state === 'listening') setState('idle'); return; }
    transcribe(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }));
  };
  rec.start(); // um arquivo inteiro no fim
  S.rec = rec;
  const t = performance.now();
  S.vad = { start: t, voiced: 0, lastVoice: t, last: t };
  setState('listening');
}
function stopListening(cancel) {
  if (S.rec && S.rec.state !== 'inactive') { S.rec.cancel = cancel; S.rec.stop(); }
}
function vadCheck(rms, t) {
  const v = S.vad; if (!v || !S.rec) return;
  const dt = t - v.last; v.last = t;
  const thr = Math.max(0.018, S.noise * 3.5);
  if (rms > thr) { v.voiced += dt; v.lastVoice = t; }
  const heard = v.voiced > 220;
  if (heard && t - v.lastVoice > 1400) stopListening(false);
  else if (!heard && t - v.start > 7000) { beep(440); stopListening(true); }
  else if (t - v.start > 60000) stopListening(false);
}

async function transcribe(blob) {
  if (blob.size < 1500) { addMsg('sys', 'a gravação veio vazia — tenta de novo'); setState('idle'); return; }
  setState('transcribing');
  const fd = new FormData();
  fd.append('audio', blob, 'fala.webm');
  try {
    const r = await fetch('/api/transcribe', { method: 'POST', body: fd });
    const j = await r.json();
    if (j.error) { console.warn('whisper:', j.detail); throw new Error(j.error); }
    if (!j.text) { addMsg('sys', 'não peguei nada — tenta de novo'); setState('idle'); return; }
    setState('idle');
    ask(j.text);
  } catch (e) {
    addMsg('error', 'Não consegui entender esse áudio (' + e.message + '). Fala de novo?');
    setState('idle');
  }
}

// ============================================================ voz
let followUp = false;
async function speak(text, allowFollow) {
  followUp = allowFollow && $('#optContinuous').checked;
  if (!text || $('#optMute').checked) { afterSpeak(); return; }
  setState('speaking');
  if (S.cfg.tts) {
    try {
      const r = await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, voz: S.voz }) });
      if (r.ok && r.status === 200) {
        if (S.state !== 'speaking') return;
        const a = new Audio(URL.createObjectURL(await r.blob()));
        S.ctx.createMediaElementSource(a).connect(S.outAn);
        a.onended = afterSpeak;
        S.audio = a;
        await a.play();
        return;
      }
    } catch { /* cai pra voz do sistema */ }
  }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'pt-BR';
  const v = speechSynthesis.getVoices().find((x) => x.lang === 'pt-BR' || x.lang === 'pt_BR');
  if (v) u.voice = v;
  u.onend = afterSpeak;
  speechSynthesis.speak(u);
}
function afterSpeak() {
  S.audio = null;
  if (S.state === 'speaking' || S.state === 'thinking') setState('idle');
  if (followUp && S.state === 'idle') { followUp = false; setTimeout(startListening, 250); }
}
function stopSpeaking() {
  followUp = false;
  if (S.audio) { S.audio.pause(); S.audio = null; }
  speechSynthesis.cancel();
  setState('idle');
}

// ============================================================ círculo (orgânico)
function drawOrb(cv, t, lvl, st) {
  const g = cv.getContext('2d');
  const W = cv.width, c = W / 2;
  g.clearRect(0, 0, W, W);
  const busy = st === 'thinking' || st === 'transcribing';
  g.globalAlpha = st === 'sleeping' ? 0.45 : 1;
  const base = W * 0.27;
  const amp = 0.035 + lvl * 0.24 + (busy ? 0.05 : 0);
  const speed = busy ? 2.1 : st === 'listening' ? 1.4 : st === 'speaking' ? 1.6 : 0.6;
  const c1 = busy ? '255,181,71' : '63,214,255';
  const c2 = '139,123,255';

  const glow = g.createRadialGradient(c, c, base * 0.4, c, c, base * 1.9);
  glow.addColorStop(0, `rgba(${c1},${0.16 + lvl * 0.3})`);
  glow.addColorStop(1, `rgba(${c1},0)`);
  g.fillStyle = glow;
  g.fillRect(0, 0, W, W);

  g.globalCompositeOperation = 'lighter';
  for (let layer = 0; layer < 3; layer++) {
    const ph = layer * 2.1, r0 = base * (1 - layer * 0.1);
    g.beginPath();
    for (let i = 0; i <= 90; i++) {
      const a = (i / 90) * Math.PI * 2;
      const n = Math.sin(a * 3 + t * speed + ph) * 0.5 + Math.sin(a * 5 - t * speed * 1.3 + ph * 1.7) * 0.28 + Math.sin(a * 2 + t * speed * 0.6 + ph * 0.5) * 0.4;
      const r = r0 * (1 + amp * n);
      const x = c + Math.cos(a) * r, y = c + Math.sin(a) * r;
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.closePath();
    const ang = t * 0.35 + layer * 1.3;
    const dx = Math.cos(ang) * r0, dy = Math.sin(ang) * r0;
    const grad = g.createLinearGradient(c - dx, c - dy, c + dx, c + dy);
    grad.addColorStop(0, `rgba(${c1},${0.5 - layer * 0.1})`);
    grad.addColorStop(1, `rgba(${c2},${0.42 - layer * 0.1})`);
    g.fillStyle = grad;
    g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  const hl = g.createRadialGradient(c - base * 0.28, c - base * 0.32, 0, c, c, base);
  hl.addColorStop(0, 'rgba(255,255,255,0.45)');
  hl.addColorStop(0.45, 'rgba(255,255,255,0.04)');
  hl.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = hl;
  g.beginPath(); g.arc(c, c, base * 0.95, 0, Math.PI * 2); g.fill();
  g.globalAlpha = 1;
}

const t0 = performance.now();
function frame(nowT) {
  requestAnimationFrame(frame);
  const t = (nowT - t0) / 1000;
  let lvl = 0;
  if (S.micAn) {
    const m = stats(S.micAn);
    clapCheck(m.peak, m.rms, nowT);
    if (S.state === 'listening') { vadCheck(m.rms, nowT); lvl = Math.min(1, m.rms * 9); }
  }
  if (S.state === 'speaking') lvl = S.audio ? Math.min(1, stats(S.outAn).rms * 7) : 0.25 + 0.2 * Math.abs(Math.sin(t * 8));
  S.level += (lvl - S.level) * 0.22;
  drawOrb($('#orb'), t, S.level, S.state);
  const bo = $('#bootOrb'); if (bo) drawOrb(bo, t, 0.05, 'idle');
}

// ============================================================ ligações
$('#bootBtn').onclick = boot;
$('#orb').onclick = startListening;
$('#micBtn').onclick = startListening;
$('#btnStop').onclick = () => {
  if (S.state === 'thinking') send({ type: 'stop' });
  else if (S.state === 'speaking') stopSpeaking();
  else if (S.state === 'listening') stopListening(true);
};
$('#btnReset').onclick = () => { if (S.state === 'thinking') { addMsg('sys', 'espera eu terminar o pedido atual'); return; } send({ type: 'reset' }); };
const closeConvs = () => { $('#convPanel').classList.add('hidden'); $('#convList').querySelectorAll('.conv-thumb').forEach((t) => t.remove()); };
$('#convTitle').onclick = () => { if ($('#convPanel').classList.contains('hidden')) { $('#convPanel').classList.remove('hidden'); refreshConvs(); } else closeConvs(); };
$('#convClose').onclick = closeConvs;
// ============================================================ anexos no chat (o Jarvis vê fotos e vídeos)
const ANX = { lista: [] };
const anxTipo = (n) => /\.(mp4|mov|m4v|webm)$/i.test(n) ? 'vídeo' : /\.(mp3|wav|m4a)$/i.test(n) ? 'áudio' : /\.pdf$/i.test(n) ? 'pdf' : 'foto';
function anxThumb(a) {
  const d = document.createElement('div'); d.className = 'anx';
  if (a.p && a.tipo !== 'audio') { const im = document.createElement('img'); im.src = '/api/estudio/miniatura?p=' + encodeURIComponent(a.p); im.onerror = () => im.remove(); d.appendChild(im); }
  else if (a.local) { const im = document.createElement('img'); im.src = a.local; d.appendChild(im); }
  const t = document.createElement('span'); t.className = 'tag'; t.textContent = a.duracao ? `${anxTipo(a.nome)} ${Math.round(a.duracao)}s` : anxTipo(a.nome); d.appendChild(t);
  return d;
}
function anxRender() {
  const box = $('#anexos'); box.innerHTML = '';
  box.classList.toggle('hidden', !ANX.lista.length);
  ANX.lista.forEach((a) => {
    const d = anxThumb(a);
    if (a.carregando) { d.classList.add('carregando'); const st = document.createElement('div'); st.className = 'st'; st.textContent = a.etapa || 'enviando'; d.appendChild(st); }
    if (a.erro) { d.classList.add('erro'); d.title = a.erro; const st = document.createElement('div'); st.className = 'st'; st.textContent = 'falhou'; d.appendChild(st); }
    const x = document.createElement('button'); x.className = 'x'; x.type = 'button'; x.textContent = '×'; x.title = 'Tirar';
    x.onclick = () => { ANX.lista = ANX.lista.filter((y) => y !== a); anxRender(); };
    d.appendChild(x); box.appendChild(d);
  });
}
function anxAdd(files) {
  [...files].forEach((f) => {
    const a = { nome: f.name || 'colado.png', carregando: true, etapa: 'enviando' };
    if (/^image\/(png|jpe?g|gif|webp)$/.test(f.type)) a.local = URL.createObjectURL(f);
    ANX.lista.push(a);
    const x = new XMLHttpRequest();
    x.open('POST', '/api/anexo'); x.setRequestHeader('x-jarvis', '1');
    x.upload.onprogress = (e) => { if (e.lengthComputable) { a.etapa = e.loaded < e.total ? Math.round(e.loaded / e.total * 100) + '%' : (anxTipo(a.nome) === 'foto' ? 'pronto' : 'analisando'); anxRender(); } };
    x.onload = () => {
      let r = {}; try { r = JSON.parse(x.responseText); } catch {}
      a.carregando = false;
      if (x.status === 200) Object.assign(a, { p: r.p, tipo: r.tipo, duracao: r.duracao }); else a.erro = r.detail || 'não deu para anexar';
      anxRender(); $('#input').focus();
    };
    x.onerror = () => { a.carregando = false; a.erro = 'sem conexão com o motor'; anxRender(); };
    const fd = new FormData(); fd.append('arquivo', f, f.name || 'colado.png'); x.send(fd);
  });
  anxRender();
}
$('#clipBtn').onclick = () => $('#clipFile').click();
$('#clipFile').onchange = (e) => { anxAdd(e.target.files); e.target.value = ''; };
$('#input').addEventListener('paste', (e) => {
  const fs = [...(e.clipboardData?.files || [])];
  if (fs.length) { e.preventDefault(); anxAdd(fs); }
});
{
  const col = $('#chat').parentElement; let n = 0;
  const temArq = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  col.addEventListener('dragenter', (e) => { if (!temArq(e)) return; e.preventDefault(); n++; col.classList.add('chat-drop'); });
  col.addEventListener('dragover', (e) => { if (temArq(e)) e.preventDefault(); });
  col.addEventListener('dragleave', () => { if (--n <= 0) { n = 0; col.classList.remove('chat-drop'); } });
  col.addEventListener('drop', (e) => { if (!temArq(e)) return; e.preventDefault(); e.stopPropagation(); n = 0; col.classList.remove('chat-drop'); anxAdd(e.dataTransfer.files); });
}

$('#composer').onsubmit = (e) => { e.preventDefault(); const i = $('#input'); if (ask(i.value) !== false) i.value = ''; };
$('#fileSel').onchange = (e) => { if (e.target.value) openFile(e.target.value); e.target.value = ''; };
$('#btnReload').onclick = reloadPreview;
function setMode(m) {
  S.mode = m;
  document.querySelectorAll('#seg button[data-mode]').forEach((x) => { const on = x.dataset.mode === m; x.classList.toggle('on', on); on ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current'); });
  $('#workBody').className = 'work-body mode-' + S.mode;
  window.CENTRAL?.abrir(m);
  if (S.mode === 'activity') { S.unseen = 0; $('#actBadge').classList.add('hidden'); }
  if (S.mode === 'meta') mountMeta();
  if (S.mode === 'estudio') loadEstudio();
}
document.querySelectorAll('#seg button[data-mode]').forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));

// Estúdio: galeria de tudo o que o Jarvis criou em Documentos/Jarvis/Marketing
const EST = { filtro: '', q: '', modelos: false, todos: [], vis: [], sel: -1, assinatura: '', pasta: '', pastas: [], selMode: false, marc: new Set(), fechados: new Set() };
const estTopo = (x) => x.p.includes('/') ? x.p.split('/')[0] : '';
const EST_NOME = { video: 'Vídeo', imagem: 'Arte', pdf: 'E-book / PDF', pagina: 'Página', audio: 'Áudio' };
const EST_IC = { video: '🎬', imagem: '🖼', pdf: '📕', pagina: '🌐', audio: '🎙' };
const estUrl = (p) => '/api/estudio/arquivo?p=' + encodeURIComponent(p);
const estMini = (x) => '/api/estudio/miniatura?p=' + encodeURIComponent(x.p) + '&v=' + Math.round(x.quando);
const estAgo = (t) => {
  const s = Date.now() / 1000 - t;
  if (s < 60) return 'agora'; if (s < 3600) return `há ${Math.floor(s / 60)} min`; if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  if (s < 172800) return 'ontem'; return new Date(t * 1000).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
};
const estTam = (b) => (b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
const estDur = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const estPasta = (x) => (x.pasta || 'Marketing').replace(/^_modelos$/, 'Modelos');
function estThumb(x) {
  const tipo = `<span class="est-type">${x.p.split('.').pop()}</span>`;
  const novo = Date.now() / 1000 - x.quando < 600 ? '<span class="est-new">NOVO</span>' : '';
  if (x.tipo === 'audio') return `<div class="est-th t-audio"><div class="wave">${Array.from({ length: 18 }, (_, i) => `<i style="height:${20 + Math.abs(Math.sin(i * 1.7 + x.tam)) * 80}%"></i>`).join('')}</div>${novo}${tipo}</div>`;
  const vid = x.tipo === 'video' ? `<video muted loop playsinline preload="none" data-src="${estUrl(x.p)}"></video><span class="est-badge" data-dur>▶</span>` : '';
  return `<div class="est-th t-${x.tipo}"><span class="ph">${EST_IC[x.tipo] || '•'}</span><img loading="lazy" src="${estMini(x)}" onerror="this.remove()">${vid}${novo}${tipo}</div>`;
}
async function loadEstudio(force) {
  let r; try { r = await (await fetch('/api/estudio/lista')).json(); } catch { return; }
  EST.todos = r.itens.filter((x) => EST_NOME[x.tipo]);
  EST.pastas = r.pastas || [];
  if (EST.pasta && !EST.pastas.includes(EST.pasta)) EST.pasta = '';
  estPastas();
  const q = EST.q.toLowerCase();
  const base = EST.todos.filter((x) => (EST.modelos || !x.p.startsWith('_modelos/')) && (!EST.filtro || x.tipo === EST.filtro) && (!q || x.p.toLowerCase().includes(q)));
  const vis = base.filter((x) => !EST.pasta || estTopo(x) === EST.pasta);
  for (const p of [...EST.marc]) if (!EST.todos.some((x) => x.p === p)) EST.marc.delete(p);
  const ass = [EST.filtro, q, EST.modelos, EST.pasta, EST.selMode, [...EST.marc].join(','), [...EST.fechados].join(','), EST.pastas.join(','), vis.map((x) => x.p + x.quando).join(',')].join('|');
  if (ass === EST.assinatura && !force) return;
  EST.assinatura = ass;
  const cont = {}; base.forEach((x) => { const t = estTopo(x); cont[t] = (cont[t] || 0) + 1; });
  const nomes = EST.pastas.filter((p) => cont[p] || p === EST.pasta);
  $('#estPastasBar').innerHTML = `<button data-p="" class="${EST.pasta ? '' : 'on'}"><b>Tudo</b><small>${base.length}</small></button>` +
    nomes.map((p) => `<button data-p="${escH(p)}" class="${p === EST.pasta ? 'on' : ''}"><b>${escH(p)}</b><small>${cont[p] || 0}</small></button>`).join('');
  $('#estPastasBar').querySelectorAll('button').forEach((b) => (b.onclick = () => { EST.pasta = b.dataset.p; loadEstudio(true); }));
  $('#estCard').classList.toggle('selecionando', EST.selMode);
  estSelBar();
  const selP = EST.vis[EST.sel]?.p;
  const grid = $('#estGrid');
  $('#estCount').textContent = vis.length ? `· ${vis.length} ${vis.length === 1 ? 'item' : 'itens'}` : '';
  // agrupa por projeto (pasta), projetos com novidade primeiro
  const grupos = {};
  for (const x of vis) (grupos[estPasta(x)] ||= []).push(x);
  const ordem = Object.entries(grupos).sort((a, b) => b[1][0].quando - a[1][0].quando);
  EST.vis = ordem.flatMap(([, l]) => l);
  EST.sel = selP ? EST.vis.findIndex((x) => x.p === selP) : -1;
  if (!vis.length) {
    grid.innerHTML = `<div class="est-empty"><div class="big">✨</div><b>${EST.todos.length ? 'Nada com esse filtro' : 'Seu estúdio está vazio'}</b><span>${EST.todos.length ? 'Tente outro filtro ou busca.' : 'Peça ao Jarvis: "faz um vídeo animado do meu produto", "cria um e-book sobre…" ou "monta uma página de oferta". Tudo o que ele criar aparece aqui.'}</span></div>`;
    return;
  }
  let k = 0;
  grid.innerHTML = ordem.map(([pasta, l]) => `<section class="est-sec${EST.fechados.has(pasta) ? ' fechada' : ''}" data-g="${escH(pasta)}"><div class="est-sec-h"><b>${escH(pasta)}</b><small>${l.length} ${l.length === 1 ? 'item' : 'itens'} · ${estAgo(l[0].quando)}</small></div><div class="est-cards">` +
    l.map((x) => `<div class="est-c${EST.marc.has(x.p) ? ' marc' : ''}" tabindex="0" data-i="${k++}"><span class="chk"></span>${estThumb(x)}<div class="est-cap"><span class="nm" title="${escH(x.nome)}">${escH(x.nome.replace(/\.[^.]+$/, ''))}</span><span class="ago">${EST_NOME[x.tipo]} · ${estAgo(x.quando)}</span></div></div>`).join('') +
    '</div></section>').join('');
  grid.querySelectorAll('.est-sec-h').forEach((h) => (h.onclick = () => {
    const g = h.parentElement.dataset.g; EST.fechados.has(g) ? EST.fechados.delete(g) : EST.fechados.add(g);
    h.parentElement.classList.toggle('fechada');
  }));
  grid.querySelectorAll('.est-c').forEach((el) => {
    el.onclick = () => {
      if (!EST.selMode) return abrirEst(+el.dataset.i);
      const p = EST.vis[+el.dataset.i].p; EST.marc.has(p) ? EST.marc.delete(p) : EST.marc.add(p);
      el.classList.toggle('marc', EST.marc.has(p)); estSelBar();
    };
    el.onkeydown = (e) => { if (e.key === 'Enter') abrirEst(+el.dataset.i); };
    const v = el.querySelector('video');
    if (v) {
      const b = el.querySelector('[data-dur]');
      el.onmouseenter = () => { if (!v.src) v.src = v.dataset.src; v.play().then(() => el.classList.add('playing')).catch(() => {}); };
      el.onmouseleave = () => { v.pause(); el.classList.remove('playing'); };
      v.onloadedmetadata = () => { b.textContent = '▶ ' + estDur(v.duration); };
    }
  });
}
function abrirEst(i) {
  const x = EST.vis[i]; if (!x) return;
  EST.sel = i;
  $('#estViewer').classList.remove('hidden');
  $('#estKind').textContent = EST_NOME[x.tipo];
  $('#estNome').textContent = x.nome;
  $('#estPost').hidden = !(x.tipo === 'video' || x.tipo === 'imagem');
  const ehModelo = x.p.startsWith('_modelos/');
  $('#estApagar').hidden = $('#estMover').hidden = ehModelo;
  estConfirmaReset($('#estApagar'));
  $('#estMover').innerHTML = estOpcoesMover('Mover para a pasta…', estTopo(x));
  $('#estEditar').hidden = x.tipo !== 'imagem' || ehModelo;
  $('#estUsar').hidden = ehModelo; $('#estUsar').innerHTML = window.CENTRAL?.opcoes(x.p) || '';
  const meta = [['Projeto', estPasta(x)], ['Tamanho', estTam(x.tam)], ['Criado', new Date(x.quando * 1000).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })]];
  const desenha = (extra = []) => { $('#estMeta').innerHTML = [...extra, ...meta].map(([a, b]) => `<dt>${a}</dt><dd>${escH(b)}</dd>`).join(''); };
  desenha();
  const u = estUrl(x.p) + '&v=' + Math.round(x.quando), st = $('#estStage');
  if (x.tipo === 'video') {
    st.innerHTML = `<video src="${u}" controls autoplay playsinline></video>`;
    const v = st.querySelector('video'); v.onloadedmetadata = () => desenha([['Duração', estDur(v.duration)], ['Formato', `${v.videoWidth}×${v.videoHeight}`]]);
  } else if (x.tipo === 'imagem') {
    st.innerHTML = `<img src="${u}">`; const im = st.querySelector('img'); im.onload = () => desenha([['Formato', `${im.naturalWidth}×${im.naturalHeight}`]]);
  } else if (x.tipo === 'audio') {
    st.innerHTML = `<audio src="${u}" controls autoplay></audio>`; const a = st.querySelector('audio'); a.onloadedmetadata = () => desenha([['Duração', estDur(a.duration)]]);
  } else if (x.tipo === 'pdf') st.innerHTML = `<iframe src="${u}#view=FitH"></iframe>`;
  else st.innerHTML = `<iframe src="${u}" sandbox="allow-scripts"></iframe>`;
}
function fecharEst() { $('#estViewer').classList.add('hidden'); $('#estStage').innerHTML = ''; EST.sel = -1; }
const estPasso = (d) => { if (EST.sel >= 0 && EST.vis.length) abrirEst((EST.sel + d + EST.vis.length) % EST.vis.length); };
document.querySelectorAll('#estFiltros button').forEach((b) => (b.onclick = () => {
  EST.filtro = b.dataset.t;
  document.querySelectorAll('#estFiltros button').forEach((x) => x.classList.toggle('on', x === b));
  loadEstudio(true);
}));
$('#estQ').oninput = (e) => { EST.q = e.target.value.trim(); loadEstudio(true); };
$('#estModelos').onchange = (e) => { EST.modelos = e.target.checked; loadEstudio(true); };
$('#estClose').onclick = fecharEst;

// ---- apagar (vai para a Lixeira do Mac) e mover entre pastas
const estJSON = (rota, body) => fetch(rota, { method: 'POST', headers: { 'content-type': 'application/json', 'x-jarvis': '1' }, body: JSON.stringify(body) }).then((r) => r.json()).catch(() => ({ ok: false, erros: ['sem conexão com o motor'] }));
function estOpcoesMover(titulo, atual = '') {
  return `<option value="">${titulo}</option>` + EST.pastas.filter((p) => p !== atual).map((p) => `<option value="${escH(p)}">📁 ${escH(p)}</option>`).join('') + '<option value="__nova">＋ Nova pasta…</option>';
}
function estConfirmaReset(b) { clearTimeout(b._t); b.classList.remove('confirma'); b.textContent = b.dataset.txt || (b.dataset.txt = b.textContent); }
function estConfirma(b, acao) {  // 1º clique pede confirmação, 2º executa
  if (!b.classList.contains('confirma')) {
    b.dataset.txt = b.dataset.txt || b.textContent; b.classList.add('confirma'); b.textContent = 'Clique de novo para confirmar';
    b._t = setTimeout(() => estConfirmaReset(b), 4000); return;
  }
  estConfirmaReset(b); acao();
}
async function estApagar(ps) {
  const r = await estJSON('/api/estudio/apagar', { ps });
  if (r.erros?.length) alert('Não deu para apagar:\n' + r.erros.join('\n'));
  ps.forEach((p) => EST.marc.delete(p));
  return r;
}
async function estMover(ps, sel) {
  let pasta = sel.value; sel.value = '';
  if (!pasta) return;
  if (pasta === '__nova') {
    const inp = document.createElement('input'); inp.className = 'est-q'; inp.placeholder = 'Nome da pasta e Enter';
    sel.replaceWith(inp); inp.focus();
    pasta = await new Promise((ok) => { inp.onkeydown = (e) => { if (e.key === 'Enter') ok(inp.value.trim()); if (e.key === 'Escape') ok(''); }; inp.onblur = () => ok(inp.value.trim()); });
    inp.replaceWith(sel);
    if (!pasta) return;
  }
  const r = await estJSON('/api/estudio/mover', { ps, pasta });
  if (!r.ok) { alert('Não deu para mover: ' + (r.detail || 'erro')); return; }
  ps.forEach((p) => EST.marc.delete(p));
  return r;
}
$('#estApagar').onclick = (e) => estConfirma(e.currentTarget, async () => {
  const x = EST.vis[EST.sel]; if (!x) return;
  const i = EST.sel; await estApagar([x.p]); await loadEstudio(true);
  if (EST.vis.length) abrirEst(Math.min(i, EST.vis.length - 1)); else fecharEst();
});
$('#estMover').onchange = async (e) => {
  const x = EST.vis[EST.sel]; if (!x) return;
  const r = await estMover([x.p], e.target); if (!r) return;
  await loadEstudio(true); const i = EST.vis.findIndex((y) => y.p === r.movidos[0]); if (i >= 0) abrirEst(i);
};
function estSelBar() {
  const n = EST.marc.size;
  $('#estSelBar').classList.toggle('hidden', !EST.selMode);
  $('#estSelN').textContent = n ? `${n} selecionado${n > 1 ? 's' : ''}` : 'Clique nos itens para escolher';
  $('#estSelApagar').disabled = $('#estSelMover').disabled = !n;
  if (document.activeElement !== $('#estSelMover')) $('#estSelMover').innerHTML = estOpcoesMover('Mover para…');
  $('#estSelB').classList.toggle('on', EST.selMode);
}
$('#estSelB').onclick = () => { EST.selMode = !EST.selMode; EST.marc.clear(); loadEstudio(true); };
$('#estSelSair').onclick = () => { EST.selMode = false; EST.marc.clear(); loadEstudio(true); };
$('#estSelApagar').onclick = (e) => estConfirma(e.currentTarget, async () => { await estApagar([...EST.marc]); await loadEstudio(true); });
$('#estSelMover').onchange = async (e) => { await estMover([...EST.marc], e.target); loadEstudio(true); };
$('#estPrevB').onclick = () => estPasso(-1);
$('#estNextB').onclick = () => estPasso(1);
const estPost = (rota) => { const x = EST.vis[EST.sel]; if (x) fetch(rota, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ p: x.p }) }); };
$('#estEditar').onclick = () => { const x = EST.vis[EST.sel]; if (x) window.CENTRAL?.escrever(`Edita a imagem "${x.p}": `, 'caio'); };
$('#estUsar').onchange = (e) => { const x = EST.vis[EST.sel]; if (x && e.target.value) window.CENTRAL?.anexar(e.target.value, x.p); };
$('#estFinder').onclick = () => estPost('/api/estudio/finder');
$('#estAbrir').onclick = () => estPost('/api/estudio/abrir');
$('#estPost').onclick = () => { const x = EST.vis[EST.sel]; if (x) ask(`Prepara um post no Instagram com o arquivo ~/Documents/Jarvis/Marketing/${x.p}: escreve a legenda, sugere o horário e deixa montado no Business Suite.`); };
document.addEventListener('keydown', (e) => {
  if (S.mode !== 'estudio' || $('#estViewer').classList.contains('hidden') || e.target.tagName === 'INPUT') return;
  if (e.key === 'Escape') { e.stopPropagation(); fecharEst(); }
  if (e.key === 'ArrowRight') estPasso(1);
  if (e.key === 'ArrowLeft') estPasso(-1);
}, true);
setInterval(() => { if (S.mode === 'estudio' && !document.hidden) loadEstudio(); }, 4000);

// adicionar fotos e vídeos do Artur (botão ou arrastar para a aba)
function estPastas() {
  const sel = $('#estDest'), atual = sel.value || 'Meus arquivos';
  const pastas = [...new Set(['Meus arquivos', ...(EST.extras || []), ...EST.pastas.filter((p) => p !== 'Anexos')])];
  if (document.activeElement === sel) return;
  const alvo = (EST.pasta && EST.pasta !== 'Anexos') ? EST.pasta : atual;
  sel.innerHTML = pastas.map((p) => `<option${p === alvo ? ' selected' : ''}>${escH(p)}</option>`).join('') + '<option value="__nova">Nova pasta…</option>';
}
$('#estDest').onchange = (e) => {
  if (e.target.value !== '__nova') return;
  e.target.value = 'Meus arquivos'; e.target.classList.add('hidden');
  const n = $('#estNova'); n.value = ''; n.classList.remove('hidden'); n.focus();
};
$('#estNova').onkeydown = (e) => {
  if (e.key !== 'Enter' && e.key !== 'Escape') return;
  if (e.key === 'Escape') e.target.value = '';
  const nome = e.key === 'Enter' ? e.target.value.replace(/[^\w\s\-À-ÿ]/g, '').trim() : '';
  e.target.classList.add('hidden'); $('#estDest').classList.remove('hidden');
  if (nome) { EST.extras = [...new Set([...(EST.extras || []), nome])]; estPastas(); $('#estDest').value = nome; }
};
$('#estNova').onblur = (e) => e.target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
// arquivo solto fora do Estúdio não pode "abrir" e tirar o app da tela
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => e.preventDefault());
function estEnviaUm(f, pasta, i, total) {
  return new Promise((ok) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/estudio/enviar?pasta=' + encodeURIComponent(pasta));
    x.setRequestHeader('x-jarvis', '1');
    x.upload.onprogress = (e) => { if (e.lengthComputable) $('#estUpBar').style.width = Math.round((i + e.loaded / e.total) / total * 100) + '%'; };
    x.onload = () => { let r = {}; try { r = JSON.parse(x.responseText); } catch {} ok(x.status === 200 ? { ok: true, p: r.p } : { ok: false, erro: r.detail || 'falhou' }); };
    x.onerror = () => ok({ ok: false, erro: 'sem conexão com o motor' });
    const fd = new FormData(); fd.append('arquivo', f); x.send(fd);
  });
}
async function estEnviar(files) {
  files = [...files]; if (!files.length) return;
  const pasta = $('#estDest').value && $('#estDest').value !== '__nova' ? $('#estDest').value : 'Meus arquivos';
  const up = $('#estUp'); up.classList.remove('hidden'); $('#estUpBar').style.width = '0';
  const erros = []; let ultimo = null;
  for (let i = 0; i < files.length; i++) {
    $('#estUpTxt').textContent = `Adicionando ${i + 1} de ${files.length}: ${files[i].name}`;
    const r = await estEnviaUm(files[i], pasta, i, files.length);
    if (r.ok) ultimo = r.p; else erros.push(`${files[i].name}: ${r.erro}`);
  }
  $('#estUpTxt').textContent = erros.length ? `Não deu para adicionar: ${erros.join(' · ')}` : `${files.length} ${files.length === 1 ? 'arquivo adicionado' : 'arquivos adicionados'} em ${pasta}`;
  $('#estUpBar').style.width = '100%';
  setTimeout(() => up.classList.add('hidden'), erros.length ? 7000 : 2500);
  await loadEstudio(true);
  if (ultimo && files.length === 1) { const i = EST.vis.findIndex((x) => x.p === ultimo); if (i >= 0) abrirEst(i); }
}
$('#estAdd').onclick = () => $('#estFile').click();
$('#estFile').onchange = (e) => { estEnviar(e.target.files); e.target.value = ''; };
{
  const card = $('#estCard'); let n = 0;
  const temArq = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  card.addEventListener('dragenter', (e) => { if (!temArq(e)) return; e.preventDefault(); n++; $('#estDrop').classList.remove('hidden'); });
  card.addEventListener('dragover', (e) => { if (temArq(e)) e.preventDefault(); });
  card.addEventListener('dragleave', () => { if (--n <= 0) { n = 0; $('#estDrop').classList.add('hidden'); } });
  card.addEventListener('drop', (e) => { if (!temArq(e)) return; e.preventDefault(); n = 0; $('#estDrop').classList.add('hidden'); estEnviar(e.dataTransfer.files); });
}
$('#estPedir').onclick = () => {
  const x = EST.vis[EST.sel]; if (!x) return;
  const i = $('#input'); i.value = `Usando o arquivo ~/Documents/Jarvis/Marketing/${x.p}: `; i.focus();
};

// Instagram/Facebook: o Meta Business Suite embutido (login guardado na sessão persist:meta)
function mountMeta() {
  const box = $('#metaBody');
  if (box.firstChild) return;
  if (!navigator.userAgent.includes('Electron')) { box.innerHTML = '<div class="empty"><div class="empty-title">Instagram</div><div>Abra pelo app Jarvis para ver o Business Suite aqui.</div></div>'; return; }
  box.innerHTML = '<webview id="meta" src="https://business.facebook.com/latest/home" partition="persist:meta" allowpopups></webview>';
  const w = () => $('#meta');
  $('#metaBack').onclick = () => { if (w().canGoBack()) w().goBack(); };
  $('#metaHome').onclick = () => w().loadURL('https://business.facebook.com/latest/home');
  $('#metaNew').onclick = () => w().loadURL('https://business.facebook.com/latest/composer/');
}
document.addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, select, textarea, button, summary, a, [contenteditable], [tabindex]') || window.CENTRAL?.ocupada()) return;
  if (e.code === 'Space') { e.preventDefault(); startListening(); }
  if (e.code === 'Escape') $('#btnStop').click();
});
speechSynthesis.getVoices();

const EFF_PT = { low: 'Baixo', medium: 'Médio', high: 'Alto', xhigh: 'Muito alto', max: 'Máximo' };
async function loadBrain() {
  try {
    const a = await (await fetch('/api/ajustes')).json();
    $('#selModel').innerHTML = Object.entries(a.models).map(([k, v]) => `<option value="${k}"${k === a.model ? ' selected' : ''}>${v}</option>`).join('');
    $('#selEffort').innerHTML = a.efforts.map((e) => `<option value="${e}"${e === a.effort ? ' selected' : ''}>${EFF_PT[e] || e}</option>`).join('');
  } catch { /* motor offline */ }
}
const saveBrain = async () => {
  await fetch('/api/ajustes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: $('#selModel').value, effort: $('#selEffort').value }) });
};
$('#selModel').onchange = saveBrain;
$('#selEffort').onchange = saveBrain;

// WhatsApp embutido (só dentro do app Jarvis: a sessão fica guardada, o QR code é só uma vez)
function mountWhatsApp() {
  const box = $('#waCard');
  if (!navigator.userAgent.includes('Electron')) { box.innerHTML = '<div class="empty"><div class="empty-title">WhatsApp</div><div>Abra pelo app Jarvis para ver o WhatsApp aqui.</div></div>'; return; }
  box.innerHTML = '<webview id="wa" src="https://web.whatsapp.com/" partition="persist:whatsapp" allowpopups></webview>';
  $('#waReload').onclick = () => $('#wa').reload();
}

// E-mail: o webmail embutido (para o Artur ver) + a conexão IMAP do Jarvis (para o cérebro ler)
const MAILS = {
  jarvis: ['', 'Gmail (abre no Safari): 1) ligue a <a href="https://myaccount.google.com/signinoptions/twosv" data-mail>Verificação em duas etapas</a>. Sem ela o Google diz que a conta não tem senha de app. 2) Depois abra <a href="https://myaccount.google.com/apppasswords" data-mail>Senhas de app</a>, crie uma chamada Jarvis, copie e cole aqui. Outlook: <a href="https://account.live.com/proofs/AppPassword" data-mail>senhas de app da Microsoft</a>. iCloud: <a href="https://account.apple.com/account/manage" data-mail>Conta Apple</a> › Senhas específicas de app.'],
  gmail: ['https://mail.google.com/mail/', ''],
  outlook: ['https://outlook.live.com/mail/', 'Na Microsoft: <a href="https://account.live.com/proofs/AppPassword" data-mail>Senhas de app</a> (precisa da verificação em duas etapas ligada).'],
  icloud: ['https://www.icloud.com/mail/', 'Na Apple: <a href="https://account.apple.com/account/manage" data-mail>Conta Apple</a> › Senhas específicas de app.'],
  yahoo: ['https://mail.yahoo.com/', 'No Yahoo: <a href="https://login.yahoo.com/account/security" data-mail>Segurança da conta</a> › Gerar senha de app.'],
};
async function mailStatus() {
  const st = $('#mailStat'); st.className = 'mail-stat'; st.textContent = 'verificando…';
  try {
    const r = await (await fetch('/api/email/status')).json();
    if (!r.address) { st.textContent = 'Jarvis ainda sem acesso'; $('#mailLinkBtn').textContent = 'Conectar ao Jarvis'; return; }
    st.textContent = r.ok ? `Jarvis lendo ${r.address} · ${r.naoLidos} não lidos` : `${r.address}: ${r.erro}`;
    st.classList.add(r.ok ? 'ok' : 'bad');
    $('#mailLinkBtn').textContent = r.ok ? 'Trocar conta' : 'Conectar de novo';
    if (r.address) $('#mailAddr').value = r.address;
  } catch { st.textContent = 'motor desligado'; }
}
// caixa de entrada própria: o Jarvis lê pela senha de app (IMAP), sem login do Google dentro do app
const escH = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let inboxSeq = 0;
async function loadInbox() {
  if ($('#inbox').classList.contains('hidden')) return;
  const my = ++inboxSeq, box = $('#inboxList');
  box.innerHTML = '<div class="inbox-empty">Buscando os e-mails…</div>';
  try {
    const q = $('#inboxQ').value.trim();
    const r = await fetch(`/api/email/caixa?n=50&nao_lidos=${$('#inboxUnread').checked ? 1 : 0}&q=${encodeURIComponent(q)}`);
    const j = await r.json(); if (my !== inboxSeq) return;
    if (!r.ok) { box.innerHTML = `<div class="inbox-empty">${escH(j.erro)}<br><br><button class="mail-btn" onclick="document.getElementById('mailLinkBtn').click()">Conectar ao Jarvis</button></div>`; return; }
    box.innerHTML = j.itens.length ? j.itens.map((m) => `<button class="inbox-row${m.novo ? ' novo' : ''}" data-id="${escH(m.id)}"><b>${escH(m.de.replace(/<[^>]*>/, '').trim() || m.de)}</b><span>${escH(m.data)}</span><i>${escH(m.assunto)}</i></button>`).join('') : '<div class="inbox-empty">Nenhum e-mail aqui.</div>';
  } catch { if (my === inboxSeq) box.innerHTML = '<div class="inbox-empty">O motor do Jarvis não respondeu.</div>'; }
}
$('#inboxList').onclick = async (e) => {
  const b = e.target.closest('.inbox-row'); if (!b) return;
  document.querySelectorAll('.inbox-row.on').forEach((x) => x.classList.remove('on')); b.classList.add('on');
  const rd = $('#inboxRead'); rd.innerHTML = '<div class="inbox-empty">Abrindo…</div>';
  try {
    const r = await fetch('/api/email/mensagem/' + encodeURIComponent(b.dataset.id)); const m = await r.json();
    if (!r.ok) { rd.innerHTML = `<div class="inbox-empty">${escH(m.erro)}</div>`; return; }
    rd.innerHTML = `<h3>${escH(m.assunto)}</h3><div class="inbox-meta">${escH(m.de)}<br>para ${escH(m.para)} · ${escH(m.data)}</div>`
      + (m.anexos.length ? `<div class="inbox-meta">📎 ${m.anexos.map(escH).join(', ')}</div>` : '')
      + `<div class="inbox-acts"><button class="mail-btn" data-ask="resumo">Jarvis, resume</button><button class="mail-btn" data-ask="resposta">Jarvis, responde</button></div><pre class="inbox-text">${escH(m.texto)}</pre>`;
    rd.querySelectorAll('[data-ask]').forEach((x) => (x.onclick = () => {
      const de = m.de.replace(/<[^>]*>/, '').trim() || m.de;
      $('#input').value = x.dataset.ask === 'resumo' ? `Resume o e-mail ${m.id} de ${de} ("${m.assunto}").` : `Prepara um rascunho de resposta para o e-mail ${m.id} de ${de} ("${m.assunto}"): `;
      $('#input').focus();
      if (x.dataset.ask === 'resumo') $('#composer').requestSubmit();
    }));
  } catch { rd.innerHTML = '<div class="inbox-empty">O motor do Jarvis não respondeu.</div>'; }
};

function mountMail() {
  let prov = localStorage.getItem('jarvis.mail') || 'jarvis';
  if (prov === 'gmail' || !MAILS[prov]) prov = 'jarvis';
  $('#mailProv').value = prov;
  const load = (k) => {
    const [url] = MAILS[k] || MAILS.jarvis;
    $('#mailHelp').innerHTML = MAILS.jarvis[1];
    const own = k === 'jarvis';
    $('#inbox').classList.toggle('hidden', !own); $('#mailWeb').classList.toggle('hidden', own);
    $('#mailBack').hidden = own; $('#mailHome').hidden = own;
    if (own) { $('#mailWeb').innerHTML = ''; loadInbox(); return; }
    if (!navigator.userAgent.includes('Electron')) { $('#mailWeb').innerHTML = '<div class="empty"><div>Abra pelo app Jarvis para ver o e-mail aqui.</div></div>'; return; }
    $('#mailWeb').innerHTML = `<webview id="mailView" src="${url}" partition="persist:email" allowpopups></webview>`;
  };
  load(prov);
  $('#mailBack').onclick = () => { const v = $('#mailView'); if (v && v.canGoBack()) v.goBack(); };
  $('#mailHome').onclick = () => { const v = $('#mailView'); if (v) v.loadURL((MAILS[$('#mailProv').value] || MAILS.gmail)[0]); };
  $('#mailOut').onclick = () => {
    const k = $('#mailProv').value, addr = ($('#mailAddr').value || '').toLowerCase();
    const url = k !== 'jarvis' ? MAILS[k][0] : /outlook|hotmail|live\./.test(addr) ? MAILS.outlook[0] : /icloud|me\.com/.test(addr) ? MAILS.icloud[0] : /yahoo/.test(addr) ? MAILS.yahoo[0] : MAILS.gmail[0];
    window.open(url);
  };
  let qT = 0;
  $('#inboxQ').oninput = () => { clearTimeout(qT); qT = setTimeout(loadInbox, 450); };
  $('#inboxUnread').onchange = loadInbox;
  $('#inboxReload').onclick = loadInbox;
  $('#mailProv').onchange = () => { localStorage.setItem('jarvis.mail', $('#mailProv').value); load($('#mailProv').value); };
  $('#mailLinkBtn').onclick = () => { $('#mailForm').classList.toggle('hidden'); $('#mailErr').textContent = ''; $('#mailAddr').focus(); };
  $('#mailCancel').onclick = () => { $('#mailForm').classList.add('hidden'); $('#mailPass').value = ''; };
  // páginas de conta (Google, Microsoft, Apple) abrem no navegador de verdade
  $('#mailHelp').onclick = (e) => { const a = e.target.closest('a[data-mail]'); if (!a) return; e.preventDefault(); window.open(a.href); };
  $('#mailForm').onsubmit = async (e) => {
    e.preventDefault();
    $('#mailGo').disabled = true; $('#mailErr').textContent = 'Conectando…';
    try {
      const r = await fetch('/api/email/conectar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endereco: $('#mailAddr').value, senha: $('#mailPass').value }) });
      const j = await r.json();
      if (!r.ok) { $('#mailErr').textContent = j.erro || 'Não deu certo.'; return; }
      $('#mailPass').value = ''; $('#mailForm').classList.add('hidden'); mailStatus(); loadInbox();
    } catch { $('#mailErr').textContent = 'O motor do Jarvis não respondeu.'; }
    finally { $('#mailGo').disabled = false; }
  };
  // login do Google (OAuth): abre no Safari e o Jarvis espera a volta
  $('#gGo').onclick = async () => {
    const f = $('#gJson').files[0];
    if (!f) { $('#gErr').textContent = 'Escolha primeiro o arquivo JSON do cliente OAuth.'; return; }
    $('#gErr').textContent = 'Abrindo o login do Google no Safari…';
    try {
      const r = await fetch('/api/email/google/iniciar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ cliente: await f.text() }) });
      const j = await r.json();
      if (!r.ok) { $('#gErr').textContent = j.erro; return; }
      window.open(j.url);
      $('#gErr').textContent = 'Entre com a sua conta no Safari e permita o acesso. Esperando…';
      const t0 = Date.now();
      const tick = async () => {
        const e = await (await fetch('/api/email/google/estado')).json();
        if (e.fase === 'ok') { $('#gErr').textContent = ''; $('#mailForm').classList.add('hidden'); mailStatus(); loadInbox(); return; }
        if (e.fase === 'erro') { $('#gErr').textContent = e.erro; return; }
        if (Date.now() - t0 < 600000) setTimeout(tick, 2000); else $('#gErr').textContent = 'O tempo acabou. Tente de novo.';
      };
      setTimeout(tick, 2000);
    } catch { $('#gErr').textContent = 'O motor do Jarvis não respondeu.'; }
  };
  mailStatus();
}

(async function init() {
  connect();
  mountWhatsApp();
  mountMail();
  loadBrain();
  try {
    S.cfg = await (await fetch('/api/config')).json();
    refreshConvs();
    const set = (id, cls, tip) => { $(id).classList.add(cls); return tip; };
    $('#health').title = [
      set('#hClaude', S.cfg.claude ? 'ok' : 'bad', S.cfg.claude ? 'Cérebro: Claude Code ✓' : 'Cérebro: não achei o Claude Code'),
      set('#hVoice', S.cfg.tts ? 'ok' : 'warn', S.cfg.tts ? 'Voz: Kokoro ✓' : 'Voz: a do sistema'),
      set('#hVault', 'ok', 'Memória: Obsidian ✓ (' + S.cfg.vault + ')'),
    ].join('\n');
  } catch { /* motor offline */ }
  await refreshProjects();
  await refreshConvs();
  const mine = (S.convApps || []).find(hasPreview);
  if (mine) selectProject(mine);
  requestAnimationFrame(frame);
  checkEmail();
  if (navigator.userAgent.includes('Electron')) {
    document.body.classList.add('in-app');
    setTimeout(boot, 900);
  }
})();
