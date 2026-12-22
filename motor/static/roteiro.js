// Um conteúdo aberto: roteiro, gravação, edição, postagem, resultado e o teleprompter.
const ABAS = { roteiro: 'Roteiro', gravar: 'Gravar', editar: 'Editar', postar: 'Postar', resultado: 'Resultado' };
const abaDe = (c) => ({ gravar: 'gravar', editar: 'editar', agendar: 'postar', publicado: 'resultado' }[c?.etapa] || 'roteiro');
const campo = (c, k, r, linhas = 1, dica = '') => `<label class="cp"><span>${r}</span>${linhas > 1 ? `<textarea rows="${linhas}" data-campo="${k}" placeholder="${dica}">${escH(Array.isArray(c[k]) ? c[k].join(' ') : c[k] || '')}</textarea>` : `<input data-campo="${k}" value="${escH(Array.isArray(c[k]) ? c[k].join(' ') : c[k] || '')}" placeholder="${dica}">`}</label>`;
const passos = (c, k) => `<ul class="passos">${(c[k] || []).map((p, i) => `<li><label><input type="checkbox" data-passo="${k}" data-i="${i}"${p.ok ? ' checked' : ''}><span>${escH(p.t)}</span></label></li>`).join('')}</ul>`;
const prontos = (c, k) => { const l = c[k] || []; return l.length ? `${l.filter((x) => x.ok).length}/${l.length}` : ''; };

