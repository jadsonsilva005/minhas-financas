// Contas do aplicativo: datas, repetições, faturas e saldos. Valores sempre em centavos.
const Motor = (() => {
  const p2 = n => String(n).padStart(2, '0');
  const partes = d => d.split('-').map(Number);
  const ultimoDia = (a, m) => new Date(a, m, 0).getDate();
  const fmt = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const hoje = () => fmt(new Date());
  const addDias = (d, n) => { const [a, m, x] = partes(d); return fmt(new Date(a, m - 1, x + n)); };
  const addMes = (ym, n) => { const [a, m] = partes(ym); const t = a * 12 + m - 1 + n; return `${Math.floor(t / 12)}-${p2(t % 12 + 1)}`; };
  const noMes = (ym, dia) => { const [a, m] = partes(ym); return `${ym}-${p2(Math.min(dia, ultimoDia(a, m)))}`; };
  const fimMes = ym => noMes(ym, 31);

  const FREQ = { semanal: ['d', 7, 'Toda semana'], quinzenal: ['d', 14, 'A cada 2 semanas'], mensal: ['m', 1, 'Todo mês'], bimestral: ['m', 2, 'A cada 2 meses'], trimestral: ['m', 3, 'A cada 3 meses'], semestral: ['m', 6, 'A cada 6 meses'], anual: ['m', 12, 'Todo ano'] };
  const dataK = (f, k) => {
    const [t, n] = FREQ[f.freq] || FREQ.mensal;
    return t === 'd' ? addDias(f.inicio, n * k) : noMes(addMes(f.inicio.slice(0, 7), n * k), partes(f.inicio)[2]);
  };
  // quantas vezes o lançamento repete (Infinity = sem fim)
  const vezes = f => Math.min(f.total ? f.total - (f.p0 || 1) + 1 : Infinity, f.fimK ?? Infinity);
  const parcela = (f, k) => f.total ? `${(f.p0 || 1) + k}/${f.total}` : '';

  const fechamento = (c, ym) => noMes(c.fecha < c.vence ? ym : addMes(ym, -1), c.fecha);
  const vencimento = (c, ym) => noMes(ym, c.vence);
  const faturaDe = (c, data) => { let m = data.slice(0, 7); while (data >= fechamento(c, m)) m = addMes(m, 1); return m; };

  // Lançamentos gravados + repetições previstas até a data "ate"
  // guarda o resultado até os dados mudarem (S.v), porque o histórico pode ter milhares de itens
  let memo = new Map(), memoV;
  function todos(S, ate) {
    if (S.v === undefined) return calcula(S, ate);
    if (memoV !== S.v) { memo = new Map(); memoV = S.v; }
    if (!memo.has(ate)) memo.set(ate, calcula(S, ate));
    return memo.get(ate);
  }
  function calcula(S, ate) {
    const r = [];
    for (const [id, l] of S.lancs) if (!l.excl) r.push({ id, ...l });
    for (const [fx, f] of S.fixos) {
      const n = vezes(f);
      for (let k = 0; k < n && k < 2000; k++) {
        const data = dataK(f, k);
        if (data > ate) break;
        const id = `${fx}~${k}`;
        if (S.lancs.has(id)) continue;
        const { inicio, freq, total, p0, fimK, ...b } = f;
        r.push({ id, ...b, data, fx, k, parc: parcela(f, k), pago: false, prev: true });
      }
    }
    for (const l of r) if (l.cartao && l.tipo !== 'f' && !l.fat) { const c = S.cartoes.get(l.cartao); if (c) l.fat = faturaDe(c, l.data); }
    return r.sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : (a.ord || 0) - (b.ord || 0));
  }

  const efeito = (l, conta) => {
    if (l.tipo === 't') return (l.destino === conta ? l.valor : 0) - (l.conta === conta ? l.valor : 0);
    if (l.cartao && l.tipo !== 'f') return 0;
    if (l.conta !== conta) return 0;
    return l.tipo === 'r' || l.tipo === 'a' ? l.valor : -l.valor;
  };
  const saldoConta = (S, id, ate) => {
    let s = S.contas.get(id)?.inicial || 0;
    for (const l of S.lancs.values()) if (!l.excl && l.pago && (!ate || l.data <= ate)) s += efeito(l, id);
    return s;
  };
  const saldos = (S, ate) => {
    const m = new Map([...S.contas].map(([id, c]) => [id, c.inicial || 0]));
    for (const l of S.lancs.values()) if (!l.excl && l.pago && (!ate || l.data <= ate)) for (const c of l.tipo === 't' ? [l.conta, l.destino] : [l.conta]) if (m.has(c)) m.set(c, m.get(c) + efeito(l, c));
    return m;
  };
  const soma = xs => { let s = 0; for (const x of xs) s += x; return s; };

  // Faturas de um cartão: Map "aaaa-mm" -> {total, pago, itens, pags}
  function faturas(lista, cartao) {
    const m = new Map();
    const g = k => m.get(k) || (m.set(k, { total: 0, pago: 0, itens: [], pags: [] }), m.get(k));
    for (const l of lista) if (l.cartao === cartao && l.fat) {
      const f = g(l.fat);
      if (l.tipo === 'f') { f.pago += l.valor; f.pags.push(l); }
      else { f.total += l.tipo === 'r' ? -l.valor : l.valor; f.itens.push(l); }
    }
    return m;
  }
  function limiteUsado(S, cartao, hj = hoje()) {
    const c = S.cartoes.get(cartao), atual = faturaDe(c, hj);
    let u = 0;
    for (const l of todos(S, addMes(atual, 60) + '-31')) if (l.cartao === cartao) {
      if (l.tipo === 'f') u -= l.valor;
      else if (!l.prev || l.parc || l.fat <= atual) u += l.tipo === 'r' ? -l.valor : l.valor;
    }
    return u;
  }
  function saldoPrevisto(S, ym) {
    const fim = fimMes(ym), lista = todos(S, fim);
    let s = soma(saldos(S).values());
    for (const l of lista) if (!l.pago && l.data <= fim) for (const c of S.contas.keys()) s += efeito(l, c);
    for (const [id, c] of S.cartoes) for (const [m, f] of faturas(lista, id)) if (vencimento(c, m) <= fim) s -= f.total - f.pago;
    return s;
  }
  function resumo(S, ym, lista) {
    const r = { rec: 0, desp: 0, recPago: 0, despPago: 0 };
    for (const l of lista || todos(S, fimMes(ym))) {
      if (l.data.slice(0, 7) !== ym) continue;
      if (l.tipo === 'r') { r.rec += l.valor; if (l.pago || l.cartao) r.recPago += l.valor; }
      if (l.tipo === 'd') { r.desp += l.valor; if (l.pago || l.cartao) r.despPago += l.valor; }
    }
    return r;
  }
  function porCategoria(lista, tipo) {
    const m = new Map();
    for (const l of lista) if (l.tipo === tipo) {
      const c = m.get(l.cat) || (m.set(l.cat, { v: 0, subs: new Map() }), m.get(l.cat));
      c.v += l.valor; c.subs.set(l.sub || '', (c.subs.get(l.sub || '') || 0) + l.valor);
    }
    return [...m].sort((a, b) => b[1].v - a[1].v);
  }
  return { hoje, addDias, addMes, noMes, fimMes, FREQ, dataK, vezes, parcela, fechamento, vencimento, faturaDe, todos, efeito, saldoConta, saldos, soma, faturas, limiteUsado, saldoPrevisto, resumo, porCategoria };
})();
if (typeof module !== 'undefined') module.exports = Motor;
