{
const M = Motor, $ = s => document.querySelector(s), main = $('#main'), dlg = $('#dlg');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const COLS = ['contas', 'cartoes', 'categorias', 'lancs', 'fixos', 'limites', 'agenda'];
const S = Object.fromEntries(COLS.map(c => [c, new Map()])); S.config = new Map();
const Vis = window.Visual, nomeDono = () => (S.config.get('perfil')?.nome || '').trim();
const guarda = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
let db = null, baixar = null, pronto = false, aberto = null;
// estado da tela (o que está escolhido agora)
let U = { ym: M.hoje().slice(0, 7), dia: M.hoje(), f: { origem: '', tipo: '', cat: '', busca: '', per: '' }, per: 'mes', graf: 'rosca', rel: 'categorias', relTipo: 'd', evCat: null, es: 'mes', relConta: '', catTipo: 'd', cartao: '', fat: '' };
let oculto = guarda.get('oculto') === '1';

// ---------- formatos ----------
const nf = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = c => nf.format(c / 100);
const din = c => oculto ? 'R$ ••••' : (c < 0 ? '-' : '') + 'R$ ' + num(Math.abs(c));
const cur = c => oculto ? '••••' : num(c);
const MES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const nomeMes = ym => `${MES[+ym.slice(5) - 1]} ${ym.slice(0, 4)}`;
const dm = d => `${d.slice(8)}/${d.slice(5, 7)}`;
const dma = d => `${dm(d)}/${d.slice(0, 4)}`;
const SEM = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const semana = d => { const [a, m, x] = d.split('-').map(Number); return new Date(a, m - 1, x).getDay(); };
const novoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const ico = n => `<i class="ph ph-${esc(n)}" aria-hidden="true"></i>`;
const cor = c => /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#777777';
const lista = (m, arq) => [...m].map(([id, x]) => ({ id, ...x })).filter(x => arq === undefined || !!x.arq === arq).sort((a, b) => (a.ord ?? 999) - (b.ord ?? 999) || a.nome.localeCompare(b.nome, 'pt'));
const sigla = n => esc((n || '?').split(/\s+/).map(p => p[0]).join('').slice(0, 2).toUpperCase());
const IMG = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]{20,60000}$/, temImg = c => IMG.test(c?.img || '');
const selo = (c, q) => temImg(c) ? `<span class="bola foto ${q}"><img src="${c.img}" alt=""></span>` : `<span class="bola ${q}" style="--c:${cor(c?.cor)}">${sigla(c?.nome)}</span>`;
const bConta = c => selo(c, ''), bCartao = c => selo(c, 'q');
const bCat = c => `<span class="bola" style="--c:${cor(c?.cor)}">${ico(c?.icone || 'shapes')}</span>`;
const nomeCat = l => { const c = S.categorias.get(l.cat); if (!c) return 'Sem categoria'; const s = (c.subs || []).find(x => x.id === l.sub); return c.nome + (s ? ' · ' + s.nome : ''); };
const ultimoDiaLista = ym => M.fimMes(ym);

// ---------- gravação ----------
function aviso(txt, desfazer) {
  const a = $('#aviso'); a.innerHTML = `<div><span>${esc(txt)}</span>${desfazer ? '<button type="button">Desfazer</button>' : ''}</div>`;
  if (desfazer) a.querySelector('button').onclick = () => { a.innerHTML = ''; desfazer(); };
  clearTimeout(aviso.t); aviso.t = setTimeout(() => a.innerHTML = '', desfazer ? 8000 : 4000);
}
// ops: [coleção, id, dados | null]
async function gravar(ops, txt, comDesfazer) {
  if (!db || !pronto) { aviso('Ainda conectando. Tente de novo em instantes.'); return false; }
  const volta = ops.map(([c, id]) => [c, id, S[c].has(id) ? structuredClone(S[c].get(id)) : null]);
  try {
    for (const [c, id, d] of ops) { const r = db.doc(`${c}/${id}`); if (d) await r.set(JSON.parse(JSON.stringify(d))); else await r.delete(); }
    if (txt) aviso(txt, comDesfazer && (() => gravar(volta, 'Desfeito')));
    return true;
  } catch (e) {
    aviso(e.code === 'quota_exceeded' ? 'O espaço do aplicativo encheu. Apague lançamentos antigos.' : 'Não consegui salvar. Confira a internet e tente de novo.');
    return false;
  }
}
const limpo = l => { const { id, prev, ...r } = l; return r; };

// ---------- menu ----------
const TELAS = [['inicio', 'Visão geral', 'squares-four'], ['lancamentos', 'Lançamentos', 'list-bullets'], ['agenda', 'Agenda', 'calendar-blank'], ['relatorios', 'Relatórios', 'chart-bar'], ['limites', 'Limite de gastos', 'target'], 0, ['contas', 'Contas', 'bank'], ['cartoes', 'Cartões', 'credit-card'], ['categorias', 'Categorias', 'shapes'], ['copia', 'Minha conta', 'user'], ['ajustes', 'Configurações', 'gear']];
let tela = 'inicio';
const rota = () => { const h = location.hash.slice(1); return TELAS.some(t => t && t[0] === h) ? h : 'inicio'; };
function menu() {
  const q = { contas: lista(S.contas, false).length, cartoes: lista(S.cartoes, false).length };
  $('#menu').innerHTML = TELAS.map(t => t ? `<a href="#${t[0]}" ${t[0] === tela ? 'aria-current="page"' : ''}>${ico(t[2])}${t[1]}${q[t[0]] ? `<span>${q[t[0]]}</span>` : ''}</a>` : '<hr>').join('');
  const b = (id, n, i) => `<a href="#${id}" ${id === tela ? 'aria-current="page"' : ''}>${ico(i)}${n}</a>`;
  $('#baixo').innerHTML = b('inicio', 'Início', 'squares-four') + b('lancamentos', 'Lançar', 'list-bullets').replace('Lançar', 'Extrato') + `<button type="button" class="mais" data-a="novo" data-t="d" aria-label="Novo lançamento">${ico('plus')}</button>` + b('relatorios', 'Relatórios', 'chart-bar') + `<button type="button" data-a="menu">${ico('list')}Menu</button>`;
}
const seletorMes = (ym, a = 'mes') => `<div class="mes"><button class="ib" type="button" data-a="${a}" data-n="-1" aria-label="Mês anterior">${ico('caret-left')}</button><button type="button" class="qual" data-a="escolhemes" data-k="${a}" data-m="${ym}" aria-label="${nomeMes(ym)}. Escolher outro mês">${nomeMes(ym)}</button><button class="ib" type="button" data-a="${a}" data-n="1" aria-label="Próximo mês">${ico('caret-right')}</button></div>`;
const topo = (t, extra = '') => `<div class="topo"><h1>${t}</h1>${extra}</div>`;
const vazio = t => `<p class="vazio">${t}</p>`;

// ---------- linhas ----------
function linhaLanc(l, comData) {
  const c = S.contas.get(l.conta), k = S.cartoes.get(l.cartao), dt = comData ? dm(l.data) + ' · ' : '';
  let b, nome = l.desc, sub, v, cl = '';
  if (l.tipo === 't') { b = `<span class="bola" style="--c:#4a5bb8">${ico('arrows-left-right')}</span>`; sub = `${c?.nome || '?'} → ${S.contas.get(l.destino)?.nome || '?'}`; v = cur(l.valor); }
  else if (l.tipo === 'f') { b = `<span class="bola" style="--c:#8b2f52">${ico('credit-card')}</span>`; nome = `Fatura ${k?.nome || ''}`; sub = `Paga com ${c?.nome || '?'}`; v = cur(-l.valor); }
  else if (l.tipo === 'a') { b = `<span class="bola" style="--c:#777777">${ico('pencil-simple')}</span>`; sub = `${c?.nome || '?'} · não entra nos gastos`; v = cur(l.valor); }
  else { b = bCat(S.categorias.get(l.cat)); sub = `${nomeCat(l)} · ${k ? 'Cartão ' + k.nome : c?.nome || '?'}`; v = (l.tipo === 'r' && !oculto ? '+' : '') + cur(l.tipo === 'r' ? l.valor : -l.valor); cl = l.tipo === 'r' ? 'r' : ''; }
  const marcas = (l.parc ? ` <span class="et">${esc(l.parc)}</span>` : '') + (l.rep || (l.fx && !l.parc) ? ' ' + `<span class="et">fixo</span>` : '');
  const semPago = l.cartao || l.tipo === 'a';
  return `<div class="li">${b}<button type="button" class="t" data-a="editar" data-id="${esc(l.id)}"><b>${esc(nome)}${marcas}</b><small>${temImg(k || c) ? `<img class="selinho ${k ? 'q' : ''}" src="${(k || c).img}" alt="">` : ''}${esc(dt + sub)}</small></button><span class="v num ${cl}">${v}</span>${semPago ? '' : `<button type="button" class="pg ${l.pago ? 'on' : ''}" data-a="pagar" data-id="${esc(l.id)}" aria-pressed="${!!l.pago}" aria-label="${l.pago ? 'Pago. Marcar como não pago' : 'Não pago. Marcar como pago'}">${ico(l.pago ? 'thumbs-up' : 'thumbs-down')}</button>`}</div>`;
}
// Faturas em aberto com vencimento entre duas datas
function faturasAbertas(ls, de, ate) {
  const r = [];
  for (const [id, c] of S.cartoes) for (const [m, f] of M.faturas(ls, id)) { const v = M.vencimento(c, m); if (f.total > f.pago && v >= de && v <= ate) r.push({ id, c, m, v, falta: f.total - f.pago }); }
  return r;
}
const linhaFatura = f => `<div class="li">${bCartao(f.c)}<button type="button" class="t" data-a="fatura" data-id="${esc(f.id)}" data-m="${f.m}"><b>Fatura ${esc(f.c.nome)}</b><small>Vence ${dma(f.v)}</small></button><span class="v num">${din(-f.falta)}</span></div>`;

