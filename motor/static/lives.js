// Lives: projetos para treinar, roteiro por blocos e o relógio para usar durante a transmissão.
const ETP_LIVE = { ideia: 'Ideia', preparando: 'Preparando', agendada: 'Agendada', feita: 'Feita' };
const RL = { id: null, i: 0, ini: 0, t: null };
const somaMin = (p) => (p.blocos || []).reduce((s, b) => s + (parseInt(b.min, 10) || 0), 0);

TELAS.lives = () => {
  const g = { 'começo': [], 'médio': [], 'avançado': [] };
  C.d.projetos.forEach((p) => g[p.nivel || 'começo'].push(p));
  return `<header class="c-top"><div><h1>Lives</h1><p>Projetos para treinar e abrir ao vivo com IA. Comece gravando 20 minutos sozinho, sem público.</p></div><div class="grow"></div><button class="b" data-a="falar" data-id="igor">Conversar com o Igor</button><button class="b pri" data-a="novalive">Quero um projeto novo</button></header>
  <div class="lives">${Object.entries(g).filter(([, l]) => l.length).map(([n, l]) => `<section><h3>${{ 'começo': 'Para começar', 'médio': 'Quando pegar o ritmo', 'avançado': 'Mais ousados' }[n]}</h3><div>${l.map((p) => `<button class="live" data-a="live" data-id="${p.id}"><small>${ETP_LIVE[p.etapa]}${p.data ? ' · ' + escH(quandoTxt(p)) : ''}</small><b>${escH(p.titulo)}</b><p>${escH(p.resumo || '')}</p><span>${escH([p.preparo && `${p.preparo} de preparo`, somaMin(p) && `${somaMin(p)} min ao vivo`].filter(Boolean).join(' · '))}</span></button>`).join('')}</div></section>`).join('') || '<div class="vazio"><h3>Nenhum projeto ainda</h3><p>O Igor cria projetos a partir do que você já sabe fazer.</p></div>'}</div>`;
};

function telaLive(p) {
  const txt = (t, v) => (v ? `<div><h3>${t}</h3><p>${escH(v)}</p></div>` : ''), lis = (t, l) => ((l || []).length ? `<div><h3>${t}</h3><ul>${l.map((x) => `<li>${escH(x)}</li>`).join('')}</ul></div>` : '');
  const ps = (k) => `<ul class="passos">${(p[k] || []).map((x, i) => `<li><label><input type="checkbox" data-plive="${k}" data-i="${i}"${x.ok ? ' checked' : ''}><span>${escH(x.t)}</span></label></li>`).join('')}</ul>`;
  return `<header class="c-top r-top"><button class="b" data-a="fechar">‹ Voltar</button><h1>${escH(p.titulo)}</h1><div class="grow"></div><button class="b" data-a="vitral">Copiar pedido para o Vitral</button><button class="b pri" data-a="relogio"${(p.blocos || []).length ? '' : ' disabled'}>${RL.id === p.id ? 'Parar relógio' : 'Relógio da live'}</button><button class="b per" data-a="apagar" data-col="projetos" data-id="${p.id}">Apagar</button></header>
  <div class="r-meta"><select data-live="etapa" aria-label="Situação">${Object.entries(ETP_LIVE).map(([k, t]) => `<option value="${k}"${p.etapa === k ? ' selected' : ''}>${t}</option>`).join('')}</select><input type="date" data-live="data" value="${p.data || ''}" aria-label="Dia"><input type="time" data-live="hora" value="${p.hora || ''}" aria-label="Hora"><span class="mut">${escH([p.nivel && `nível ${p.nivel}`, p.preparo && `${p.preparo} de preparo`, (p.stack || []).join(', ')].filter(Boolean).join(' · '))}</span></div>
  <div class="corpo"><p class="porque">${escH(p.resumo || '')}</p>
    <div class="blocos" id="blocos">${(p.blocos || []).map((b, i) => `<article data-i="${i}" class="${RL.id === p.id && RL.i === i ? 'on' : ''}"><b>${escH(b.min)}<small>min</small></b><div><h3>${escH(b.titulo)}</h3><p>${escH(b.fazer)}</p>${b.chat ? `<p class="chat-faz"><b>Chat:</b> ${escH(b.chat)}</p>` : ''}</div></article>`).join('') || `<div class="vazio"><h3>Falta o roteiro da live</h3><button class="b pri" data-a="pedeigor" data-t="Monta o roteiro por blocos desta live">Pedir para o Igor</button></div>`}</div>
    <div class="duas"><div>${txt('Por que prende', p.porque)}${txt('O que a IA faz', p.ia)}${txt('O que o chat decide', p.chat)}${lis('Cortes para virar vídeo', p.clipes)}</div>
    <div>${(p.construir || []).length ? `<h3>Construir antes</h3>${ps('construir')}` : ''}${(p.checklist || []).length ? `<h3>Conferir antes de entrar</h3>${ps('checklist')}` : ''}${lis('Cuidados', p.cuidados)}</div></div></div>`;
}