const CORPO = {
  roteiro: (c) => `
    ${c.porque ? `<p class="porque"><b>Por que deve funcionar.</b> ${escH(c.porque)}</p>` : ''}
    <div class="gan"><small>Gancho, os 3 primeiros segundos</small><p contenteditable="plaintext-only" data-ce="gancho" role="textbox" aria-label="Gancho">${escH(c.gancho || '')}</p>
      ${(c.ganchos || []).filter((g) => g !== c.gancho).length ? `<div class="outros"><small>Outras opções, clique para trocar</small>${c.ganchos.map((g, i) => (g === c.gancho ? '' : `<button data-a="gancho" data-i="${i}">${escH(g)}</button>`)).join('')}</div>` : ''}</div>
    ${(c.cenas || []).length ? `<table class="cenas"><thead><tr><th>Tempo</th><th>O que você fala</th><th>Texto na tela</th><th>Como gravar</th><th></th></tr></thead><tbody>${c.cenas.map((s, i) => `<tr data-i="${i}">${['tempo', 'fala', 'tela', 'acao'].map((k) => `<td class="k-${k}" contenteditable="plaintext-only" data-cena="${k}" role="textbox" aria-label="${k} da cena ${i + 1}">${escH(s[k])}</td>`).join('')}<td><button class="x" data-a="tiracena" data-i="${i}" aria-label="Tirar a cena ${i + 1}">✕</button></td></tr>`).join('')}</tbody></table>
      <div class="lin"><button class="b" data-a="maiscena">Adicionar cena</button><button class="b" data-a="pedelia" data-t="Deixa este roteiro mais curto e com fala mais natural">Encurtar com a Lia</button><button class="b" data-a="pedelia" data-t="Escreve 5 ganchos novos, de tipos diferentes, para este roteiro">Novos ganchos</button></div>`
    : `<div class="vazio"><h3>Ainda não tem roteiro</h3><p>A Lia escreve o gancho, cada cena com a fala, o texto da tela e como gravar.</p><div class="lin"><button class="b pri" data-a="pedelia" data-t="Escreve o roteiro completo desta ideia">Pedir o roteiro para a Lia</button><button class="b" data-a="maiscena">Escrever eu mesmo</button></div></div>`}
    ${(c.fontes || []).length ? `<p class="mut fontes">De onde veio: ${c.fontes.map((f) => `<a href="${escH(f.url)}" target="_blank" rel="noreferrer">${escH(f.titulo)}</a>`).join(', ')}</p>` : ''}
    ${campo(c, 'notas', 'Suas anotações', 3, 'Só para você e a equipe')}`,
  gravar: (c) => `<div class="duas"><div><h3>Antes e durante</h3>${passos(c, 'gravar')}<div class="lin"><button class="b pri" data-a="tele"${(c.cenas || []).length ? '' : ' disabled'}>Abrir teleprompter</button><button class="b" data-a="pedecaio" data-t="Me explica como gravar este roteiro com o que eu tenho em casa, cena por cena">Tirar dúvida com o Caio</button></div></div>
    <div><h3>Cena por cena</h3>${(c.cenas || []).map((s, i) => `<div class="plano"><b>${i + 1}</b><div><p>${escH(s.acao || 'Sem indicação de como gravar.')}</p><small>${escH(s.fala)}</small></div></div>`).join('') || '<p class="mut">O roteiro vem primeiro.</p>'}</div></div>`,
  editar: (c) => `<div class="duas"><div><h3>Montagem</h3>${passos(c, 'editar')}<div class="lin"><button class="b" data-a="pedecaio" data-t="Olha os arquivos ligados a este conteúdo e me diz, com o segundo exato, o que manter e o que cortar">Caio, revisa minha gravação</button></div></div>
    <div><h3>Arquivos deste conteúdo</h3>${arquivos(c)}<p class="mut">Para ligar um vídeo, abra ele no Estúdio e escolha "Ligar a um roteiro".</p><button class="b" data-a="ir" data-m="estudio">Ir para o Estúdio</button></div></div>`,
  postar: (c) => `<div class="duas"><div><h3>Texto do post</h3>${campo(c, 'legenda', 'Legenda', 7, 'A primeira linha precisa funcionar sozinha')}${campo(c, 'hashtags', 'Hashtags', 1, '#ia #programacao')}${campo(c, 'capa', 'Capa', 2, 'Texto e imagem da capa')}
      <div class="lin"><button class="b" data-a="copiar">Copiar legenda</button><button class="b" data-a="pededuda" data-t="Escreve a legenda, as hashtags e a ideia de capa">Pedir para a Duda</button><button class="b" data-a="pededuda" data-t="Cria a capa seguindo a ideia de capa: foto nova com IA e o título por cima, e liga neste conteúdo">Criar a capa</button></div></div>
    <div><h3>Dia e hora</h3><div class="lin"><input type="date" data-campo="data" value="${c.data || ''}" aria-label="Dia"><input type="time" data-campo="hora" value="${c.hora || ''}" aria-label="Hora"></div><p class="mut">${escH(dicaHora(c.canais))}</p>
      <h3>Na hora de postar</h3>${passos(c, 'postar')}${arquivos(c)}
      <div class="lin">${(c.canais || []).some((x) => x === 'instagram' || x === 'facebook') ? '<button class="b pri" data-a="pededuda" data-t="Deixa este post montado no Instagram, com a legenda e o arquivo. Eu mesmo publico">Preparar no Instagram</button>' : ''}<button class="b" data-a="lembrar"${c.data ? '' : ' disabled'}>Lembrar no Calendário do Mac</button><button class="b" data-a="publiquei">Já publiquei</button></div></div></div>`,
  resultado: (c) => `<div class="duas"><div><h3>Números depois de 48 horas</h3><div class="nums">${[['views', 'Views'], ['curtidas', 'Curtidas'], ['comentarios', 'Comentários'], ['salvos', 'Salvos'], ['compartilhamentos', 'Compartilhamentos'], ['seguidores', 'Seguidores novos']].map(([k, t]) => `<label class="cp"><span>${t}</span><input type="number" min="0" data-num="${k}" value="${c.resultados?.[k] ?? ''}"></label>`).join('')}</div>${campo(c, 'link', 'Endereço do post', 1, 'https://')}</div>
    <div><h3>O que aprender</h3><p>Veja se as pessoas passaram dos 3 segundos, se foram até o fim e se salvaram. Mude uma coisa por vez no próximo.</p><button class="b" data-a="pederafa" data-t="Lê os números deste post, compara com os outros e me diz o que repetir e o que mudar no próximo">Rafa, o que esses números dizem?</button></div></div>`,
};
const arquivos = (c) => (c.arquivos || []).length ? `<div class="arqs">${c.arquivos.map((p, i) => `<div><img alt="" loading="lazy" src="/api/estudio/miniatura?p=${encodeURIComponent(p)}" onerror="this.remove()"><span title="${escH(p)}">${escH(p.split('/').pop())}</span><button class="x" data-a="tiraarq" data-i="${i}" aria-label="Desligar arquivo">✕</button></div>`).join('')}</div>` : '';

