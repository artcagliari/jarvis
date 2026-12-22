// Central de conteúdo: Hoje, Equipe, Roteiros (quadro) e Calendário.
// O detalhe de um roteiro fica em roteiro.js e as lives em lives.js.
const C = { d: null, view: 'hoje', aberto: null, aba: 'roteiro', canal: '', mes: null, pend: false, live: null };
const ETAPAS = { ideia: 'Ideias', roteiro: 'Roteiro', gravar: 'Gravar', editar: 'Editar', agendar: 'Pronto para postar', publicado: 'Publicado' };
const COR_ETAPA = { ideia: '#8b7bff', roteiro: '#ff8fb1', gravar: '#ffb547', editar: '#3fd6ff', agendar: '#4be3a0', publicado: '#64748a' };
const FORMATO = { reels: 'Vídeo curto', carrossel: 'Carrossel', story: 'Story', post: 'Post', video: 'Vídeo longo', live: 'Live' };
const CANAL = { instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', linkedin: 'LinkedIn', facebook: 'Facebook' };
const cent = () => $('#central');
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dia = (s) => new Date(s + 'T12:00');
const hojeISO = () => iso(new Date());
const somaDias = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const dataCurta = (s) => { if (!s) return ''; const n = Math.round((dia(s) - dia(hojeISO())) / 864e5); return n === 0 ? 'hoje' : n === 1 ? 'amanhã' : n === -1 ? 'ontem' : dia(s).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, ''); };
const quandoTxt = (c) => (c.data ? dataCurta(c.data) + (c.hora ? ` às ${c.hora}` : '') : 'sem data');
const membro = (id) => C.d?.equipe.find((p) => p.id === id);
const avatar = (p, cls = '') => `<span class="av ${cls}" style="--c:${p.cor}" aria-hidden="true">${escH(p.nome[0])}</span>`;
const pilula = (e) => `<span class="etp" style="--c:${COR_ETAPA[e]}">${ETAPAS[e]}</span>`;
const canaisTxt = (c) => (c.canais || []).map((x) => CANAL[x]).join(' + ');