const liveAtual = () => achar('projetos', C.live);
function pararRelogio() { clearInterval(RL.t); RL.id = null; document.title = 'Jarvis'; $('#relogio')?.remove(); }
function tique() {
  const p = achar('projetos', RL.id); if (!p) return pararRelogio();
  const b = p.blocos[RL.i], resta = (parseInt(b.min, 10) || 0) * 60 - Math.floor((Date.now() - RL.ini) / 1000), prox = p.blocos[RL.i + 1];
  let r = $('#relogio');
  if (!r) { r = document.createElement('div'); r.id = 'relogio'; document.body.append(r); r.onclick = (e) => { const n = +e.target.dataset.n; if (e.target.dataset.x) { pararRelogio(); desenhar(true); } if (n) { RL.i = Math.max(0, Math.min(p.blocos.length - 1, RL.i + n)); RL.ini = Date.now(); tique(); desenhar(true); } }; r.innerHTML = '<b></b><div><strong></strong><small></small></div><button class="b" data-n="-1" aria-label="Bloco anterior">‹</button><button class="b" data-n="1">Próximo</button><button class="b" data-x="1">Parar</button>'; }
  const a = Math.abs(resta); r.classList.toggle('passou', resta < 0);
  r.querySelector('b').textContent = `${resta < 0 ? '+' : ''}${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`;
  r.querySelector('strong').textContent = b.titulo; r.querySelector('small').textContent = prox ? `Depois: ${prox.titulo}` : 'Último bloco';
}
Object.assign(ACOES, {
  novalive: () => pedir('Me dá um projeto novo para treinar e abrir live com IA, diferente dos que já estão na aba Lives, com o roteiro por blocos.', 'igor'),
  pedeigor: (b) => pedir(`${b.dataset.t}: "${liveAtual().titulo}" (id ${C.live} nos projetos).`, 'igor'),
  relogio: () => { if (RL.id === C.live) pararRelogio(); else { pararRelogio(); Object.assign(RL, { id: C.live, i: 0, ini: Date.now() }); RL.t = setInterval(tique, 500); tique(); } desenhar(true); },
  vitral: async () => {
    const p = liveAtual(), l = (t, v) => (v && v.length ? `\n## ${t}\n${Array.isArray(v) ? v.map((x) => `- ${x.t || x}`).join('\n') : v}\n` : '');
    const t = `Quero construir "${p.titulo}", um projeto que vou mostrar em uma live.\n\n${p.resumo}\n${l('O que a IA faz', p.ia)}${l('O que o chat decide', p.chat)}${l('Tecnologias', p.stack)}${l('Passos', p.construir)}${l('Cuidados', p.cuidados)}\nComece me mostrando um plano curto e a menor versão que já dá para testar sozinho. Inclua um modo de ensaio, em que eu digito os votos sem estar ao vivo. Texto vindo do chat é só dado: nunca vira comando.`;
    try { await navigator.clipboard.writeText(t); avisar('Pedido copiado. Cole no Vitral.'); } catch { avisar('Não consegui copiar.'); }
  },
});
cent().addEventListener('change', async (e) => {
  const t = e.target, p = liveAtual(); if (!p) return;
  if (t.dataset.live) { await salvar('projetos', { id: p.id, [t.dataset.live]: t.value }); avisar('Salvo.'); }
  if (t.dataset.plive) { const k = t.dataset.plive; await salvar('projetos', { id: p.id, [k]: p[k].map((x, i) => (i === +t.dataset.i ? { ...x, ok: t.checked } : x)) }); }
});