function telaRoteiro(c) {
  const ks = Object.keys(ETAPAS), at = ks.indexOf(c.etapa);
  return `<header class="c-top r-top"><button class="b" data-a="fechar" aria-label="Voltar">‹ Voltar</button><h1 contenteditable="plaintext-only" data-ce="titulo" role="textbox" aria-label="Título">${escH(c.titulo)}</h1><div class="grow"></div><button class="b" data-a="tele"${(c.cenas || []).length ? '' : ' disabled'}>Teleprompter</button><button class="b per" data-a="apagar" data-col="conteudos" data-id="${c.id}">Apagar</button></header>
  <div class="trilha" role="group" aria-label="Etapa">${ks.map((e, i) => `<button data-a="etapa" data-e="${e}" class="${i < at ? 'foi' : i === at ? 'on' : ''}" style="--c:${COR_ETAPA[e]}"${i === at ? ' aria-current="step"' : ''}>${ETAPAS[e]}</button>`).join('')}</div>
  <div class="r-meta"><select data-campo="formato" aria-label="Formato">${Object.entries(FORMATO).map(([k, t]) => `<option value="${k}"${c.formato === k ? ' selected' : ''}>${t}</option>`).join('')}</select>${Object.entries(CANAL).map(([k, t]) => `<button data-a="canal" data-c="${k}" class="chip ${(c.canais || []).includes(k) ? 'on' : ''}" aria-pressed="${(c.canais || []).includes(k)}">${t}</button>`).join('')}<span class="mut">${escH([c.duracao, c.esforco && `${c.esforco} de trabalho`, quandoTxt(c), c.autor && `por ${c.autor}`].filter(Boolean).join(' · '))}</span></div>
  <div class="abas" role="tablist">${Object.entries(ABAS).map(([k, t]) => `<button role="tab" data-a="aba" data-k="${k}" aria-selected="${C.aba === k}" class="${C.aba === k ? 'on' : ''}">${t}${CORPO[k] && c[k] instanceof Array ? ` <em>${prontos(c, k)}</em>` : ''}</button>`).join('')}</div>
  <div class="corpo">${CORPO[C.aba](c)}</div>`;
}

const atual = () => achar('conteudos', C.aberto);
const muda = async (d) => { await salvar('conteudos', { id: C.aberto, ...d }); desenhar(true); };
const sobre = (t) => `${t}: "${atual().titulo}" (id ${C.aberto} no quadro).`;
Object.assign(ACOES, {
  aba: (b) => { C.aba = b.dataset.k; desenhar(true); },
  etapa: (b) => { C.aba = b.dataset.e === 'ideia' ? 'roteiro' : abaDe({ etapa: b.dataset.e }); muda({ etapa: b.dataset.e }); },
  canal: (b) => { const l = new Set(atual().canais || []); l.has(b.dataset.c) ? l.delete(b.dataset.c) : l.add(b.dataset.c); muda({ canais: [...l] }); },
  gancho: (b) => { const c = atual(), g = c.ganchos[b.dataset.i]; muda({ gancho: g, ganchos: [...new Set([c.gancho, ...c.ganchos])].filter(Boolean) }); },
  maiscena: () => muda({ cenas: [...(atual().cenas || []), { tempo: '', fala: 'Escreva a fala aqui', tela: '', acao: '' }] }),
  tiracena: (b) => { const antes = atual().cenas; muda({ cenas: antes.filter((_, i) => i !== +b.dataset.i) }); const id = C.aberto; avisar('Cena tirada.', 'Desfazer', async () => { await salvar('conteudos', { id, cenas: antes }); desenhar(true); }); },
  tiraarq: (b) => muda({ arquivos: atual().arquivos.filter((_, i) => i !== +b.dataset.i) }),
  pedelia: (b) => pedir(sobre(b.dataset.t), 'lia'),
  pedecaio: (b) => pedir(sobre(b.dataset.t), 'caio'),
  pededuda: (b) => pedir(sobre(b.dataset.t), 'duda'),
  pederafa: (b) => pedir(sobre(b.dataset.t), 'rafa'),
  copiar: async () => { const c = atual(); try { await navigator.clipboard.writeText([c.legenda, (c.hashtags || []).join(' ')].filter(Boolean).join('\n\n')); avisar('Legenda copiada.'); } catch { avisar('Não consegui copiar.'); } },
  lembrar: () => { const c = atual(); pedir(`Cria um lembrete no Calendário do Mac: postar "${c.titulo}" em ${c.data}${c.hora ? ` às ${c.hora}` : ''}, com aviso 30 minutos antes.`); },
  publiquei: () => { C.aba = 'resultado'; muda({ etapa: 'publicado' }); avisar('Boa! Anote os números daqui a 48 horas.'); },
  tele: () => abrirTele(atual()),
});
cent().addEventListener('change', async (e) => {
  const t = e.target, c = atual(); if (!c) return;
  if (t.dataset.campo) { await salvar('conteudos', { id: c.id, [t.dataset.campo]: t.dataset.campo === 'hashtags' ? t.value.split(/[\s,]+/).filter(Boolean) : t.value }); avisar('Salvo.'); }
  if (t.dataset.passo) { const k = t.dataset.passo; await salvar('conteudos', { id: c.id, [k]: c[k].map((p, i) => (i === +t.dataset.i ? { ...p, ok: t.checked } : p)) }); const em = cent().querySelector(`[data-k="${k}"] em`); if (em) em.textContent = prontos(atual(), k); }
  if (t.dataset.num) await salvar('conteudos', { id: c.id, resultados: Object.fromEntries([...cent().querySelectorAll('[data-num]')].filter((i) => i.value !== '').map((i) => [i.dataset.num, +i.value])) }).then(() => avisar('Salvo.'));
});
cent().addEventListener('focusout', async (e) => {
  const t = e.target, c = atual(); if (!c || !t.isContentEditable) return;
  const v = t.innerText.trim();
  if (t.dataset.ce) { if (v === (c[t.dataset.ce] || '')) return; if (t.dataset.ce === 'titulo' && !v) { t.innerText = c.titulo; return; } await salvar('conteudos', { id: c.id, [t.dataset.ce]: v }); }
  if (t.dataset.cena) { const i = +t.closest('tr').dataset.i; if (v === c.cenas[i][t.dataset.cena]) return; await salvar('conteudos', { id: c.id, cenas: c.cenas.map((s, n) => (n === i ? { ...s, [t.dataset.cena]: v } : s)) }); }
});
cent().addEventListener('keydown', (e) => { if (e.target.isContentEditable && e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.target.blur(); } });