// ---------- telas ----------
const V = {
  inicio() {
    const hj = M.hoje(), ym = hj.slice(0, 7), ls = M.todos(S, M.addDias(hj, 31)), r = M.resumo(S, ym, M.todos(S, M.fimMes(ym))), sd = M.saldos(S);
    const cs = lista(S.contas, false), dentro = cs.filter(c => c.soma), fora = cs.filter(c => !c.soma);
    const li = c => `<button type="button" class="li" data-a="verconta" data-id="${esc(c.id)}">${bConta(c)}<span class="t"><b>${esc(c.nome)}</b></span><span class="v num ${sd.get(c.id) < 0 ? 'd' : 'az'}">${din(sd.get(c.id))}</span></button>`;
    const prox = tipo => [...ls.filter(l => l.tipo === tipo && !l.cartao && !l.pago && l.data <= M.addDias(hj, 30)).map(l => ({ d: l.data, h: `<div class="li">${bCat(S.categorias.get(l.cat))}<button type="button" class="t" data-a="editar" data-id="${esc(l.id)}"><b>${esc(l.desc)}</b><small class="${l.data < hj ? 'd' : ''}">${l.data < hj ? 'Venceu' : l.data === hj ? 'Vence hoje,' : 'Vence'} ${dma(l.data)}</small></button><span class="v num">${din(tipo === 'r' ? l.valor : -l.valor)}</span><button type="button" class="pg" data-a="pagar" data-id="${esc(l.id)}" aria-label="Marcar como ${tipo === 'r' ? 'recebido' : 'pago'}">${ico('thumbs-down')}</button></div>`, v: l.valor })), ...(tipo === 'd' ? faturasAbertas(ls, '0000', M.addDias(hj, 30)).map(f => ({ d: f.v, h: linhaFatura(f), v: f.falta })) : [])].sort((a, b) => a.d < b.d ? -1 : 1);
    const ap = prox('d'), ar = prox('r');
    const top = M.porCategoria(M.todos(S, M.fimMes(ym)).filter(l => l.data.startsWith(ym)), 'd').slice(0, 5);
    const lims = [...S.limites].filter(([id]) => S.categorias.has(id));
    return `${topo((new Date().getHours() < 12 ? 'Bom dia' : new Date().getHours() < 18 ? 'Boa tarde' : 'Boa noite').replace(/$/, nomeDono() ? ', ' + esc(nomeDono()).replace(/\$/g, '$$$$') : ''), `<span class="acoesc"><span class="mut mesh">${nomeMes(ym)}</span><button type="button" class="ib" data-a="modorapido" aria-label="${Vis.escuro() ? 'Mudar para claro' : 'Mudar para escuro'}">${ico(Vis.escuro() ? 'sun' : 'moon')}</button><a class="ib" href="#ajustes" style="color:inherit" aria-label="Personalizar cores">${ico('palette')}</a></span>`)}
    <section class="resumo"><div class="geral"><p>Saldo geral</p><strong class="num">${din(M.soma(dentro.map(c => sd.get(c.id))))}</strong></div>
    <div><p>Receitas do mês</p><strong class="num">${din(r.rec)}</strong></div><div><p>Despesas do mês</p><strong class="num">${din(r.desp)}</strong></div>
    <button type="button" class="ib" data-a="ocultar" aria-pressed="${oculto}" aria-label="${oculto ? 'Mostrar' : 'Esconder'} valores">${ico(oculto ? 'eye-slash' : 'eye')}</button>
    <div class="acoes"><button type="button" class="b" data-a="novo" data-t="d">${ico('arrow-up')}Despesa</button><button type="button" class="b" data-a="novo" data-t="r">${ico('arrow-down')}Receita</button><button type="button" class="b" data-a="novo" data-t="t">${ico('arrows-left-right')}Transferir</button></div></section>
    <div class="duas"><div>
      <section class="card"><div class="cab"><h2>Minhas contas</h2><button type="button" class="b" data-a="fconta">${ico('plus')}Conta</button></div>${dentro.map(li).join('') || vazio('Cadastre sua primeira conta para começar.')}${fora.length ? `<p class="dia">Fora do saldo geral · ${din(M.soma(fora.map(c => sd.get(c.id))))}</p>${fora.map(li).join('')}` : ''}</section>
      <section class="card"><div class="cab"><h2>Despesas a pagar</h2><span class="mut num">${din(M.soma(ap.map(x => x.v)))}</span></div>${ap.map(x => x.h).join('') || vazio('Nada para pagar nos próximos 30 dias.')}</section>
      <section class="card"><h2>Receitas a receber</h2>${ar.map(x => x.h).join('') || vazio('Nenhuma receita prevista nos próximos 30 dias.')}</section></div>
    <div><section class="card"><div class="cab"><h2>Meus cartões</h2><button type="button" class="b" data-a="fcartao">${ico('plus')}Cartão</button></div>${lista(S.cartoes, false).map(c => { const m = M.faturaDe(c, hj), f = M.faturas(ls, c.id).get(m), u = M.limiteUsado(S, c.id); return `<button type="button" class="li" data-a="fatura" data-id="${esc(c.id)}" data-m="${m}">${bCartao(c)}<span class="t"><b>${esc(c.nome)}</b><small>Disponível ${din(c.limite - u)}</small></span><span class="v num">${din(f ? f.total - f.pago : 0)}<small>Vence ${dm(M.vencimento(c, m))}</small></span></button>`; }).join('') || vazio('Nenhum cartão cadastrado.')}</section>
      <section class="card"><h2>Maiores gastos</h2>${top.map(([id, x]) => barraCat(id, x.v, r.desp)).join('') || vazio('Nenhum gasto neste mês.')}<a class="b larg" href="#relatorios" style="margin-top:12px;text-decoration:none">Ver relatório completo</a></section>
      <section class="card"><h2>Limite de gastos</h2>${lims.map(([id, l]) => barraLim(id, l.valor, ym)).join('') || vazio('Defina quanto quer gastar em cada categoria.')}<a class="b larg" href="#limites" style="margin-top:12px;text-decoration:none">Definir limites</a></section></div></div>`;
  },
  lancamentos() {
    const o = (v, t, s) => `<option value="${esc(v)}" ${s === v ? 'selected' : ''}>${esc(t)}</option>`, f = U.f;
    return `${topo('Lançamentos', seletorMes(U.ym) + `<button type="button" class="b p" data-a="novo" data-t="d">${ico('plus')}Lançamento</button>`)}
    <section class="card"><div class="filtros"><select id="f-origem" data-f="origem" aria-label="Conta ou cartão">${o('', 'Todas as contas', f.origem)}<optgroup label="Contas">${lista(S.contas, false).map(c => o('c:' + c.id, c.nome, f.origem)).join('')}</optgroup><optgroup label="Cartões">${lista(S.cartoes, false).map(c => o('k:' + c.id, c.nome, f.origem)).join('')}</optgroup></select>
    <select id="f-tipo" data-f="tipo" aria-label="Tipo">${[['', 'Todos os tipos'], ['r', 'Receitas'], ['d', 'Despesas'], ['np', 'Não pagos'], ['t', 'Transferências'], ['fx', 'Fixos'], ['pc', 'Parcelados']].map(x => o(x[0], x[1], f.tipo)).join('')}</select>
    <select id="f-cat" data-f="cat" aria-label="Categoria">${o('', 'Todas as categorias', f.cat)}${['d', 'r'].map(t => `<optgroup label="${t === 'd' ? 'Despesas' : 'Receitas'}">${lista(S.categorias).filter(c => c.tipo === t).map(c => o(c.id, c.nome, f.cat)).join('')}</optgroup>`).join('')}</select>
    <select id="f-per" data-f="per" aria-label="Período">${o('', 'Só este mês', f.per)}${o('ano', 'Ano de ' + U.ym.slice(0, 4), f.per)}${o('tudo', 'Todo o histórico', f.per)}</select>
    <input id="f-busca" data-f="busca" type="search" placeholder="Buscar" aria-label="Buscar por descrição" value="${esc(f.busca)}"></div><div id="lista">${listaLanc()}</div></section>`;
  },
  agenda() {
    const ym = U.ym, ini = M.addDias(ym + '-01', -semana(ym + '-01')), hj = M.hoje(), fim = M.fimMes(ym), dias = [];
    for (let d = ini; d <= fim || semana(d) !== 0; d = M.addDias(d, 1)) dias.push(d);
    const ate = dias.at(-1), ls = M.todos(S, ate), ev = new Map(dias.map(d => [d, []]));
    for (const [id, a] of S.agenda) ev.get(a.data)?.push({ c: '#5b6ee0', t: (a.hora ? a.hora + ' ' : '') + a.titulo, h: `<div class="li"><span class="bola" style="--c:#5b6ee0">${ico('calendar-blank')}</span><button type="button" class="t" data-a="fagenda" data-id="${esc(id)}"><b>${esc(a.titulo)}</b><small>${esc([a.hora, a.feito && 'concluído', a.obs].filter(Boolean).join(' · ') || 'Compromisso')}</small></button><button type="button" class="pg ${a.feito ? 'on' : ''}" data-a="feito" data-id="${esc(id)}" aria-pressed="${!!a.feito}" aria-label="Concluído">${ico('check')}</button></div>` });
    let pagar = 0, receber = 0;
    for (const l of ls) if (!l.cartao && !l.pago && 'dr'.includes(l.tipo)) { ev.get(l.data)?.push({ c: l.tipo === 'r' ? '#1fae88' : '#ff7a59', t: l.desc, h: linhaLanc(l) }); if (l.data.startsWith(ym)) l.tipo === 'd' ? pagar += l.valor : receber += l.valor; }
    for (const f of faturasAbertas(ls, ini, ate)) { ev.get(f.v)?.push({ c: '#ff7a59', t: 'Fatura ' + f.c.nome, h: linhaFatura(f) }); if (f.v.startsWith(ym)) pagar += f.falta; }
    if (!ev.has(U.dia)) U.dia = ev.has(hj) ? hj : ym + '-01';
    const d = U.dia;
    return `${topo('Agenda', seletorMes(ym))}<section class="card"><p style="margin-bottom:12px">Falta pagar <b class="num">${din(pagar)}</b> e receber <b class="num">${din(receber)}</b> neste mês.</p>
    <div class="cal">${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(x => `<span>${x}</span>`).join('')}${dias.map(x => { const e = ev.get(x); return `<button type="button" data-a="dia" data-d="${x}" class="${x.startsWith(ym) ? '' : 'fora'} ${x === hj ? 'hj' : ''}" aria-pressed="${x === d}" aria-label="${dm(x)}, ${e.length} itens"><b>${+x.slice(8)}</b>${e.slice(0, 2).map(i => `<em style="--c:${i.c}">${esc(i.t)}</em>`).join('')}${e.length > 2 ? `<small class="mut">+${e.length - 2}</small>` : ''}</button>`; }).join('')}</div></section>
    <section class="card"><div class="cab"><h2>${dm(d)}, ${SEM[semana(d)]}</h2><button type="button" class="b" data-a="fagenda">${ico('plus')}Compromisso</button></div>${ev.get(d).map(i => i.h).join('') || vazio('Nada marcado neste dia.')}</section>`;
  },
  relatorios() {
    const abas = [['categorias', 'Categorias'], ['es', 'Entradas e saídas'], ['contas', 'Contas']];
    return `${topo('Relatórios', seletorMes(U.ym))}<div class="abas" style="background:var(--card)">${abas.map(a => `<button type="button" data-a="aba" data-k="rel" data-v="${a[0]}" aria-pressed="${U.rel === a[0]}" style="${U.rel === a[0] ? 'background:var(--soft)' : ''}">${a[1]}</button>`).join('')}</div><section class="card"><div class="cab ferr">${U.rel === 'categorias' ? `<div class="abas grafs"><button type="button" data-a="aba" data-k="graf" data-v="rosca" aria-pressed="${U.graf === 'rosca'}" aria-label="Ver em rosca">${ico('chart-donut')}</button><button type="button" data-a="aba" data-k="graf" data-v="linha" aria-pressed="${U.graf === 'linha'}" aria-label="Ver evolução mês a mês">${ico('chart-line')}</button></div>` : '<span></span>'}<span class="acoesc"><button type="button" class="b" data-a="saida" data-k="print">${ico('printer')}Imprimir</button><button type="button" class="b" data-a="saida" data-k="pdf">${ico('file-pdf')}PDF</button></span></div>${R[U.rel]()}</section>`;
  },
  limites() {
    const cs = lista(S.categorias, false).filter(c => c.tipo === 'd');
    return `${topo('Limite de gastos', seletorMes(U.ym))}<section class="card"><p class="mut" style="margin-bottom:8px">Toque na categoria para definir quanto quer gastar por mês.</p>${cs.sort((a, b) => S.limites.has(b.id) - S.limites.has(a.id)).map(c => S.limites.has(c.id) ? barraLim(c.id, S.limites.get(c.id).valor, U.ym) : `<button type="button" class="li" data-a="flimite" data-id="${esc(c.id)}">${bCat(c)}<span class="t"><b>${esc(c.nome)}</b></span><span class="mut">Sem limite</span></button>`).join('')}</section>`;
  },
  contas() {
    const sd = M.saldos(S), li = c => `<button type="button" class="li" data-a="fconta" data-id="${esc(c.id)}">${bConta(c)}<span class="t"><b>${esc(c.nome)}</b><small>${c.soma ? 'Entra no saldo geral' : 'Fora do saldo geral'}</small></span><span class="v num">${din(sd.get(c.id))}</span></button>`, at = lista(S.contas, false), ar = lista(S.contas, true);
    return `${topo('Contas', `<button type="button" class="b p" data-a="fconta">${ico('plus')}Nova conta</button>`)}<section class="card">${at.map(li).join('') || vazio('Nenhuma conta ainda.')}<div class="li"><b class="t">Total</b><b class="v num">${din(M.soma(at.map(c => sd.get(c.id))))}</b></div></section>${ar.length ? `<section class="card"><h2>Contas arquivadas</h2>${ar.map(li).join('')}</section>` : ''}`;
  },
  cartoes() {
    if (S.cartoes.has(U.cartao)) return telaFatura();
    const hj = M.hoje(), li = c => { const u = M.limiteUsado(S, c.id); return `<div class="li">${bCartao(c)}<button type="button" class="t" data-a="fatura" data-id="${esc(c.id)}" data-m="${M.faturaDe(c, hj)}"><b>${esc(c.nome)}</b><small>Fecha dia ${c.fecha} · vence dia ${c.vence}</small></button><span class="v num">${din(c.limite - u)}<small>disponível</small></span><button type="button" class="ib" data-a="fcartao" data-id="${esc(c.id)}" aria-label="Editar ${esc(c.nome)}">${ico('pencil-simple')}</button></div>`; }, ar = lista(S.cartoes, true);
    return `${topo('Cartões', `<button type="button" class="b p" data-a="fcartao">${ico('plus')}Novo cartão</button>`)}<section class="card">${lista(S.cartoes, false).map(li).join('') || vazio('Nenhum cartão ainda.')}</section>${ar.length ? `<section class="card"><h2>Cartões arquivados</h2>${ar.map(li).join('')}</section>` : ''}`;
  },
  categorias() {
    const li = c => `<div class="li">${bCat(c)}<button type="button" class="t" data-a="fcat" data-id="${esc(c.id)}"><b>${esc(c.nome)}</b><small>${esc((c.subs || []).map(s => s.nome).join(', ') || 'Sem subcategorias')}</small></button>${ico('caret-right')}</div>`, cs = a => lista(S.categorias, a).filter(c => c.tipo === U.catTipo), ar = cs(true);
    return `${topo('Categorias', `<button type="button" class="b p" data-a="fcat">${ico('plus')}Nova categoria</button>`)}<section class="card">${abas2('catTipo', [['d', 'Despesas'], ['r', 'Receitas']])}${cs(false).map(li).join('') || vazio('Nenhuma categoria.')}</section>${ar.length ? `<section class="card"><h2>Arquivadas</h2>${ar.map(li).join('')}</section>` : ''}`;
  },
  ajustes() {
    const v = Vis.atual, mini = x => `style="${Object.entries(Vis.vars(x)).map(([k, y]) => k + ':' + y).join(';')}"`, mostra = '<span class="mini" aria-hidden="true"><i></i><div><u></u><b></b><s></s></div></span>';
    const card = (id, nome, x) => `<button type="button" class="tema" data-a="tema" data-id="${id}" aria-pressed="${v.tema === id}" ${mini(x)}>${mostra}<span>${v.tema === id ? '✓ ' : ''}${esc(nome)}</span></button>`;
    const cp = /^#[0-9a-f]{6}$/i.test(v.cor || '') ? v.cor : '#2f55c8', cb = /^#[0-9a-f]{6}$/i.test(v.botao || '') ? v.botao : '#ff7a59';
    return `${topo('Configurações')}<section class="card"><h2>Seu nome</h2><form data-s="nome" class="par" style="grid-template-columns:minmax(0,1fr) auto;align-items:end"><label>Como quer ser chamado<input id="p-nome" name="nome" maxlength="30" autocomplete="given-name" value="${esc(nomeDono())}"></label><button class="b p">Salvar</button></form></section>
    <section class="card" id="logos"><h2>Imagem dos bancos e cartões</h2><p class="mut peq" style="margin-bottom:6px">Toque em um banco e escolha a imagem dele, da galeria ou dos arquivos. Sem imagem, aparecem as letras.</p>${[['contas', false], ['cartoes', false], ['contas', true], ['cartoes', true]].flatMap(([k, arq]) => lista(S[k], arq).map(c => `<div class="li">${k === 'contas' ? bConta(c) : bCartao(c)}<label class="t logo"><b>${esc(c.nome)}</b><small>${k === 'contas' ? 'Conta' : 'Cartão'}${arq ? ' arquivad' + (k === 'contas' ? 'a' : 'o') : ''} · ${temImg(c) ? 'trocar imagem' : 'escolher imagem'}</small><input type="file" accept="image/*" id="g-${k}-${esc(c.id)}" data-logo="${k}" data-id="${esc(c.id)}"></label>${temImg(c) ? `<button type="button" class="ib" data-a="tiralogo" data-k="${k}" data-id="${esc(c.id)}" aria-label="Tirar imagem de ${esc(c.nome)}">${ico('trash')}</button>` : ico('plus')}</div>`)).join('')}</section>
    <section class="card"><h2>Claro ou escuro</h2><div class="abas" style="margin:0">${[['claro', 'Claro', 'sun'], ['escuro', 'Escuro', 'moon'], ['auto', 'Automático', 'circle-half']].map(m => `<button type="button" data-a="modo" data-v="${m[0]}" aria-pressed="${v.modo === m[0]}">${m[1]}</button>`).join('')}</div><p class="mut peq" style="margin-top:8px">No automático, o app segue o seu aparelho.</p></section>
    <section class="card"><h2>Temas</h2><div class="temas">${Object.entries(Vis.TEMAS).map(([id, t]) => card(id, t.nome, { tema: id })).join('')}</div><p class="mut peq" style="margin-top:10px">Os temas “Preto” ficam com o fundo todo preto no modo escuro.</p></section>
    <section class="card"><h2>Monte o seu</h2><div class="par" style="align-items:end"><label>Cor principal<input type="color" id="v-cor" data-vis="cor" value="${cp}" style="width:100%"></label><label>Cor dos botões<input type="color" id="v-botao" data-vis="botao" value="${cb}" style="width:100%"></label></div><label class="chk"><input type="checkbox" id="v-preto" data-vis="preto" ${v.preto ? 'checked' : ''}>Fundo preto no modo escuro</label><div class="temas">${card('meu', 'Meu tema', { ...v, tema: 'meu' })}</div></section>`;
  },
  copia() {
const n = window.nuvem;
    return `${topo('Minha conta')}<section class="card"><h2>Login</h2><p style="margin-bottom:14px">Você entrou como <b>${esc(n.email)}</b>. Use este mesmo e-mail no celular e no computador.</p><button type="button" class="b x" data-a="sair">Sair desta conta</button></section>
    ${n.instalado() ? '' : `<section class="card"><h2>Colocar no celular</h2>${n.podeInstalar() ? `<button type="button" class="b p" data-a="instalar">${ico('download-simple')}Instalar aplicativo</button>` : '<p>No iPhone, abra este site no Safari, toque em Compartilhar e depois em “Adicionar à Tela de Início”. Na primeira vez, entre de novo com seu e-mail e senha. No Android, use o menu do Chrome e “Instalar app”.</p>'}</section>`}
    <section class="card"><h2>Cópia dos dados</h2><p style="margin-bottom:14px">A planilha abre no Excel. A cópia de segurança serve para trazer tudo de volta neste aplicativo.</p><div class="bots"><button type="button" class="b" data-a="baixar">Baixar planilha</button><button type="button" class="b" data-a="copiaseg">Baixar cópia de segurança</button><label class="b" style="color:var(--pri);cursor:pointer;font-size:16px">Trazer dados de uma cópia<input id="c-arq" type="file" accept=".json,application/json" style="position:absolute;opacity:0;width:1px;height:1px;min-height:0;padding:0"></label></div></section>`;
  },
};
const abas2 = (k, ops) => `<div class="abas">${ops.map(o => `<button type="button" data-a="aba" data-k="${k}" data-v="${o[0]}" aria-pressed="${U[k] === o[0]}">${o[1]}</button>`).join('')}</div>`;
const pct = (v, t) => t ? Math.max(0, v / t * 100) : 0;
function barraCat(id, v, total, subs) {
  const c = S.categorias.get(id);
  return `<div class="li">${bCat(c)}<button type="button" class="t" data-a="vercat" data-id="${esc(id || '')}"><b>${esc(c?.nome || 'Sem categoria')}</b>${subs ? `<small>${esc(subs)}</small>` : ''}<div class="barra" style="--c:${cor(c?.cor)}"><i style="width:${pct(v, total)}%"></i></div></button><span class="v num">${din(v)}<small>${pct(v, total).toFixed(1).replace('.', ',')}%</small></span></div>`;
}
function barraLim(id, lim, ym) {
  const c = S.categorias.get(id), g = M.soma(M.todos(S, M.fimMes(ym)).filter(l => l.tipo === 'd' && l.cat === id && l.data.startsWith(ym)).map(l => l.valor)), e = g > lim;
  return `<div class="li">${bCat(c)}<button type="button" class="t" data-a="flimite" data-id="${esc(id)}"><b>${esc(c.nome)}</b><small class="${e ? 'd' : ''}">${e ? 'Passou ' + din(g - lim) : 'Ainda pode gastar ' + din(lim - g)}</small><div class="barra" style="--c:${e ? 'var(--desp)' : 'var(--rec)'}"><i style="width:${Math.min(100, pct(g, lim))}%"></i></div></button><span class="v num">${din(g)}<small>de ${din(lim)}</small></span></div>`;
}
function listaLanc() {
  const f = U.f, ym = U.ym, largo = f.per, fim = f.per === 'ano' ? ym.slice(0, 4) + '-12-31' : M.fimMes(f.per && ym < M.hoje().slice(0, 7) ? M.hoje().slice(0, 7) : ym), pre = f.per === 'tudo' ? '' : f.per === 'ano' ? ym.slice(0, 4) : ym, tds = M.todos(S, fim), b = f.busca.trim().toLowerCase(), cartao = f.origem.startsWith('k:') ? f.origem.slice(2) : '', conta = f.origem.startsWith('c:') ? f.origem.slice(2) : '';
  const comCartao = largo || cartao || f.cat || b;
  const ls = tds.filter(l => l.data.startsWith(pre) && (comCartao || !l.cartao || l.tipo === 'f') && (!cartao || l.cartao === cartao) && (!conta || l.conta === conta || l.destino === conta) && (!f.cat || l.cat === f.cat)
    && (!b || (l.desc + ' ' + (l.obs || '')).toLowerCase().includes(b)) && (!f.tipo || (f.tipo === 'np' ? !l.pago && !l.cartao : f.tipo === 'fx' ? l.rep || l.fx && !l.parc : f.tipo === 'pc' ? l.parc : l.tipo === f.tipo)));
  const filtrado = Object.values(f).some(Boolean); let h = '', d = '';
  const abertas = filtrado && f.tipo !== 'np' ? [] : faturasAbertas(tds, ym + '-01', fim).filter(() => !conta && !f.cat && !b);
  const it = largo ? ls.slice(-300).reverse().map(l => ({ d: l.data, h: linhaLanc(l) })) : [...ls.map(l => ({ d: l.data, h: linhaLanc(l) })), ...abertas.map(x => ({ d: x.v, h: linhaFatura(x) }))].sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
  for (const x of it) { if (x.d !== d) { d = x.d; h += `<p class="dia">${dma(d)}, ${SEM[semana(d)]}</p>`; } h += x.h; }
  if (largo && ls.length > 300) h = `<p class="mut peq" style="padding-top:10px">Mostrando os 300 mais recentes de ${ls.length}. Use os filtros ou a busca para achar os outros. Os totais somam todos.</p>` + h;
  const hm = M.hoje().slice(0, 7);
  let pe;
  if (!filtrado) { const sd = M.soma(M.saldos(S, ym < hm ? fim : undefined).values()), r = M.resumo(S, ym, tds); pe = `<span class="mut">Receitas <b class="r num">${din(r.rec)}</b></span><span class="mut">Despesas <b class="d num">${din(r.desp)}</b></span><span class="mut">Saldo <b class="az num">${din(sd)}</b></span>${ym >= hm ? `<span class="mut">Previsto <b class="num">${din(M.saldoPrevisto(S, ym))}</b></span>` : ''}`; }
  else { const s = t => M.soma(ls.filter(l => l.tipo === t).map(l => l.valor)); pe = `<span class="mut">${ls.length} lançamentos</span><span class="mut">Receitas <b class="r num">${din(s('r'))}</b></span><span class="mut">Despesas <b class="d num">${din(s('d'))}</b></span>`; }
  return (h || vazio(filtrado ? 'Nada encontrado com esses filtros.' : 'Nenhum lançamento neste mês.')) + `<div class="rodape">${pe}</div>`;
}
function telaFatura() {
  const id = U.cartao, c = S.cartoes.get(id), m = U.fat || M.faturaDe(c, M.hoje()), ls = M.todos(S, M.addMes(m, 1) + '-31'), f = M.faturas(ls, id).get(m) || { total: 0, pago: 0, itens: [], pags: [] }, falta = f.total - f.pago, fe = M.fechamento(c, m), ve = M.vencimento(c, m), hj = M.hoje();
  const st = falta <= 0 && f.pago > 0 ? 'Paga' : hj < fe ? 'Aberta' : 'Fechada';
  return `${topo(`Fatura ${esc(c.nome)}`, `<button type="button" class="b" data-a="voltacartoes">${ico('caret-left')}Todos os cartões</button>`)}${seletorMes(m, 'mesfat')}
  <section class="card" style="margin-top:16px"><div class="cab"><div><p class="mut">Total da fatura <span class="et">${st}</span></p><strong class="num" style="font-size:32px">${din(f.total)}</strong><p class="mut peq">Fecha em ${dma(fe)} · vence em ${dma(ve)}</p>${f.pago ? `<p class="peq">Pago ${din(f.pago)}${falta > 0 ? ` · falta ${din(falta)}` : ''}</p>` : ''}</div></div><div class="bots">${falta > 0 ? `<button type="button" class="b p" data-a="pagarfat">Pagar fatura</button>` : ''}<button type="button" class="b" data-a="novocartao">${ico('plus')}Compra no cartão</button></div></section>
  <section class="card"><h2>Compras</h2>${f.itens.map(l => linhaLanc(l, true)).join('') || vazio('Nenhuma compra nesta fatura.')}</section>${f.pags.length ? `<section class="card"><h2>Pagamentos</h2>${f.pags.map(l => linhaLanc(l, true)).join('')}</section>` : ''}`;
}
// meses mostrados na evolução, conforme o período escolhido
function mesesEv() {
  const hm = M.hoje().slice(0, 7), r = [];
  let a, b;
  if (U.per === 'ano') { a = U.ym.slice(0, 4) + '-01'; b = U.ym.slice(0, 4) + '-12'; }
  else if (U.per === 'tudo') { b = hm; a = b; for (const l of S.lancs.values()) if (!l.excl && l.data?.slice(0, 7) < a) a = l.data.slice(0, 7); }
  else { b = U.ym; a = M.addMes(b, -11); }
  for (let m = a; m <= b; m = M.addMes(m, 1)) r.push(m);
  return r;
}
function dadosEv(tipo) {
  const ms = mesesEv(), pos = new Map(ms.map((m, i) => [m, i])), cs = new Map();
  for (const l of M.todos(S, M.fimMes(ms.at(-1)))) { const i = pos.get(l.data.slice(0, 7)); if (l.tipo !== tipo || i === undefined) continue; const c = cs.get(l.cat) || cs.set(l.cat, { v: ms.map(() => 0), t: 0 }).get(l.cat); c.v[i] += l.valor; c.t += l.valor; }
  return { ms, cs: [...cs].sort((a, b) => b[1].t - a[1].t) };
}
const mesCurto = m => MES[+m.slice(5) - 1].slice(0, 3) + '/' + m.slice(2, 4);
function evolucao() {
  const { ms, cs } = dadosEv(U.relTipo);
  if (!cs.length) return vazio('Nada neste período.');
  const mx = Math.max(1, ...cs.flatMap(c => c[1].v)), x = i => ms.length > 1 ? i / (ms.length - 1) * 600 : 300, y = v => 194 - v / mx * 184, foco = cs.some(c => (c[0] || '') === U.evCat) ? U.evCat : null;
  const ordem = [...cs].reverse().sort((a, b) => ((a[0] || '') === foco) - ((b[0] || '') === foco));
  return `<p class="mut peq" style="display:flex;justify-content:space-between"><span>Mais alto: ${din(mx)}</span><span>${foco !== null ? esc(S.categorias.get(foco)?.nome || 'Sem categoria') : 'Toque numa categoria para destacar'}</span></p>
  <svg class="linha" viewBox="0 0 600 200" preserveAspectRatio="none" role="img" aria-label="Evolução por categoria"><path d="M0 194H600" stroke="var(--line)" vector-effect="non-scaling-stroke"/>${ordem.map(([id, c]) => `<polyline points="${c.v.map((v, i) => x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ')}" fill="none" stroke="${cor(S.categorias.get(id)?.cor)}" stroke-width="${(id || '') === foco ? 4 : 2.2}" opacity="${foco === null || (id || '') === foco ? 1 : .15}" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`).join('')}</svg>
  <p class="mut peq" style="display:flex;justify-content:space-between"><span>${mesCurto(ms[0])}</span><span>${mesCurto(ms[ms.length >> 1])}</span><span>${mesCurto(ms.at(-1))}</span></p>
  <div class="rolar"><table class="ev"><thead><tr><th>Categoria</th>${ms.map(m => `<th>${mesCurto(m)}</th>`).join('')}<th>Total</th></tr></thead><tbody>${cs.map(([id, c]) => `<tr class="${(id || '') === foco ? 'on' : ''}"><th><button type="button" data-a="evcat" data-id="${esc(id || '')}" aria-pressed="${(id || '') === foco}"><i style="background:${cor(S.categorias.get(id)?.cor)}"></i>${esc(S.categorias.get(id)?.nome || 'Sem categoria')}</button></th>${c.v.map(v => `<td class="${v ? '' : 'mut'}">${cur(v)}</td>`).join('')}<td><b>${cur(c.t)}</b></td></tr>`).join('')}<tr><th>Total</th>${ms.map((m, i) => `<td><b>${cur(M.soma(cs.map(c => c[1].v[i])))}</b></td>`).join('')}<td><b>${cur(M.soma(cs.map(c => c[1].t)))}</b></td></tr></tbody></table></div>`;
}

