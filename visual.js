// Aparência: claro/escuro e cores. Roda antes da página aparecer, para não piscar.
window.Visual = (() => {
  // h = tom, k = quanto de cor no fundo, p = quanto de cor nos destaques, preto = fundo preto no modo escuro, act = botões
  const TEMAS = {
    roxo: { nome: 'Roxo', h: 287, k: 1, p: 1, act: '#ff7a59' },
    azul: { nome: 'Azul', h: 258, k: 1.1, p: 1.1, act: '#58b0ff' },
    mar: { nome: 'Azul-mar', h: 212, k: 1, p: .8, act: '#2fd3c0' },
    floresta: { nome: 'Floresta', h: 160, k: .9, p: .8, act: '#f4c04d' },
    rosa: { nome: 'Rosa', h: 350, k: 1, p: 1.1, act: '#ff86b6' },
    vinho: { nome: 'Vinho', h: 14, k: 1, p: 1, act: '#ff9a7a' },
    cafe: { nome: 'Café', h: 55, k: .8, p: .7, act: '#f0a35e' },
    pretoazul: { nome: 'Preto e azul', h: 255, k: .12, p: 1.2, preto: 1, act: '#3f9bff' },
    pretoroxo: { nome: 'Preto e roxo', h: 300, k: .12, p: 1.2, preto: 1, act: '#b388ff' },
    pretoverde: { nome: 'Preto e verde', h: 155, k: .1, p: 1, preto: 1, act: '#35d07f' },
    pretodourado: { nome: 'Preto e dourado', h: 85, k: .1, p: .75, preto: 1, act: '#e8b93e' },
    pretovermelho: { nome: 'Preto e vermelho', h: 25, k: .1, p: 1.1, preto: 1, act: '#ff6b5e' },
  };
  const HEX = /^#[0-9a-f]{6}$/i, lin = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  const rgb = x => [1, 3, 5].map(i => lin(parseInt(x.slice(i, i + 2), 16)));
  // tom e força de uma cor (escala OKLCH)
  function tom(x) {
    const [r, g, b] = rgb(x), l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    const A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, B = .0259040371 * l + .7827717662 * m - .808675766 * s;
    return { h: (Math.atan2(B, A) * 180 / Math.PI + 360) % 360, c: Math.hypot(A, B) };
  }
  const tinta = x => { const [r, g, b] = rgb(x); return .2126 * r + .7152 * g + .0722 * b > .179 ? '#14100c' : '#ffffff'; };
  function vars(v) {
    let t = TEMAS[v?.tema] || TEMAS.roxo;
    if (v?.tema === 'meu') { const p = HEX.test(v.cor) ? v.cor : '#2f55c8', { h, c } = tom(p), f = Math.min(1.2, c / .13); t = { h, k: v.preto ? .12 * Math.min(1, f) : f, p: f, preto: v.preto ? 1 : 0, act: HEX.test(v.botao) ? v.botao : '#ff7a59' }; }
    return { '--h': t.h.toFixed(1), '--k': t.k.toFixed(3), '--p': t.p.toFixed(3), '--dl': t.preto || 0, '--act': t.act, '--actink': tinta(t.act) };
  }
  let atual = { modo: 'auto', tema: 'roxo' };
  try { atual = { ...atual, ...JSON.parse(localStorage.getItem('visual') || '{}') }; } catch {}
  const escuro = () => atual.modo === 'escuro' || atual.modo !== 'claro' && matchMedia('(prefers-color-scheme: dark)').matches;
  function aplicar(v) {
    if (v) { atual = { ...atual, ...v }; try { localStorage.setItem('visual', JSON.stringify(atual)); } catch {} }
    const r = document.documentElement;
    for (const [k, x] of Object.entries(vars(atual))) r.style.setProperty(k, x);
    if (atual.modo === 'claro') r.dataset.theme = 'light'; else if (atual.modo === 'escuro') r.dataset.theme = 'dark'; else delete r.dataset.theme;
    const m = document.querySelector('meta[name=theme-color]');
    if (m) requestAnimationFrame(() => { const e = document.createElement('i'); e.style.color = 'var(--lado)'; r.append(e); const c = document.createElement('canvas').getContext('2d'); c.fillStyle = getComputedStyle(e).color; e.remove(); c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; m.content = `rgb(${d[0]},${d[1]},${d[2]})`; });
  }
  aplicar();
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => aplicar());
  return { TEMAS, vars, aplicar, escuro, get atual() { return atual; } };
})();