// ------------------------------------------------------------ teleprompter
const TP = { on: false, vel: 42, tam: 54, esp: false, y: 0 };
function abrirTele(c) {
  const t = $('#tele');
  if (!(c?.cenas || []).length) return;
  t.innerHTML = `<div class="tp-ctl"><button data-t="play" class="b pri">Começar</button><label>Velocidade <input type="range" min="10" max="140" value="${TP.vel}" data-t="vel"></label><label>Letra <input type="range" min="28" max="96" value="${TP.tam}" data-t="tam"></label><button class="b" data-t="esp" aria-pressed="${TP.esp}">Espelhar</button><span class="mut">Espaço começa e para. Setas ajustam. Esc sai.</span><div class="grow"></div><button class="b" data-t="sair">Fechar</button></div><div class="tp-j"><div class="tp-x">${c.cenas.map((s) => `<p>${escH(s.fala)}</p>${s.acao ? `<small>${escH(s.acao)}</small>` : ''}`).join('')}</div></div><i class="tp-l"></i>`;
  t.classList.remove('hidden'); TP.on = false; TP.y = 0; aplica(); t.querySelector('[data-t=play]').focus();
  t.onclick = (e) => { const k = e.target.dataset?.t; if (k === 'play') toca(); if (k === 'esp') { TP.esp = !TP.esp; e.target.setAttribute('aria-pressed', TP.esp); aplica(); } if (k === 'sair') fecharTele(); };
  t.oninput = (e) => { TP[e.target.dataset.t] = +e.target.value; aplica(); };
}
function aplica() { const x = $('.tp-x'); if (x) { x.style.fontSize = TP.tam + 'px'; x.style.transform = `translateY(${-TP.y}px)`; $('.tp-j').classList.toggle('esp', TP.esp); } }
function toca() { TP.on = !TP.on; $('[data-t=play]').textContent = TP.on ? 'Parar' : 'Continuar'; TP.u = performance.now(); if (TP.on) requestAnimationFrame(rola); }
function rola(n) { const x = $('.tp-x'); if (!TP.on || !x) return; TP.y += (n - TP.u) / 1000 * TP.vel; TP.u = n; aplica(); if (TP.y > x.scrollHeight) { TP.y = 0; toca(); aplica(); return; } requestAnimationFrame(rola); }
function fecharTele() { TP.on = false; $('#tele').classList.add('hidden'); $('#tele').innerHTML = ''; }
document.addEventListener('keydown', (e) => {
  if ($('#tele').classList.contains('hidden')) return;
  const k = { Escape: fecharTele, ' ': toca, ArrowUp: () => { TP.vel = Math.min(140, TP.vel + 6); }, ArrowDown: () => { TP.vel = Math.max(10, TP.vel - 6); }, ArrowLeft: () => { TP.y = Math.max(0, TP.y - 120); }, ArrowRight: () => { TP.y += 120; } }[e.key];
  if (!k) return;
  e.preventDefault(); e.stopPropagation(); k(); const v = $('[data-t=vel]'); if (v) v.value = TP.vel; aplica();
}, true);