// ---------- imprimir e PDF ----------
const nomeC = id => S.categorias.get(id)?.nome || 'Sem categoria', corC = id => cor(S.categorias.get(id)?.cor), ondeL = l => l.cartao ? 'Cartão ' + (S.cartoes.get(l.cartao)?.nome || '?') : l.tipo === 't' ? `${S.contas.get(l.conta)?.nome || '?'} → ${S.contas.get(l.destino)?.nome || '?'}` : S.contas.get(l.conta)?.nome || '?';
const real = c => num(c), subL = l => (S.categorias.get(l.cat)?.subs || []).find(s => s.id === l.sub)?.nome || '';
function documento(det) {
  const ym = U.ym, hm = M.hoje().slice(0, 7), T = { d: 'Despesas', r: 'Receitas' }, partes = [], r = { nome: nomeDono(), partes, periodo: nomeMes(ym) };
  const LC = ['Data', 'Descrição', 'Subcategoria', 'Conta ou cartão', 'Valor'], LG = ['Data', 'Descrição', 'Categoria', 'Conta ou cartão', 'Valor'], larg = { 0: 20, 2: 38, 3: 40, 4: 26 };
  if (U.rel === 'categorias') {
    const ev = U.graf === 'linha', ms = ev ? mesesEv() : null, pre = U.per === 'tudo' ? '' : U.per === 'ano' ? ym.slice(0, 4) : ym;
    const dentro = l => ev ? l.data.slice(0, 7) >= ms[0] && l.data.slice(0, 7) <= ms.at(-1) : l.data.startsWith(pre), fim = ev ? M.fimMes(ms.at(-1)) : U.per === 'ano' ? pre + '-12-31' : M.fimMes(U.per === 'tudo' ? hm : ym), ls = M.todos(S, fim).filter(dentro);
    r.titulo = ev ? 'Evolução por categoria' : 'Relatório por categoria';
    r.periodo = ev ? `${nomeMes(ms[0])} a ${nomeMes(ms.at(-1))}` : U.per === 'ano' ? 'Ano de ' + pre : U.per === 'tudo' ? (ls.length ? `${dma(ls[0].data)} a ${dma(ls.at(-1).data)}` : 'Todo o histórico') : nomeMes(ym);
    if (!ev) r.roscas = [];
    for (const t of 'dr') {
      const cs = M.porCategoria(ls, t), tot = M.soma(cs.map(c => c[1].v)); if (!cs.length) continue;
      if (ev) {
        const e = dadosEv(t), G = 11; r.deitado = true;
        for (let i = 0; i < e.cs.length; i += G) { const g = e.cs.slice(i, i + G), ult = i + G >= e.cs.length; partes.push({ h: T[t] + (i ? ' (continuação)' : ''), miudo: true, col: ['Mês', ...g.map(c => nomeC(c[0])), ...(ult ? ['Total'] : [])], num: [...g.map((_, k) => k + 1), ...(ult ? [g.length + 1] : [])], lin: e.ms.map((m, k) => [mesCurto(m), ...g.map(c => real(c[1].v[k])), ...(ult ? [real(M.soma(e.cs.map(c => c[1].v[k])))] : [])]), pe: ['Total', ...g.map(c => real(c[1].t)), ...(ult ? [real(tot)] : [])] }); }
      } else {
        r.roscas.push({ nome: `${T[t]}: R$ ${real(tot)}`, itens: cs.map(([id, x]) => ({ cor: corC(id), v: x.v })) });
        partes.push({ h: T[t], col: ['Categoria', 'Valor (R$)', '%'], num: [1, 2], larg: { 1: 36, 2: 22 }, cores: cs.map(c => corC(c[0])), lin: cs.map(([id, x]) => [nomeC(id), real(x.v), pct(x.v, tot).toFixed(1).replace('.', ',') + '%']), pe: ['Total', real(tot), '100%'] });
      }
    }
    if (det) for (const t of 'dr') for (const [id, x] of M.porCategoria(ls, t)) partes.push({ h: `${T[t].slice(0, -1)} · ${nomeC(id)}`, cor: corC(id), col: LC, num: [4], larg, lin: ls.filter(l => l.tipo === t && l.cat === id).map(l => [dma(l.data), l.desc + (l.parc ? ` (${l.parc})` : ''), subL(l), ondeL(l), real(l.valor)]), pe: ['Total', '', '', '', real(x.v)] });
  } else if (U.rel === 'es') {
    const ln = linhasEs(); r.titulo = 'Entradas e saídas';
    let a = ym + '-01', b = M.fimMes(ym);
    if (U.es === 'mes') { a = M.addMes(ym, -11) + '-01'; r.periodo = `${nomeMes(M.addMes(ym, -11))} a ${nomeMes(ym)}`; } else if (U.es === 'ano') { a = '0000'; b = hm.slice(0, 4) + '-12-31'; r.periodo = ln.length ? `${ln[0][0]} a ${ln.at(-1)[0]}` : ''; }
    const s = i => M.soma(ln.map(l => l[i]));
    partes.push({ col: ['Período', 'Entradas (R$)', 'Saídas (R$)', 'Resultado (R$)'], num: [1, 2, 3], larg: { 1: 36, 2: 36, 3: 38 }, lin: ln.map(l => [l[0], real(l[1]), real(l[2]), real(l[1] - l[2])]), pe: ['Total', real(s(1)), real(s(2)), real(s(1) - s(2))] });
    if (det) { const ls = M.todos(S, b).filter(l => l.data >= a); for (const t of 'rd') { const q = ls.filter(l => l.tipo === t); if (q.length) partes.push({ h: t === 'r' ? 'Entradas' : 'Saídas', col: LG, num: [4], larg, lin: q.map(l => [dma(l.data), l.desc + (l.parc ? ` (${l.parc})` : ''), nomeC(l.cat), ondeL(l), real(l.valor)]), pe: ['Total', '', '', '', real(M.soma(q.map(l => l.valor)))] }); } }
  } else if (U.rel === 'contas') {
    const id = U.relConta, ini = M.saldoConta(S, id, M.addDias(ym + '-01', -1)), ls = M.todos(S, M.fimMes(ym)).filter(l => l.pago && l.data.startsWith(ym) && M.efeito(l, id)), ef = ls.map(l => M.efeito(l, id)), en = M.soma(ef.filter(v => v > 0)), sa = M.soma(ef.filter(v => v < 0));
    r.titulo = 'Conta ' + (S.contas.get(id)?.nome || '');
    partes.push({ col: ['Resumo', 'Valor (R$)'], num: [1], larg: { 1: 40 }, lin: [['Saldo no começo do mês', real(ini)], ['Entradas', real(en)], ['Saídas', real(sa)]], pe: ['Saldo no fim do mês', real(ini + en + sa)] });
    if (det) { let s = ini; partes.push({ h: 'Movimentações', col: ['Data', 'Descrição', 'Categoria', 'Valor', 'Saldo'], num: [3, 4], larg: { 0: 20, 2: 42, 3: 27, 4: 28 }, lin: ls.map((l, i) => { s += ef[i]; return [dma(l.data), l.tipo === 'f' ? 'Fatura ' + (S.cartoes.get(l.cartao)?.nome || '') : l.desc, l.tipo === 't' ? ondeL(l) : 'dr'.includes(l.tipo) ? nomeC(l.cat) : '', real(ef[i]), real(s)]; }) }); }
  }
  return r;
}
const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
let pdfPronto = null;
function linhasEs() {
    const ln = [], ls = M.todos(S, M.fimMes(U.ym)), ym = U.ym;
    if (U.es === 'mes') for (let i = 11; i >= 0; i--) { const m = M.addMes(ym, -i), r = M.resumo(S, m, ls); if (r.rec || r.desp) ln.push([MES[+m.slice(5) - 1].slice(0, 3) + '/' + m.slice(2, 4), r.rec, r.desp]); }
    else if (U.es === 'ano') { const anos = new Map(); for (const l of M.todos(S, M.hoje().slice(0, 4) + '-12-31')) if ('dr'.includes(l.tipo)) { const a = l.data.slice(0, 4), x = anos.get(a) || [0, 0]; x[l.tipo === 'd' ? 1 : 0] += l.valor; anos.set(a, x); } for (const [a, x] of [...anos].sort()) ln.push([a, ...x]); }
    else for (let d = ym + '-01'; d.startsWith(ym);) { const f0 = M.addDias(d, 6 - semana(d)), f = f0 > M.fimMes(ym) ? M.fimMes(ym) : f0, s = t => M.soma(ls.filter(l => l.tipo === t && l.data >= d && l.data <= f).map(l => l.valor)); ln.push([`${d.slice(8)} a ${f.slice(8)}`, s('r'), s('d')]); d = M.addDias(f, 1); }
    return ln;
}
const R = {
  categorias() {
    if (U.graf === 'linha') return abas2('relTipo', [['d', 'Despesas'], ['r', 'Receitas']]) + abas2('per', [['mes', '12 meses'], ['ano', 'Ano ' + U.ym.slice(0, 4)], ['tudo', 'Tudo']]) + evolucao();
    const pre = U.per === 'tudo' ? '' : U.per === 'ano' ? U.ym.slice(0, 4) : U.ym, hm = M.hoje().slice(0, 7), ls = M.todos(S, U.per === 'ano' ? pre + '-12-31' : M.fimMes(U.per === 'tudo' ? hm : U.ym)).filter(l => l.data.startsWith(pre)), cs = M.porCategoria(ls, U.relTipo), t = M.soma(cs.map(c => c[1].v));
    let a = 0; const C = 2 * Math.PI * 40;
    const arcos = cs.filter(c => c[1].v > 0).map(([id, x]) => { const p = x.v / t * C, s = `<circle cx="50" cy="50" r="40" fill="none" stroke="${cor(S.categorias.get(id)?.cor)}" stroke-width="16" stroke-dasharray="${Math.max(p - .8, .4)} ${C}" stroke-dashoffset="${-a}" transform="rotate(-90 50 50)"><title>${esc(S.categorias.get(id)?.nome || 'Sem categoria')}: ${din(x.v)}</title></circle>`; a += p; return s; }).join('');
    const subs = (id, x) => { const c = S.categorias.get(id); return [...x.subs].filter(([s]) => s).map(([s, v]) => `${c?.subs?.find(k => k.id === s)?.nome || '?'} ${din(v)}`).join(' · '); };
    return abas2('relTipo', [['d', 'Despesas'], ['r', 'Receitas']]) + abas2('per', [['mes', 'Este mês'], ['ano', 'Ano ' + U.ym.slice(0, 4)], ['tudo', 'Tudo']]) + (cs.length ? `<div class="rel"><div>${cs.map(([id, x]) => barraCat(id, x.v, t, subs(id, x))).join('')}<div class="li"><b class="t">Total</b><b class="v num">${din(t)}</b></div></div><svg class="rosca" viewBox="0 0 100 100" role="img" aria-label="Divisão por categoria">${arcos}<text x="50" y="47" text-anchor="middle" font-size="6">Total</text><text x="50" y="57" text-anchor="middle" font-size="8" font-weight="700">${din(t)}</text></svg></div><p class="mut peq" style="margin-top:12px">As compras no cartão contam na data da compra.</p>` : vazio('Nada neste período.'));
  },
  es() {
    const ln = linhasEs();
    const mx = Math.max(1, ...ln.flatMap(l => [l[1], l[2]]));
    return abas2('es', [['mes', 'Por mês'], ['ano', 'Por ano'], ['semana', 'Por semana']]) + (ln.length ? `<p class="mut peq"><span class="r">Entradas</span> em cima, <span class="d">saídas</span> embaixo. À direita, o que sobrou.</p>` + ln.map(([n, r, d]) => `<div class="es"><b>${n}</b><div><div class="num peq">${din(r)}</div><div class="barra" style="--c:var(--rec)"><i style="width:${pct(r, mx)}%"></i></div><div class="barra" style="--c:var(--desp)"><i style="width:${pct(d, mx)}%"></i></div><div class="num peq">${din(d)}</div></div><b class="num ${r - d < 0 ? 'd' : 'r'}" style="text-align:end">${din(r - d)}</b></div>`).join('') : vazio('Nada para mostrar.'));
  },
  contas() {
    const cs = lista(S.contas, false); if (!cs.length) return vazio('Cadastre uma conta primeiro.');
    if (!S.contas.has(U.relConta)) U.relConta = contaMaisUsada();
    const id = U.relConta, ym = U.ym, fim = M.fimMes(ym), pg = [...S.lancs.values()].filter(l => !l.excl && l.pago), pts = []; let s = M.saldoConta(S, id, M.addDias(ym + '-01', -1)), ent = 0, sai = 0;
    const ini = s;
    for (let d = ym + '-01'; d <= fim; d = M.addDias(d, 1)) { for (const l of pg) if (l.data === d) { const e = M.efeito(l, id); s += e; e > 0 ? ent += e : sai -= e; } pts.push(s); }
    const mx = Math.max(...pts, 0), mn = Math.min(...pts, 0), h = mx - mn || 1, x = i => i / (pts.length - 1) * 600, y = v => 190 - (v - mn) / h * 170;
    let p = `M0 ${y(pts[0])}`; pts.forEach((v, i) => { if (i) p += `H${x(i)}V${y(v)}`; });
    return `<select id="r-conta" data-u="relConta" aria-label="Conta">${cs.map(c => `<option value="${esc(c.id)}" ${c.id === id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select><p style="margin:18px 0 6px">Saldo no fim do mês <b class="num" style="font-size:24px">${din(s)}</b></p><svg class="linha" viewBox="0 0 600 200" preserveAspectRatio="none" role="img" aria-label="Saldo dia a dia"><path d="${p}V${y(0)}H0Z" fill="var(--pri)" opacity=".14"/><path d="${p}" fill="none" stroke="var(--pri)" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg><p class="mut peq" style="display:flex;justify-content:space-between"><span>01/${ym.slice(5)}</span><span>maior saldo ${din(Math.max(...pts))}</span><span>${dm(fim)}</span></p>${[['Saldo no começo do mês', ini, ''], ['Entradas', ent, 'r'], ['Saídas', -sai, 'd']].map(r => `<div class="li"><span class="t">${r[0]}</span><b class="v num ${r[2]}">${din(r[1])}</b></div>`).join('')}<p class="mut peq">Aqui contam também transferências e pagamentos de fatura.</p>`;
  },
};
function desenhar() {
  if (!pronto) return;
  menu();
  const a = document.activeElement;
  if (a && a.id === 'f-busca' && tela === 'lancamentos') { $('#lista').innerHTML = listaLanc(); return; }
  const foco = a && main.contains(a) ? a.id ? '#' + a.id : a.dataset.a ? `[data-a="${a.dataset.a}"]${a.dataset.id ? `[data-id="${CSS.escape(a.dataset.id)}"]` : ''}${a.dataset.n ? `[data-n="${a.dataset.n}"]` : ''}${a.dataset.v ? `[data-v="${a.dataset.v}"]` : ''}${a.dataset.d ? `[data-d="${a.dataset.d}"]` : ''}` : '' : '';
  main.innerHTML = V[tela]();
  if (foco) main.querySelector(foco)?.focus({ preventScroll: true });
}
let quadro; const redesenhar = () => { cancelAnimationFrame(quadro); quadro = requestAnimationFrame(desenhar); };

// ---------- janelas ----------
const cabecalho = t => `<div class="cab"><h2 id="dlgt">${t}</h2><button type="button" class="ib" data-a="fechar" aria-label="Fechar">${ico('x')}</button></div>`;
function abrir(nome, arg, vals) { aberto = { nome, arg }; dlg.innerHTML = J[nome](arg); if (vals) repor(vals); ajustar(); if (!dlg.open) dlg.showModal(); }
const fechar = () => { aberto = null; dlg.close(); };
dlg.addEventListener('close', () => { aberto = null; dlg.innerHTML = ''; });
dlg.addEventListener('click', e => { if (e.target === dlg) fechar(); });
const ler = (f = dlg.querySelector('form')) => { if (!f) return null; const o = {}; for (const e of f.elements) if (e.name && !(e.type === 'radio' && !e.checked)) o[e.name] = e.type === 'checkbox' ? e.checked : e.value; return o; };
const repor = v => { for (const e of dlg.querySelector('form')?.elements || []) if (e.name in v) e.type === 'checkbox' ? e.checked = v[e.name] : e.type === 'radio' ? e.checked = e.value === v[e.name] : e.value = v[e.name]; };
const cent = t => { const n = +String(t).replace(/\D/g, '') || 0; return String(t).trim().startsWith('-') ? -n : n; };
const campoV = (n, v, neg, id = 'd-' + n) => `<input id="${id}" name="${n}" data-din="${neg ? 'neg' : ''}" inputmode="${neg ? 'text' : 'numeric'}" autocomplete="off" value="${num(v || 0)}">`;
const op = (v, t, s) => `<option value="${esc(v)}" ${v === s ? 'selected' : ''}>${esc(t)}</option>`;
const opContas = (s, so) => lista(S.contas).filter(c => !c.arq || c.id === s).map(c => op(so ? c.id : 'c:' + c.id, c.nome, so ? s : 'c:' + s)).join('');
const opCats = (tipo, s) => op('', 'Sem categoria', s) + lista(S.categorias).filter(c => c.tipo === tipo && (!c.arq || s?.split('/')[0] === c.id)).map(c => `<optgroup label="${esc(c.nome)}">${op(c.id, c.nome, s)}${(c.subs || []).map(x => op(c.id + '/' + x.id, `${c.nome} · ${x.nome}`, s)).join('')}</optgroup>`).join('');
const cores = (v) => `<label>Cor<input type="color" id="d-cor" name="cor" value="${cor(v || '#5b6ee0')}"></label>`;
const ICONES = 'shapes shopping-cart fork-knife house-line buildings car airplane-tilt heartbeat barbell student book gift game-controller paw-print phone wifi-high lightning drop receipt percent credit-card briefcase star key user chart-line-up swatches dots-three list-bullets warning-circle'.split(' ');

const J = {
  menu: () => `${cabecalho('Menu')}<div class="menug">${TELAS.filter(Boolean).map(t => `<a href="#${t[0]}">${ico(t[2])}${t[1]}</a>`).join('')}</div>`,
  mesano(a) { const y = +a.ano; return `${cabecalho('Escolher mês')}<div class="mes" style="background:var(--soft);justify-content:space-between;margin-bottom:12px"><button type="button" class="ib" data-a="ano" data-n="-1" aria-label="Ano anterior">${ico('caret-left')}</button><b>${y}</b><button type="button" class="ib" data-a="ano" data-n="1" aria-label="Próximo ano">${ico('caret-right')}</button></div><div class="menug">${MES.map((m, i) => { const v = `${y}-${String(i + 1).padStart(2, '0')}`; return `<button type="button" class="b ${v === a.m ? 'p' : ''}" data-a="vaimes" data-m="${v}">${m.slice(0, 3)}</button>`; }).join('')}</div><button type="button" class="b larg" style="margin-top:12px" data-a="vaimes" data-m="${M.hoje().slice(0, 7)}">Voltar para o mês atual</button>`; },
  // a: {tipo, l (lançamento existente), conta, cartao, data}
  lanc(a) {
    const l = a.id ? acha(a.id) : null, t = a.tipo, n = l || {}, novo = !l, ult = guarda.get('conta'), primeira = contaMaisUsada();
    const conta = n.conta || (S.contas.has(ult) && !S.contas.get(ult).arq ? ult : primeira), org = n.cartao || a.cartao ? 'k:' + (n.cartao || a.cartao) : 'c:' + conta;
    if (!S.contas.size) return `${cabecalho('Novo lançamento')}<p>Cadastre uma conta primeiro.</p><div class="bots" style="margin-top:14px"><button type="button" class="b p" data-a="fconta">Nova conta</button></div>`;
    return `${cabecalho(novo ? 'Novo lançamento' : 'Editar lançamento')}<form data-s="lanc" data-t="${t}">
    ${novo || ('dr'.includes(t) && !n.fx) ? `<div class="abas" style="margin:0">${[['d', 'Despesa'], ['r', 'Receita'], ...(novo && !a.cartao ? [['t', 'Transferência']] : [])].map(x => `<button type="button" data-a="tipolanc" data-t="${x[0]}" aria-pressed="${x[0] === t}">${x[1]}</button>`).join('')}</div>` : ''}
    <label>Valor (R$)${campoV('valor', n.valor).replace('<input', '<input class="grande"')}</label>
    <label>Descrição<input id="d-desc" name="desc" list="d-sug" autocomplete="off" maxlength="80" value="${esc(n.desc || '')}" placeholder="${t === 't' ? 'Transferência' : 'Ex.: mercado'}"></label><datalist id="d-sug">${[...new Set([...S.lancs.values()].filter(x => x.tipo === t).map(x => x.desc))].slice(-80).map(d => `<option value="${esc(d)}">`).join('')}</datalist>
    ${t === 't' ? `<div class="par"><label>De<select id="d-conta" name="conta">${opContas(conta, 1)}</select></label><label>Para<select id="d-destino" name="destino">${opContas(n.destino || lista(S.contas, false).find(c => c.id !== conta)?.id, 1)}</select></label></div>`
      : `<div class="par"><label>Conta ou cartão<select id="d-origem" name="origem"><optgroup label="Contas">${opContas(org.startsWith('c:') ? org.slice(2) : '')}</optgroup><optgroup label="Cartões">${lista(S.cartoes).filter(c => !c.arq || 'k:' + c.id === org).map(c => op('k:' + c.id, c.nome, org)).join('')}</optgroup></select></label><label>Categoria<select id="d-cat" name="cat">${opCats(t, n.cat ? n.cat + (n.sub ? '/' + n.sub : '') : '')}</select></label></div>`}
    <div class="par"><label>Data<input id="d-data" type="date" name="data" required value="${n.data || a.data || M.hoje()}"></label>${t === 't' ? '' : `<label data-so="k">Fatura<select id="d-fat" name="fat" data-atual="${esc(n.fat || a.fat || '')}"></select></label>`}<label class="chk" data-so="c" style="align-self:end"><input type="checkbox" id="d-pago" name="pago" ${novo || n.pago ? 'checked' : ''}>${t === 'r' ? 'Já recebi' : t === 't' ? 'Já transferi' : 'Já paguei'}</label></div>
    ${n.fx || !novo ? '' : `<div class="par"><label>Repetição<select id="d-rep" name="rep">${op('', 'Não repete')}${op('fixo', 'Fixo (repete sempre)')}${op('parc', 'Parcelado')}</select></label><label data-so="rep">De quanto em quanto<select id="d-freq" name="freq">${Object.entries(M.FREQ).map(([k, v]) => op(k, v[2], 'mensal')).join('')}</select></label></div>
    <div class="par" data-so="parc"><label>Quantas parcelas<input id="d-total" name="total" type="number" min="2" max="420" value="2" inputmode="numeric"></label><label>Começa na parcela<input id="d-p0" name="p0" type="number" min="1" max="420" value="1" inputmode="numeric"></label></div><p class="mut peq" data-so="parc">O valor lá em cima é o de cada parcela.</p>`}
    <label>Observação<input id="d-obs" name="obs" maxlength="300" value="${esc(n.obs || '')}"></label>
    ${n.fx && !novo ? `<label>Aplicar em<select id="d-esc" name="escopo">${op('um', 'Só neste')}${op('frente', 'Neste e nos próximos')}</select></label>` : ''}
    <p class="erro" role="alert"></p><div class="bots"><button class="b p">Salvar</button>${novo ? '<button class="b" value="mais" name="mais">Salvar e criar outro</button>' : `<button type="button" class="b" data-a="duplicar" data-id="${esc(l.id)}">${ico('copy')}Copiar</button><button type="button" class="b x" data-a="excluir" data-id="${esc(l.id)}">${ico('trash')}Excluir</button>`}</div></form>`;
  },
  pagfat(a) {
    const l = a.id ? acha(a.id) : null, c = S.cartoes.get(l?.cartao || a.cartao), m = l?.fat || a.fat, f = M.faturas(M.todos(S, M.addMes(m, 1) + '-31'), l?.cartao || a.cartao).get(m), ult = guarda.get('conta');
    return `${cabecalho(`${l ? 'Pagamento da' : 'Pagar'} fatura ${esc(c?.nome || '')}`)}<form data-s="pagfat"><p class="mut">Fatura de ${nomeMes(m).toLowerCase()}. Isto só registra o pagamento aqui. O pagamento de verdade você faz no banco.</p><label>Valor (R$)${campoV('valor', l ? l.valor : f.total - f.pago).replace('<input', '<input class="grande"')}</label><div class="par"><label>Pagar com<select id="d-conta" name="conta">${opContas(l?.conta || (S.contas.has(ult) ? ult : contaMaisUsada()), 1)}</select></label><label>Data<input id="d-data" type="date" required name="data" value="${l?.data || M.hoje()}"></label></div><p class="erro" role="alert"></p><div class="bots"><button class="b p">${l ? 'Salvar' : 'Registrar pagamento'}</button>${l ? `<button type="button" class="b x" data-a="excluir" data-id="${esc(l.id)}">${ico('trash')}Excluir</button>` : ''}</div></form>`;
  },
  conta(a) {
    const c = S.contas.get(a.id), sd = c ? M.saldoConta(S, a.id) : 0;
    return `${cabecalho(c ? 'Editar conta' : 'Nova conta')}<form data-s="conta"><label>Nome<input id="d-nome" name="nome" required maxlength="40" value="${esc(c?.nome || '')}"></label><div class="par"><label>${c ? 'Saldo de hoje (R$)' : 'Saldo atual (R$)'}${campoV('saldo', sd, 1)}</label>${cores(c?.cor)}</div>${c ? '<p class="mut peq">Se o saldo não bate com o do banco, corrija aqui. O app cria um ajuste sozinho.</p>' : ''}<label class="chk"><input type="checkbox" id="d-soma" name="soma" ${!c || c.soma ? 'checked' : ''}>Somar no saldo geral</label>${c ? `<label class="chk"><input type="checkbox" id="d-arq" name="arq" ${c.arq ? 'checked' : ''}>Conta arquivada (não uso mais)</label><button type="button" class="b" data-a="logos">Escolher imagem do banco</button>` : ''}<p class="erro" role="alert"></p><div class="bots"><button class="b p">Salvar</button>${c ? `<button type="button" class="b" data-a="verconta" data-id="${esc(a.id)}">Ver lançamentos</button><button type="button" class="b x" data-a="excluirconta" data-id="${esc(a.id)}">${ico('trash')}Excluir</button>` : ''}</div></form>`;
  },
  cartao(a) {
    const c = S.cartoes.get(a.id), d = (n, v) => `<input id="d-${n}" name="${n}" type="number" min="1" max="31" required inputmode="numeric" value="${v || ''}">`;
    return `${cabecalho(c ? 'Editar cartão' : 'Novo cartão')}<form data-s="cartao"><label>Nome<input id="d-nome" name="nome" required maxlength="40" value="${esc(c?.nome || '')}"></label><div class="par"><label>Limite total (R$)${campoV('limite', c?.limite)}</label>${cores(c?.cor)}</div><div class="par"><label>Dia que fecha${d('fecha', c?.fecha)}</label><label>Dia que vence${d('vence', c?.vence)}</label></div><p class="mut peq">Não coloque o número do cartão. O app não precisa dele.</p>${c ? `<label class="chk"><input type="checkbox" id="d-arq" name="arq" ${c.arq ? 'checked' : ''}>Cartão arquivado (não uso mais)</label><button type="button" class="b" data-a="logos">Escolher imagem do cartão</button>` : ''}<p class="erro" role="alert"></p><div class="bots"><button class="b p">Salvar</button>${c ? `<button type="button" class="b x" data-a="excluircartao" data-id="${esc(a.id)}">${ico('trash')}Excluir</button>` : ''}</div></form>`;
  },
  cat(a) {
    const c = S.categorias.get(a.id), t = c?.tipo || U.catTipo;
    return `${cabecalho(c ? 'Editar categoria' : `Nova categoria de ${t === 'd' ? 'despesa' : 'receita'}`)}<form data-s="cat"><div class="par"><label>Nome<input id="d-nome" name="nome" required maxlength="40" value="${esc(c?.nome || '')}"></label>${cores(c?.cor)}</div><fieldset style="border:0;padding:0;margin:0"><legend class="mut peq" style="font-weight:600;padding-bottom:6px">Desenho</legend><div class="icones">${ICONES.map(i => `<label><input type="radio" name="icone" value="${i}" aria-label="${i}" ${i === (c?.icone || 'shapes') ? 'checked' : ''}><span>${ico(i)}</span></label>`).join('')}</div></fieldset><label>Subcategorias (uma por linha)<textarea id="d-subs" name="subs" rows="5">${esc((c?.subs || []).map(s => s.nome).join('\n'))}</textarea></label>${c ? `<label class="chk"><input type="checkbox" id="d-arq" name="arq" ${c.arq ? 'checked' : ''}>Categoria arquivada</label>` : ''}<p class="erro" role="alert"></p><div class="bots"><button class="b p">Salvar</button>${c ? `<button type="button" class="b x" data-a="excluircat" data-id="${esc(a.id)}">${ico('trash')}Excluir</button>` : ''}</div></form>`;
  },
  limite: a => `${cabecalho('Limite de ' + esc(S.categorias.get(a.id)?.nome))}<form data-s="limite"><label>Quanto quer gastar por mês (R$)${campoV('valor', S.limites.get(a.id)?.valor).replace('<input', '<input class="grande"')}</label><p class="mut peq">O limite vale para todos os meses.</p><div class="bots"><button class="b p">Salvar</button>${S.limites.has(a.id) ? `<button type="button" class="b x" data-a="tiralimite" data-id="${esc(a.id)}">Tirar limite</button>` : ''}</div></form>`,
  agenda(a) {
    const c = S.agenda.get(a.id);
    return `${cabecalho(c ? 'Editar compromisso' : 'Novo compromisso')}<form data-s="agenda"><label>O que é<input id="d-titulo" name="titulo" required maxlength="80" value="${esc(c?.titulo || '')}"></label><div class="par"><label>Data<input id="d-data" type="date" required name="data" value="${c?.data || U.dia}"></label><label>Hora<input id="d-hora" type="time" name="hora" value="${esc(c?.hora || '')}"></label></div><label>Observação<input id="d-obs" name="obs" maxlength="300" value="${esc(c?.obs || '')}"></label><div class="bots"><button class="b p">Salvar</button>${c ? `<button type="button" class="b x" data-a="excluiragenda" data-id="${esc(a.id)}">${ico('trash')}Excluir</button>` : ''}</div></form>`;
  },
  saida: a => { const cat = U.rel === 'categorias', n = { categorias: 'categorias', es: 'períodos', contas: 'resumo' }[U.rel], p = a.k === 'pdf'; return `${cabecalho(p ? 'Baixar em PDF' : 'Imprimir')}<div style="display:grid;gap:10px"><button type="button" class="b esc" data-a="gerar" data-k="${a.k}" data-v="det"><span><b>${p ? 'PDF detalhado' : 'Imprimir detalhado'}</b><small>${cat ? 'Categorias' : n[0].toUpperCase() + n.slice(1)} e lançamentos</small></span></button><button type="button" class="b esc" data-a="gerar" data-k="${a.k}" data-v="sin"><span><b>${p ? 'PDF resumido' : 'Imprimir resumido'}</b><small>Apenas ${n}</small></span></button></div><p class="erro" role="alert" style="margin-top:10px"></p>`; },
  pdfpronto: () => `${cabecalho('Relatório pronto')}<p class="mut" style="margin-bottom:14px">No menu que abrir, escolha Salvar em Arquivos, Imprimir ou mande para alguém.</p><button type="button" class="b p larg" data-a="compartilhar">${ico('share-network')}Abrir opções</button>`,
  confirma: a => `${cabecalho(esc(a.t))}<p style="margin-bottom:16px">${esc(a.p)}</p><div class="bots">${a.ops.map(o => `<button type="button" class="b x" data-a="${o[0]}" data-id="${esc(a.id)}">${esc(o[1])}</button>`).join('')}<button type="button" class="b" data-a="fechar">Cancelar</button></div>`,
};
// mostra só os campos que valem para a escolha atual
function ajustar() {
  const f = dlg.querySelector('form[data-s=lanc]'); if (!f) return;
  const v = ler(), k = v.origem?.startsWith('k:'), mostra = (s, on) => dlg.querySelectorAll(`[data-so=${s}]`).forEach(e => e.style.display = on ? '' : 'none');
  mostra('k', k); mostra('c', !k); mostra('rep', !!v.rep); mostra('parc', v.rep === 'parc');
  const s = f.querySelector('[name=fat]');
  if (k && s && v.data) { const c = S.cartoes.get(v.origem.slice(2)), auto = M.faturaDe(c, v.data), at = s.dataset.atual || auto; const ms = [...new Set([at, ...[-2, -1, 0, 1, 2, 3].map(n => M.addMes(auto, n))])].sort(); s.innerHTML = ms.map(m => op(m, nomeMes(m) + (m === auto ? ' (pela data)' : ''), at)).join(''); }
}
const acha = id => { const l = S.lancs.get(id); if (l) return l.excl ? null : { id, ...l }; const [fx, k] = id.split('~'), f = S.fixos.get(fx); return f ? M.todos(S, M.dataK(f, +k)).find(x => x.id === id) || null : null; };
const erro = t => { const e = dlg.querySelector('.erro'); if (e) e.textContent = t; };
const cortaFixo = (fx, k) => [...S.lancs].filter(([i, l]) => l.fx === fx && l.k >= k && !l.pago).map(([i]) => ['lancs', i, null]);

function contaMaisUsada() { const n = {}; for (const l of S.lancs.values()) if (l.conta && S.contas.get(l.conta) && !S.contas.get(l.conta).arq) n[l.conta] = (n[l.conta] || 0) + 1; return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || lista(S.contas, false)[0]?.id; }
const SALVA = {
  async nome(v) { await gravar([['config', 'perfil', { nome: v.nome.trim() }]], 'Nome salvo'); },
  async lanc(v, a, t, mais) {
    const valor = Math.abs(cent(v.valor)); if (!valor) return erro('Coloque o valor.');
    if (!v.data) return erro('Escolha a data.');
    const desc = v.desc.trim() || (t === 't' ? 'Transferência' : ''); if (!desc) return erro('Escreva uma descrição.');
    if (t === 't' && v.conta === v.destino) return erro('Escolha duas contas diferentes.');
    const k = v.origem?.startsWith('k:') ? v.origem.slice(2) : '', [cat, sub] = (v.cat || '').split('/'), tags = (a.id && acha(a.id)?.tags) || [];
    const base = { tipo: t, desc, valor, ...(t === 't' ? { conta: v.conta, destino: v.destino } : k ? { cartao: k } : { conta: v.origem.slice(2) }), ...(cat ? { cat } : {}), ...(sub ? { sub } : {}), ...(tags.length ? { tags } : {}), ...(v.obs.trim() ? { obs: v.obs.trim() } : {}) };
    const fatDe = () => k ? { fat: v.fat || M.faturaDe(S.cartoes.get(k), v.data) } : {}, pago = !k && !!v.pago, l = a.id ? acha(a.id) : null, ops = [];
    if (a.id && !l) return erro('Este lançamento não existe mais.');
    if (l?.fx && v.escopo === 'frente') {
      const old = S.fixos.get(l.fx), { fimK, ...f } = old, nid = l.k ? novoId() : l.fx, resto = fimK === undefined ? {} : { fimK: fimK - l.k };
      const nf = { ...base, inicio: v.data, freq: f.freq, ...(f.total ? { total: f.total, p0: (f.p0 || 1) + l.k } : {}), ...resto };
      ops.push(...cortaFixo(l.fx, l.k)); if (l.k) { ops.push(['fixos', l.fx, { ...old, fimK: l.k }]); if (S.lancs.has(l.id) && l.pago) ops.push(['lancs', l.id, null]); }
      ops.push(['fixos', nid, nf]);
      if (pago || (k && v.fat !== M.faturaDe(S.cartoes.get(k), v.data))) ops.push(['lancs', nid + '~0', { ...base, data: v.data, pago, fx: nid, k: 0, parc: M.parcela(nf, 0), ...fatDe() }]);
      else if (!l.k && S.lancs.has(l.id)) ops.push(['lancs', l.id, null]);
    } else if (l) ops.push(['lancs', l.id, { ...base, data: v.data, pago, ...fatDe(), ...(l.fx ? { fx: l.fx, k: l.k, parc: l.parc || '' } : {}), ...(l.rep ? { rep: true } : {}), ord: l.ord ?? Date.now() }]);
    else if (v.rep) {
      const total = +v.total, p0 = +v.p0 || 1; if (v.rep === 'parc' && !(total >= 2 && p0 <= total)) return erro('Confira o número de parcelas.');
      const id = novoId(), f = { ...base, inicio: v.data, freq: v.freq, ...(v.rep === 'parc' ? { total, p0 } : {}) };
      ops.push(['fixos', id, f]);
      if (pago || (k && v.fat !== M.faturaDe(S.cartoes.get(k), v.data))) ops.push(['lancs', id + '~0', { ...base, data: v.data, pago, fx: id, k: 0, parc: M.parcela(f, 0), ...fatDe() }]);
    } else ops.push(['lancs', novoId(), { ...base, data: v.data, pago, ...fatDe(), ord: Date.now() }]);
    if (base.conta) guarda.set('conta', base.conta);
    if (await gravar(ops, 'Salvo')) mais ? abrir('lanc', { ...a, id: undefined, tipo: t, data: v.data }) : fechar();
  },
  async pagfat(v, a) {
    const valor = Math.abs(cent(v.valor)); if (!valor) return erro('Coloque o valor.');
    const l = a.id ? acha(a.id) : null;
    if (await gravar([['lancs', l?.id || novoId(), { tipo: 'f', desc: 'Pagamento de fatura', valor, data: v.data, conta: v.conta, cartao: l?.cartao || a.cartao, fat: l?.fat || a.fat, pago: true, ord: l?.ord ?? Date.now() }]], 'Pagamento registrado')) fechar();
  },
  async conta(v, a) {
    const c = S.contas.get(a.id), id = a.id || novoId(), novo = cent(v.saldo), ops = [['contas', id, { ...(c || { ord: S.contas.size }), nome: v.nome.trim(), cor: v.cor, soma: v.soma, arq: !!v.arq, inicial: c ? c.inicial : novo }]];
    if (c) { const df = novo - M.saldoConta(S, id); if (df) ops.push(['lancs', novoId(), { tipo: 'a', desc: 'Ajuste de saldo', valor: df, data: M.hoje(), conta: id, pago: true, ord: Date.now() }]); }
    if (await gravar(ops, 'Conta salva')) fechar();
  },
  async cartao(v, a) { const c = S.cartoes.get(a.id); if (await gravar([['cartoes', a.id || novoId(), { ...(c || { ord: S.cartoes.size }), nome: v.nome.trim(), cor: v.cor, limite: Math.abs(cent(v.limite)), fecha: +v.fecha, vence: +v.vence, arq: !!v.arq }]], 'Cartão salvo')) fechar(); },
  async cat(v, a) {
    const c = S.categorias.get(a.id), nomes = [...new Set(v.subs.split('\n').map(s => s.trim()).filter(Boolean))], ant = c?.subs || [], livres = ant.filter(s => !nomes.includes(s.nome));
    // mesmo nome mantém a ligação; se só mudou o nome (mesma quantidade), aproveita a subcategoria antiga
    const subs = nomes.map(n => ant.find(s => s.nome === n) || (nomes.length === ant.length && livres.length ? { id: livres.shift().id, nome: n } : { id: novoId(), nome: n }));
    if (await gravar([['categorias', a.id || novoId(), { tipo: c?.tipo || U.catTipo, nome: v.nome.trim(), cor: v.cor, icone: v.icone, subs, arq: !!v.arq }]], 'Categoria salva')) fechar();
  },
  async limite(v, a) { const x = Math.abs(cent(v.valor)); if (await gravar([['limites', a.id, x ? { valor: x } : null]], 'Limite salvo')) fechar(); },
  async agenda(v, a) { const c = S.agenda.get(a.id); if (await gravar([['agenda', a.id || novoId(), { titulo: v.titulo.trim(), data: v.data, hora: v.hora, obs: v.obs.trim(), feito: !!c?.feito }]], 'Compromisso salvo')) { U.dia = v.data; U.ym = v.data.slice(0, 7); fechar(); redesenhar(); } },
};
const usaConta = id => [...S.lancs.values(), ...S.fixos.values()].some(l => l.conta === id || l.destino === id), usaCartao = id => [...S.lancs.values(), ...S.fixos.values()].some(l => l.cartao === id), usaCat = id => [...S.lancs.values(), ...S.fixos.values()].some(l => l.cat === id);
const ir = t => { if (location.hash.slice(1) === t) { tela = t; desenhar(); } else location.hash = t; };
const zeraF = o => { U.f = { origem: '', tipo: '', cat: '', busca: '', per: '', ...o }; };

const A = {
  fechar, menu: () => abrir('menu'),
  sair: () => abrir('confirma', { id: '', t: 'Sair da conta', p: 'Os dados continuam guardados na nuvem. Para ver de novo, entre com seu e-mail e senha.', ops: [['sairja', 'Sair']] }), sairja: () => window.nuvem.sair(),
  async instalar() { await window.nuvem.instalar(); desenhar(); },
  async copiaseg() { await baixar.save({ filename: `copia-financas-${M.hoje()}.json`, data: JSON.stringify(Object.fromEntries(COLS.map(c => [c, Object.fromEntries(S[c])]))) }); aviso('Cópia pronta'); },
  async trazer() { fechar(); const t = arquivo; arquivo = null; try { aviso(`Pronto. ${await window.nuvem.restaurar(t)} itens trazidos.`); } catch (e) { aviso(e.message === 'arquivo' || e instanceof SyntaxError ? 'Este arquivo não é uma cópia deste aplicativo.' : 'Não consegui trazer os dados. Confira a internet e tente de novo.'); } },
  novo: d => abrir('lanc', { tipo: d.t }), novocartao: () => { const c = S.cartoes.get(U.cartao), hj = M.hoje(); abrir('lanc', { tipo: 'd', cartao: U.cartao, data: hj, fat: U.fat || M.faturaDe(c, hj) }); },
  editar(d) { const l = acha(d.id); if (!l) return; if (l.tipo === 'f') return abrir('pagfat', { id: d.id }); if (l.tipo === 'a') return abrir('confirma', { id: d.id, t: 'Ajuste de saldo', p: `Ajuste de ${din(l.valor)} em ${S.contas.get(l.conta)?.nome}, feito em ${dma(l.data)}. Se apagar, o saldo volta ao que era antes.`, ops: [['excluir', 'Apagar ajuste']] }); abrir('lanc', { id: d.id, tipo: l.tipo }); },
  tipolanc(d) { const v = ler(), a = aberto.arg; delete v.cat; abrir('lanc', { ...a, tipo: d.t }, v); },
  async pagar(d) { const l = acha(d.id); if (l) await gravar([['lancs', l.id, { ...limpo(l), pago: !l.pago }]], l.pago ? 'Marcado como não pago' : l.tipo === 'r' ? 'Marcado como recebido' : 'Marcado como pago', true); },
  duplicar(d) { const v = ler(), l = acha(d.id); abrir('lanc', { tipo: l.tipo, cartao: l.cartao }, { ...v, data: M.hoje() }); aviso('Cópia pronta. Confira e salve.'); },
  excluir(d) { const l = acha(d.id); if (!l) return fechar(); if (l.fx && (M.vezes(S.fixos.get(l.fx) || {}) > l.k + 1)) return abrir('confirma', { id: d.id, t: 'Excluir lançamento que repete', p: `“${l.desc}” se repete. O que você quer excluir?`, ops: [['excluium', 'Só este'], ['excluifrente', 'Este e os próximos']] }); A.excluium(d); },
  async excluium(d) { const l = acha(d.id); if (await gravar([['lancs', l.id, l.fx && S.fixos.has(l.fx) ? { ...limpo(l), excl: true } : null]], 'Excluído', true)) fechar(); },
  async excluifrente(d) { const l = acha(d.id), f = S.fixos.get(l.fx), ops = cortaFixo(l.fx, l.k); if (l.pago) ops.push(['lancs', l.id, null]); ops.push(['fixos', l.fx, l.k ? { ...f, fimK: l.k } : null]); if (await gravar(ops, 'Excluídos', true)) fechar(); },
  mes(d) { U.ym = M.addMes(U.ym, +d.n); desenhar(); }, mesfat(d) { U.fat = M.addMes(U.fat || M.faturaDe(S.cartoes.get(U.cartao), M.hoje()), +d.n); desenhar(); },
  saida(d) { Papel.preparar().catch(() => {}); abrir('saida', { k: d.k }); }, evcat(d) { U.evCat = U.evCat === d.id ? null : d.id; desenhar(); },
  async gerar(d) {
    const r = documento(d.v === 'det'); if (!r.partes.length || r.partes.every(p => !p.lin.length)) return erro('Não há nada neste período para colocar no relatório.');
    if (d.k === 'print' && !iphone) { fechar(); setTimeout(() => Papel.imprimir(r), 60); return; }
    dlg.querySelectorAll('.esc').forEach(b => b.disabled = true); erro('');
    dlg.querySelector('.erro').textContent = 'Montando o PDF…'; await new Promise(ok => setTimeout(ok, 40));
    try {
      const nome = `${r.titulo} ${r.periodo}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w ]+/g, '-').trim().replace(/\s+/g, '-').toLowerCase() + (d.v === 'det' ? '-detalhado' : '') + '.pdf', f = new File([await Papel.pdf(r)], nome, { type: 'application/pdf' });
      if (iphone && navigator.canShare?.({ files: [f] })) { pdfPronto = f; return abrir('pdfpronto'); }
      const a = document.createElement('a'), u = URL.createObjectURL(f); a.href = u; a.download = nome; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); fechar(); aviso('PDF baixado');
    } catch (e) { console.error(e); dlg.querySelectorAll('.esc').forEach(b => b.disabled = false); erro('Não consegui montar o PDF. Confira a internet e tente de novo.'); }
  },
  async compartilhar() { try { await navigator.share({ files: [pdfPronto] }); fechar(); } catch (e) { if (e.name !== 'AbortError') aviso('Não consegui abrir as opções. Tente de novo.'); } },
  escolhemes: d => abrir('mesano', { k: d.k, m: d.m, ano: d.m.slice(0, 4) }), ano(d) { const a = aberto.arg; abrir('mesano', { ...a, ano: +a.ano + +d.n }); },
  vaimes(d) { if (aberto.arg.k === 'mesfat') U.fat = d.m; else U.ym = d.m; fechar(); desenhar(); },
  async guardaVisual(v) { Vis.aplicar(v); desenhar(); const { modo, tema, cor, botao, preto } = Vis.atual; await gravar([['config', 'aparencia', { modo, tema, ...(cor ? { cor } : {}), ...(botao ? { botao } : {}), preto: !!preto }]]); },
  async tiralogo(d) { const { img, ...c } = S[d.k].get(d.id); await gravar([[d.k, d.id, c]], 'Imagem retirada', true); },
  logos() { if (dlg.open) fechar(); ir('ajustes'); setTimeout(() => $('#logos')?.scrollIntoView(), 80); },
  modo: d => A.guardaVisual({ modo: d.v }), modorapido: () => A.guardaVisual({ modo: Vis.escuro() ? 'claro' : 'escuro' }), tema: d => A.guardaVisual({ tema: d.id }),
  ocultar() { oculto = !oculto; guarda.set('oculto', oculto ? '1' : '0'); desenhar(); },
  aba(d) { U[d.k] = d.v; desenhar(); }, dia(d) { U.dia = d.d; desenhar(); },
  verconta(d) { if (dlg.open) fechar(); zeraF({ origem: 'c:' + d.id }); ir('lancamentos'); },
  vercat(d) { zeraF({ cat: d.id }); if (tela === 'inicio') U.ym = M.hoje().slice(0, 7); ir('lancamentos'); },
  fatura(d) { U.cartao = d.id; U.fat = d.m; ir('cartoes'); main.scrollIntoView(); }, voltacartoes() { U.cartao = ''; desenhar(); },
  pagarfat: () => abrir('pagfat', { cartao: U.cartao, fat: U.fat || M.faturaDe(S.cartoes.get(U.cartao), M.hoje()) }),
  fconta: d => abrir('conta', { id: d.id }), fcartao: d => abrir('cartao', { id: d.id }), fcat: d => abrir('cat', { id: d.id }), flimite: d => abrir('limite', { id: d.id }), fagenda: d => abrir('agenda', { id: d.id }),
  async feito(d) { const a = S.agenda.get(d.id); await gravar([['agenda', d.id, { ...a, feito: !a.feito }]]); },
  async excluirconta(d) { if (usaConta(d.id)) return erro('Esta conta tem lançamentos. Marque como arquivada em vez de excluir.'); if (await gravar([['contas', d.id, null]], 'Conta excluída', true)) fechar(); },
  async excluircartao(d) { if (usaCartao(d.id)) return erro('Este cartão tem lançamentos. Marque como arquivado em vez de excluir.'); if (await gravar([['cartoes', d.id, null]], 'Cartão excluído', true)) fechar(); },
  async excluircat(d) { if (usaCat(d.id)) return erro('Esta categoria tem lançamentos. Marque como arquivada em vez de excluir.'); if (await gravar([['categorias', d.id, null], ...(S.limites.has(d.id) ? [['limites', d.id, null]] : [])], 'Categoria excluída', true)) fechar(); },
  async tiralimite(d) { if (await gravar([['limites', d.id, null]], 'Limite retirado', true)) fechar(); },
  async excluiragenda(d) { if (await gravar([['agenda', d.id, null]], 'Compromisso excluído', true)) fechar(); },
  async baixar() {
    const q = x => { let s = String(x ?? ''); if (/^[=+\-@]/.test(s) && !/^-?\d+,\d\d$/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; }, T = { d: 'Despesa', r: 'Receita', t: 'Transferência', f: 'Pagamento de fatura', a: 'Ajuste' };
    const ls = M.todos(S, M.fimMes(M.addMes(M.hoje().slice(0, 7), 1)));
    const csv = '\ufeff' + [['Data', 'Tipo', 'Descrição', 'Valor', 'Conta', 'Destino', 'Cartão', 'Fatura', 'Categoria', 'Pago', 'Parcela', 'Observação'], ...ls.map(l => [dma(l.data), T[l.tipo], l.desc, (((l.tipo === 'd' || l.tipo === 'f' ? -1 : 1) * l.valor) / 100).toFixed(2).replace('.', ','), S.contas.get(l.conta)?.nome, S.contas.get(l.destino)?.nome, S.cartoes.get(l.cartao)?.nome, l.fat, 'dr'.includes(l.tipo) ? nomeCat(l) : '', l.cartao ? '' : l.pago ? 'Sim' : 'Não', l.parc, l.obs])].map(r => r.map(q).join(';')).join('\r\n');
    try { await baixar.save({ filename: `minhas-financas-${M.hoje()}.csv`, data: csv }); aviso('Planilha pronta'); } catch (e) { if (e.code !== 'declined') aviso('Não deu para baixar por aqui. Tente pelo navegador do computador.'); }
  },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) { e.preventDefault(); A[b.dataset.a]?.(b.dataset); } else if (dlg.open && e.target.closest('.menug a')) fechar(); });
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, bs = f.querySelectorAll('.bots button'); erro('');
  if (f.dataset.ocupado) return; f.dataset.ocupado = 1; bs.forEach(b => b.disabled = true);
  try { await SALVA[f.dataset.s](ler(f), aberto?.arg || {}, f.dataset.t, e.submitter?.value === 'mais'); } finally { delete f.dataset.ocupado; bs.forEach(b => b.disabled = false); }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.din !== undefined) { let c = cent(t.value); if (!t.dataset.din) c = Math.abs(c); const neg = t.dataset.din && t.value.includes('-'); t.value = (neg ? '-' : '') + num(Math.abs(c) % 1e12); t.setSelectionRange(t.value.length, t.value.length); }
  if (t.dataset.f) { U.f[t.dataset.f] = t.value; clearTimeout(busca); busca = setTimeout(() => { const x = $('#lista'); if (x) x.innerHTML = listaLanc(); }, t.type === 'search' ? 180 : 0); }
  if (t.dataset.u) { U[t.dataset.u] = t.value; desenhar(); }
});
document.addEventListener('input', e => { const t = e.target; if (t.dataset?.vis && t.type === 'color') { Vis.aplicar({ tema: 'meu', cor: document.querySelector('#v-cor').value, botao: document.querySelector('#v-botao').value }); } });
document.addEventListener('change', e => { const t = e.target; if (t.dataset?.vis) A.guardaVisual({ tema: 'meu', cor: document.querySelector('#v-cor').value, botao: document.querySelector('#v-botao').value, preto: document.querySelector('#v-preto').checked }); });
document.addEventListener('focusin', e => { const t = e.target; if (t.dataset?.din !== undefined) { const v = t.value; t.select(); setTimeout(() => { if (t.value === v && document.activeElement === t) t.select(); }); } });
dlg.addEventListener('change', e => { if (['origem', 'data', 'rep'].includes(e.target.name)) { if (e.target.name !== 'rep') { const s = dlg.querySelector('[name=fat]'); if (s) s.dataset.atual = ''; } ajustar(); } else if (e.target.name === 'fat') e.target.dataset.atual = e.target.value; });
// deixa a imagem pequena e no formato do selo, completando as bordas com a cor do fundo dela
async function encolhe(arq, W, H) {
  const u = URL.createObjectURL(arq), i = new Image();
  try {
    i.src = u; await i.decode();
    const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }), z = Math.min(1, 400 / Math.max(i.naturalWidth, i.naturalHeight)), w = Math.max(4, Math.round(i.naturalWidth * z)), h = Math.max(4, Math.round(i.naturalHeight * z));
    c.width = w; c.height = h; x.drawImage(i, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data, px = (a, b) => (b * w + a) * 4, f = px(1, 1), vazio = q => d[q + 3] < 24, perto = (q, o) => Math.abs(d[q] - d[o]) + Math.abs(d[q + 1] - d[o + 1]) + Math.abs(d[q + 2] - d[o + 2]) < 45, cantos = [f, px(w - 2, 1), px(1, h - 2), px(w - 2, h - 2)];
    const limpo = cantos.every(vazio), liso = !limpo && cantos.every(q => d[q + 3] > 250 && perto(q, f));
    // procura onde o desenho começa e termina, para tirar a sobra em volta
    let x0 = 0, y0 = 0, x1 = w - 1, y1 = h - 1;
    if (limpo || liso) { x0 = w; y0 = h; x1 = y1 = -1; for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) { const q = px(a, b); if (limpo ? !vazio(q) : !perto(q, f)) { if (a < x0) x0 = a; if (a > x1) x1 = a; if (b < y0) y0 = b; if (b > y1) y1 = b; } } if (x1 < x0 || y1 < y0) { x0 = y0 = 0; x1 = w - 1; y1 = h - 1; } }
    const fundo = liso ? `rgb(${d[f]},${d[f + 1]},${d[f + 2]})` : '#fff', lw = x1 - x0 + 1, lh = y1 - y0 + 1, r = i.naturalWidth / w;
    c.width = W; c.height = H; x.fillStyle = fundo; x.fillRect(0, 0, W, H);
    const k = limpo || liso ? Math.min(W * .74 / lw, H * .7 / lh) : Math.max(W / w, H / h), a = lw * k, b = lh * k;
    x.imageSmoothingQuality = 'high'; x.drawImage(i, x0 * r, y0 * (i.naturalHeight / h), lw * r, lh * (i.naturalHeight / h), (W - a) / 2, (H - b) / 2, a, b);
    const png = c.toDataURL('image/png'); return png.length < 24000 ? png : c.toDataURL('image/jpeg', .85);
  } finally { URL.revokeObjectURL(u); }
}
document.addEventListener('change', async e => {
  const t = e.target, k = t.dataset?.logo; if (!k || !t.files[0]) return;
  const id = t.dataset.id, q = k === 'cartoes';
  try { const img = await encolhe(t.files[0], q ? 138 : 114, q ? 96 : 114); if (!IMG.test(img)) throw 0; await gravar([[k, id, { ...S[k].get(id), img }]], 'Imagem salva', true); } catch { aviso('Não consegui abrir essa imagem. Tente uma em PNG ou JPG.'); }
});
let arquivo = null, busca = 0;
document.addEventListener('change', async e => { if (e.target.id !== 'c-arq' || !e.target.files[0]) return; arquivo = await e.target.files[0].text(); e.target.value = ''; abrir('confirma', { id: '', t: 'Trazer dados da cópia', p: 'Os itens da cópia entram neste aplicativo. Se algum item já existir aqui, fica o da cópia.', ops: [['trazer', 'Trazer dados']] }); });
addEventListener('hashchange', () => { tela = rota(); if (dlg.open) fechar(); desenhar(); scrollTo(0, 0); });