// ------------------------------------------------------------ dados
async function cPost(rota, corpo) {
  const r = await fetch('/api/central/' + rota, { method: 'POST', headers: { 'content-type': 'application/json', 'x-jarvis': '1' }, body: JSON.stringify(corpo || {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { avisar(j.detail || 'Não consegui salvar.'); throw new Error(j.detail || r.status); }
  return j;
}
async function carregar() {
  try { C.d = await (await fetch('/api/central')).json(); } catch { return; }
  estCriar();
  desenhar();
}
const achar = (col, id) => C.d?.[col].find((x) => x.id === id);
async function salvar(col, dados) {
  const antes = dados.id && achar(col, dados.id);
  if (antes) Object.assign(antes, dados);  // a tela já conta com a mudança: um clique logo em seguida não desfaz o que foi digitado
  let d; try { d = await cPost(col, dados); } catch (e) { carregar(); throw e; }
  const i = C.d[col].findIndex((x) => x.id === d.id);
  i >= 0 ? (C.d[col][i] = d) : C.d[col].push(d);
  return d;
}
let avisoT;
function avisar(txt, botao, acao) {
  const a = $('#aviso'); clearTimeout(avisoT);
  a.innerHTML = `<span>${escH(txt)}</span>${botao ? `<button>${escH(botao)}</button>` : ''}`;
  if (botao) a.querySelector('button').onclick = () => { a.classList.add('hidden'); acao(); };
  a.classList.remove('hidden');
  avisoT = setTimeout(() => a.classList.add('hidden'), botao ? 8000 : 3500);
}
async function apagarItem(col, id) {
  const d = await cPost(`${col}/${id}/apagar`);
  C.d[col] = C.d[col].filter((x) => x.id !== id); C.aberto = null; desenhar();
  avisar(`"${d.titulo}" foi apagado.`, 'Desfazer', async () => { C.d[col].push(await cPost(`${col}/${id}/restaurar`)); desenhar(); });
}

// ------------------------------------------------------------ conversar com a equipe
function falarCom(id) {
  S.agente = id || null;
  const p = membro(id), f = $('#falando');
  f.classList.toggle('hidden', !id);
  if (id) {
    f.innerHTML = (p ? `${avatar(p, 'mini')}<span>Falando com <b>${escH(p.nome)}</b>, ${escH(p.papel.toLowerCase())}</span>` : '<span>Reunião com <b>a equipe toda</b></span>') + '<button title="Voltar a falar com o Jarvis" aria-label="Voltar a falar com o Jarvis">✕</button>';
    f.querySelector('button').onclick = () => { falarCom(null); if (C.view === 'equipe') desenhar(); };
  }
  $('#input').placeholder = p ? `Fala com ${p.nome}…` : id ? 'Qual é o assunto da reunião?' : 'Fala ou escreve…';
}
function pedir(texto, agente = null) {
  if (S.state === 'thinking') { avisar('Espera eu terminar o pedido atual.'); return; }
  mostrarChat(true); falarCom(agente); ask(texto);
  if (C.view === 'equipe') desenhar();
}
function escrever(texto, agente) { mostrarChat(true); falarCom(agente); const i = $('#input'); i.value = texto; i.focus(); if (C.view === 'equipe') desenhar(); }
function mostrarChat(sim) {
  document.body.classList.toggle('sem-chat', !sim);
  $('#railChat').setAttribute('aria-pressed', String(!sim));
  try { localStorage.setItem('jarvis:sem-chat', sim ? '' : '1'); } catch { /* sem memória */ }
}
$('#railChat').onclick = () => mostrarChat(document.body.classList.contains('sem-chat'));

// ------------------------------------------------------------ o que fazer agora
function passoDe(c) {
  const h = hojeISO(), falta = c.data ? Math.round((dia(c.data) - dia(h)) / 864e5) : 99;
  const base = { ideia: ['Transformar em roteiro', 'roteiro'], roteiro: ['Revisar o roteiro', 'roteiro'], gravar: ['Gravar', 'gravar'], editar: ['Editar', 'editar'], agendar: ['Postar', 'postar'] }[c.etapa];
  if (c.etapa === 'publicado') {
    if (Object.keys(c.resultados || {}).length || Date.now() / 1000 - (c.publicado_em || 0) < 1728e2) return null;
    return { c, txt: 'Anotar os números', aba: 'resultado', peso: 40 };
  }
  const ordem = { agendar: 0, editar: 1, gravar: 2, roteiro: 3, ideia: 6 }[c.etapa];
  return { c, txt: base[0], aba: base[1], peso: (falta <= 0 ? -20 : falta < 90 ? falta * 3 : 60) + ordem, atrasado: falta < 0 };
}
const fila = () => C.d.conteudos.map(passoDe).filter(Boolean).sort((a, b) => a.peso - b.peso);

// ------------------------------------------------------------ telas
const TELAS = {
  hoje() {
    const d = C.d, f = fila(), p = f[0], h = new Date().getHours(), seg = somaDias(new Date(), -((new Date().getDay() + 6) % 7));
    const semana = [...Array(7)].map((_, i) => iso(somaDias(seg, i)));
    const feitos = d.conteudos.filter((c) => c.etapa === 'publicado' && c.publicado_em && semana.includes(iso(new Date(c.publicado_em * 1000)))).length, meta = d.marca.meta_semana || 3;
    const ideias = d.conteudos.filter((c) => c.etapa === 'ideia').slice(0, 3), falta = d.marca.a_confirmar || [];
    return `<header class="c-top"><div><h1>${h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}, Artur</h1><p>${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div>
      <div class="grow"></div><button class="b" data-a="reuniao">Reunir a equipe</button><button class="b pri" data-a="ideias">Quero ideias</button></header>
    <div class="hoje">
      <div class="col">
        ${p ? `<section class="agora" style="--c:${COR_ETAPA[p.c.etapa]}"><small>${p.atrasado ? 'Passou da data' : 'Comece por aqui'}</small><h2>${escH(p.txt)}: ${escH(p.c.titulo)}</h2>
          <p>${escH(p.c.gancho || p.c.porque || 'Peça para a equipe completar este conteúdo.')}</p>
          <div class="lin"><button class="b pri" data-a="abrir" data-id="${p.c.id}" data-aba="${p.aba}">Abrir passo a passo</button><span class="mut">${escH([quandoTxt(p.c), p.c.esforco].filter(Boolean).join(' · '))}</span></div></section>`
    : '<section class="agora"><small>Tudo limpo</small><h2>Nenhum conteúdo na fila</h2><p>Peça ideias para a equipe e escolha uma para começar.</p><div class="lin"><button class="b pri" data-a="ideias">Quero ideias</button></div></section>'}
        <section><h3>Próximos passos</h3>${f.slice(1, 6).map((x) => `<button class="linha" data-a="abrir" data-id="${x.c.id}" data-aba="${x.aba}"><i class="pt" style="--c:${COR_ETAPA[x.c.etapa]}"></i><span><b>${escH(x.c.titulo)}</b><small>${escH(x.txt)}</small></span><em class="${x.atrasado ? 'atr' : ''}">${escH(quandoTxt(x.c))}</em></button>`).join('') || '<p class="mut">Nada esperando por você.</p>'}</section>
      </div>
      <div class="col">
        <section><h3>Sua semana <em>${feitos} de ${meta} publicados</em></h3><div class="semana">${semana.map((s) => { const it = [...d.conteudos, ...d.projetos].filter((c) => c.data === s); return `<button data-a="ir" data-m="calendario" class="${s === hojeISO() ? 'on' : ''}" aria-label="${dataCurta(s)}, ${it.length} itens"><small>${dia(s).toLocaleDateString('pt-BR', { weekday: 'narrow' })}</small><b>${dia(s).getDate()}</b><span>${it.slice(0, 3).map((c) => `<i class="pt" style="--c:${c.blocos ? '#ff6b78' : COR_ETAPA[c.etapa] || '#ff6b78'}"></i>`).join('')}</span></button>`; }).join('')}</div></section>
        ${falta.length ? `<section class="conhecer"><h3>A equipe quer te conhecer</h3><p>${escH(falta[0])}</p><button class="b" data-a="responder">Responder agora</button><small class="mut">${falta.length > 1 ? `mais ${falta.length - 1} depois desta` : 'só falta esta'}</small></section>` : ''}
        <section><h3>Ideias esperando <button class="lk" data-a="ir" data-m="quadro">ver quadro</button></h3>${ideias.map((c) => `<button class="linha" data-a="abrir" data-id="${c.id}" data-aba="roteiro"><span><b>${escH(c.titulo)}</b><small>${escH(c.gancho || '')}</small></span></button>`).join('') || '<p class="mut">Sem ideias guardadas.</p>'}</section>
        <section><h3>Radar <button class="lk" data-a="radar">pesquisar agora</button></h3>${d.radar.slice(-3).reverse().map((r) => `<div class="linha fixa"><span><b>${r.url ? `<a href="${escH(r.url)}" target="_blank" rel="noreferrer">${escH(r.titulo)}</a>` : escH(r.titulo)}</b><small>${escH(r.usar || r.porque || '')}</small></span><button class="x" data-a="apagar" data-col="radar" data-id="${r.id}" aria-label="Apagar do Radar">✕</button></div>`).join('') || '<p class="mut">O Téo guarda aqui o que achar de bom, com a fonte.</p>'}</section>
      </div>
    </div>`;
  },

  equipe() {
    const m = C.d.marca, linha = (k, r, dica) => `<label><span>${r}</span><textarea rows="2" data-marca="${k}" placeholder="${dica}">${escH(Array.isArray(m[k]) ? m[k].join('\n') : m[k] || '')}</textarea></label>`;
    return `<header class="c-top"><div><h1>Sua equipe</h1><p>Clique em um pedido pronto ou converse. O que eles fizerem aparece nas outras telas.</p></div><div class="grow"></div><button class="b pri" data-a="reuniao">Reunir a equipe</button></header>
    <div class="time">${C.d.equipe.map((p) => `<article class="${S.agente === p.id ? 'on' : ''}" style="--c:${p.cor}"><div class="lin">${avatar(p)}<div><h2>${escH(p.nome)}</h2><small>${escH(p.papel)}</small></div><div class="grow"></div><button class="b" data-a="falar" data-id="${p.id}">Conversar</button></div><p>${escH(p.faz)}</p>${p.pedidos.map((t) => `<button class="pede" data-a="pede" data-id="${p.id}">${escH(t)}</button>`).join('')}</article>`).join('')}</div>
    <section class="perfil"><h3>O que a equipe sabe sobre você</h3><p class="mut">Mude à vontade: salva quando você sai do campo.</p><div>
      ${linha('nicho', 'Assunto', 'Sobre o que você fala')}${linha('publico', 'Para quem', 'Quem você quer que assista')}${linha('objetivo', 'Objetivo', 'O que você quer ganhar com isso')}${linha('tom', 'Seu jeito', 'Como você fala')}${linha('pilares', 'Temas fixos (um por linha)', '')}${linha('evitar', 'Evitar', 'O que não combina com você')}${linha('tempo', 'Tempo por semana', 'Ex.: 4 horas')}${linha('aparece', 'Aparece em vídeo?', 'Rosto, só mãos e tela, só voz')}
      <label><span>Posts por semana</span><input type="number" min="1" max="21" data-marca="meta_semana" value="${m.meta_semana || 3}"></label></div></section>`;
  },

  quadro() {
    const v = C.d.conteudos.filter((c) => !C.canal || (c.canais || []).includes(C.canal));
    return `<header class="c-top"><div><h1>Roteiros</h1><p>Da ideia até o post. Arraste um cartão ou abra para ver o passo a passo.</p></div><div class="grow"></div>
      <select id="cCanal" aria-label="Filtrar por canal"><option value="">Todos os canais</option>${Object.entries(CANAL).map(([k, t]) => `<option value="${k}"${C.canal === k ? ' selected' : ''}>${t}</option>`).join('')}</select>
      <form id="cNova"><input placeholder="Anotar uma ideia e Enter" aria-label="Anotar uma ideia" maxlength="200"></form><button class="b pri" data-a="ideias">Quero ideias</button></header>
    <div class="quadro">${Object.entries(ETAPAS).map(([e, nome]) => { const l = v.filter((c) => c.etapa === e); if (e === 'publicado') l.sort((a, b) => (b.publicado_em || 0) - (a.publicado_em || 0)); return `<section data-etapa="${e}" style="--c:${COR_ETAPA[e]}"><h3><i class="pt"></i>${nome}<em>${l.length}</em></h3><div>${l.map(cartao).join('') || '<p class="mut">vazio</p>'}</div></section>`; }).join('')}</div>`;
  },

  calendario() {
    const m = C.mes || (C.mes = new Date(new Date().getFullYear(), new Date().getMonth(), 1, 12)), ini = somaDias(m, -((m.getDay() + 6) % 7));
    const fim = new Date(m.getFullYear(), m.getMonth() + 1, 0, 12), n = Math.ceil(((m.getDay() + 6) % 7 + fim.getDate()) / 7) * 7;
    const solto = C.d.conteudos.filter((c) => !c.data && !['publicado'].includes(c.etapa));
    return `<header class="c-top"><div><h1 class="cap">${m.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</h1><p>Arraste para mudar o dia. ${escH(dicaHora())}</p></div><div class="grow"></div>
      <button class="b" data-a="mes" data-n="-1" aria-label="Mês anterior">‹</button><button class="b" data-a="mes" data-n="0">Hoje</button><button class="b" data-a="mes" data-n="1" aria-label="Próximo mês">›</button><button class="b pri" data-a="semana">Montar minha semana</button></header>
    <div class="cal"><div class="cal-g"><div class="cal-d">${['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map((x) => `<span>${x}</span>`).join('')}</div><div class="cal-m">${[...Array(n)].map((_, i) => { const d = somaDias(ini, i), s = iso(d); return `<div data-dia="${s}" class="${d.getMonth() !== m.getMonth() ? 'fora' : ''} ${s === hojeISO() ? 'on' : ''}"><b>${d.getDate()}</b>${C.d.conteudos.filter((c) => c.data === s).map((c) => `<button draggable="true" data-arr="conteudos" data-a="abrir" data-id="${c.id}" style="--c:${COR_ETAPA[c.etapa]}" title="${escH(c.titulo)}"><small>${c.hora || '--:--'}</small>${escH(c.titulo)}</button>`).join('')}${C.d.projetos.filter((c) => c.data === s).map((c) => `<button draggable="true" data-arr="projetos" data-a="live" data-id="${c.id}" style="--c:#ff6b78" title="${escH(c.titulo)}"><small>live ${c.hora || ''}</small>${escH(c.titulo)}</button>`).join('')}</div>`; }).join('')}</div></div>
    <aside><h3>Sem data</h3><p class="mut">Arraste para um dia.</p>${solto.map(cartao).join('') || '<p class="mut">Tudo marcado.</p>'}</aside></div>
    <footer class="leg">${Object.entries(ETAPAS).map(([e, t]) => `<span><i class="pt" style="--c:${COR_ETAPA[e]}"></i>${t}</span>`).join('')}<span><i class="pt" style="--c:#ff6b78"></i>Live</span></footer>`;
  },
};
function cartao(c) {
  return `<button class="cart" draggable="true" data-arr="conteudos" data-a="abrir" data-id="${c.id}" style="--c:${COR_ETAPA[c.etapa]}"><b>${escH(c.titulo)}</b>${c.gancho ? `<span>${escH(c.gancho)}</span>` : ''}<small>${escH([FORMATO[c.formato], canaisTxt(c), c.data ? quandoTxt(c) : c.esforco].filter(Boolean).join(' · '))}</small></button>`;
}
function dicaHora(canais) {
  const h = C.d.analise.horas[0];
  if (h) return `Seu melhor horário até agora: ${h.nome} (média de ${h.media.toLocaleString('pt-BR')} views em ${h.posts} posts).`;
  if (canais?.length === 1 && canais[0] === 'tiktok') return 'Para testar no TikTok: domingo de manhã (estudo da Buffer) ou à noite.';
  if (canais && !canais.includes('instagram') && !canais.includes('tiktok')) return 'Escolha um horário fixo e teste por 3 semanas.';
  return 'Para testar: Instagram das 19h às 21h em dia útil (Metricool); TikTok no domingo de manhã (Buffer).';
}

// ------------------------------------------------------------ desenhar
const editando = () => { const a = document.activeElement; return cent().contains(a) && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
function desenhar(forca) {
  const el = cent();
  if (!C.d || !(TELAS[C.view] || C.aberto || C.live)) return;
  if (!forca && (editando() || C.arr)) { C.pend = true; return; }
  C.pend = false;
  const chave = [C.view, C.aberto, C.aba, C.live].join(), rol = [...el.querySelectorAll('[data-rol], .corpo')].map((x) => x.scrollTop), topo = el.scrollTop, mesma = el.dataset.k === chave;
  el.innerHTML = C.aberto && achar('conteudos', C.aberto) ? telaRoteiro(achar('conteudos', C.aberto)) : C.live && achar('projetos', C.live) ? telaLive(achar('projetos', C.live)) : TELAS[C.view]();
  el.dataset.k = chave;
  if (mesma) { el.scrollTop = topo; el.querySelectorAll('[data-rol], .corpo').forEach((x, i) => (x.scrollTop = rol[i] || 0)); } else el.scrollTop = 0;
}
function estCriar() {
  const itens = [['Criar foto com IA', 'duda', 'Cria uma foto de '], ['Vídeo animado', 'caio', 'Quero criar um vídeo animado sobre '], ['Capa ou arte', 'duda', 'Quero uma arte para o Instagram sobre '], ['Legendar um vídeo', 'caio', 'Coloca legenda no vídeo '], ['E-book', 'malu', 'Quero um e-book sobre '], ['Página de venda', 'malu', 'Quero uma página de venda para ']];
  $('#estCriar').innerHTML = itens.map(([t], i) => `<button data-i="${i}">${t}</button>`).join('');
  $('#estCriar').querySelectorAll('button').forEach((b) => (b.onclick = () => escrever(itens[b.dataset.i][2], itens[b.dataset.i][1])));
}

// ------------------------------------------------------------ ações
const ACOES = {
  ir: (b) => setMode(b.dataset.m),
  abrir: (b) => { C.aberto = b.dataset.id; C.live = null; C.aba = b.dataset.aba || abaDe(achar('conteudos', b.dataset.id)); desenhar(true); },
  live: (b) => { C.live = b.dataset.id; C.aberto = null; desenhar(true); },
  fechar: () => { C.aberto = C.live = null; desenhar(true); },
  falar: (b) => { mostrarChat(true); falarCom(b.dataset.id); $('#input').focus(); desenhar(true); },
  pede: (b) => pedir(b.textContent, b.dataset.id),
  reuniao: () => escrever('', 'reuniao'),
  ideias: () => pedir('Me dá 5 ideias de vídeo novas para o meu perfil, guarda no quadro e me diz por qual começar.', 'reuniao'),
  radar: () => pedir('Pesquisa agora o que está funcionando em vídeo sobre IA e programação e guarda no Radar os 3 melhores achados, com a fonte e como eu usaria.', 'teo'),
  semana: () => pedir(`Monta minha próxima semana de conteúdo com o que já está no quadro, respeitando a minha meta de ${C.d.marca.meta_semana || 3} posts, e marca dia e hora de cada um.`, 'duda'),
  responder: () => { const p = C.d.marca.a_confirmar[0]; escrever(`Sobre "${p}": `, null); },
  mes: (b) => { const n = +b.dataset.n; C.mes = n ? new Date(C.mes.getFullYear(), C.mes.getMonth() + n, 1, 12) : null; desenhar(true); },
  apagar: (b) => apagarItem(b.dataset.col, b.dataset.id),
};
cent().addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]');
  if (b && ACOES[b.dataset.a]) ACOES[b.dataset.a](b, e);
});
cent().addEventListener('submit', async (e) => {
  if (e.target.id !== 'cNova') return;
  e.preventDefault(); const i = e.target.querySelector('input'); if (!i.value.trim()) return;
  await salvar('conteudos', { titulo: i.value, autor: 'Artur' }); i.value = ''; desenhar(true); $('#cNova input').focus();
});
cent().addEventListener('change', async (e) => {
  const t = e.target;
  if (t.id === 'cCanal') { C.canal = t.value; desenhar(true); return; }
  if (t.dataset.marca) {
    const k = t.dataset.marca, v = k === 'pilares' ? t.value.split('\n').filter((x) => x.trim()) : t.value;
    C.d.marca = await cPost('marca', { [k]: v }); avisar('Perfil salvo.');
  }
});
cent().addEventListener('focusout', () => setTimeout(() => { if (C.pend && !editando()) desenhar(); }, 50));

// arrastar no quadro e no calendário
cent().addEventListener('dragstart', (e) => { const b = e.target.closest?.('[data-arr]'); if (!b) return; C.arr = { col: b.dataset.arr, id: b.dataset.id }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', b.dataset.id); b.classList.add('indo'); });
cent().addEventListener('dragend', () => { C.arr = null; cent().querySelectorAll('.indo, .alvo').forEach((x) => x.classList.remove('indo', 'alvo')); if (C.pend) desenhar(); });
cent().addEventListener('dragover', (e) => { const a = C.arr && e.target.closest('[data-etapa], [data-dia]'); cent().querySelectorAll('.alvo').forEach((x) => x !== a && x.classList.remove('alvo')); if (a) { e.preventDefault(); a.classList.add('alvo'); } });
cent().addEventListener('drop', async (e) => {
  const a = C.arr && e.target.closest('[data-etapa], [data-dia]'); if (!a) return;
  e.preventDefault(); const { col, id } = C.arr; C.arr = null;
  if (a.dataset.etapa && col !== 'conteudos') return;
  await salvar(col, a.dataset.etapa ? { id, etapa: a.dataset.etapa } : { id, data: a.dataset.dia }); desenhar(true);
});

// ------------------------------------------------------------ ligação com o app
window.CENTRAL = {
  abrir(m) { C.view = m; C.aberto = C.live = null; if (TELAS[m]) desenhar(true); },
  mudou(ev) { clearTimeout(C.t); C.t = setTimeout(carregar, 250); if (S.state === 'thinking' && ev.acao === 'salvo' && ev.titulo) avisar(`Atualizado: ${ev.titulo}`, 'Ver', () => { setMode(ev.colecao === 'projetos' ? 'lives' : ev.colecao === 'conteudos' ? 'quadro' : 'hoje'); if (ev.colecao === 'conteudos') { C.aberto = ev.id; C.aba = 'roteiro'; } if (ev.colecao === 'projetos') C.live = ev.id; carregar(); }); },
  escrever,
  voz: () => membro(S.agente)?.voz,
  ocupada: () => !$('#tele').classList.contains('hidden'),
  opcoes: (p) => '<option value="">Ligar a um roteiro…</option>' + (C.d?.conteudos || []).filter((c) => c.etapa !== 'publicado').map((c) => `<option value="${c.id}">${(c.arquivos || []).includes(p) ? '✓ ' : ''}${escH(c.titulo)}</option>`).join(''),
  async anexar(id, p) { const c = achar('conteudos', id); if (!c) return; await salvar('conteudos', { id, arquivos: [...new Set([...(c.arquivos || []), p])] }); avisar(`Ligado a "${c.titulo}".`); },
};
falarCom(null);
try { if (localStorage.getItem('jarvis:sem-chat')) mostrarChat(false); } catch { /* sem memória */ }
setTimeout(carregar, 0);