// ---------- início ----------
let voltar = null;
window.claude?.hot?.snapshot?.(() => ({ U, aberto, vals: aberto ? ler() : null }));
async function iniciar(d) {
  if (d?.U) { U = { ...U, ...d.U }; voltar = d.aberto ? d : null; }
  tela = rota(); menu();
  const falha = t => { if (!pronto) main.innerHTML = vazio(t); else aviso(t); };
  let relogio = setTimeout(() => falha('Não consegui abrir seus dados ainda. Confira a internet. Vou continuar tentando.'), 10000);
  db = await window.claude?.use?.('db');
  if (!db) { clearTimeout(relogio); return falha('Entre de novo para abrir suas finanças.'); }
  window.claude.use('downloads').then(x => { baixar = x; if (tela === 'copia') redesenhar(); });
  db.collection('config').onSnapshot(s => { S.config = new Map(s.docs.map(x => [x.id, x.data()])); const a = S.config.get('aparencia'); if (a && !(document.activeElement?.dataset?.vis && document.activeElement.type === 'color')) Vis.aplicar(a); redesenhar(); }, () => {});
  const falta = new Set(COLS);
  for (const c of COLS) db.collection(c).onSnapshot(s => {
    S[c] = new Map(s.docs.map(x => [x.id, x.data()])); S.v = (S.v || 0) + 1;
    if (!s.metadata.fromCache) falta.delete(c);
    if (!pronto && !falta.size) { pronto = true; clearTimeout(relogio); if (voltar) { const v = voltar; voltar = null; desenhar(); abrir(v.aberto.nome, v.aberto.arg, v.vals); return; } }
    redesenhar();
  }, () => { clearTimeout(relogio); falha('A conexão com seus dados caiu. Feche e abra o aplicativo de novo.'); });
}
if (window.claude?.hot?.ready) window.claude.hot.ready(iniciar); else iniciar(window.claude?.hot?.data);
}
