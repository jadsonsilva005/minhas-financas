// Transforma um relatório em página para imprimir ou em arquivo PDF.
// Relatório: { titulo, periodo, nome, deitado, rosca:[{nome,cor,v}], partes:[{h, col:[texto], num:[índices], lin:[[...]], pe:[...], cor }] }
window.Papel = (() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const hoje = () => new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  const arcos = r => { const t = r.reduce((s, x) => s + x.v, 0); let a = 0; return r.filter(x => x.v > 0).map(x => { const i = a; a += x.v / t; return { ...x, i, f: a }; }); };
  const rotulo = r => ['Minhas finanças', r.nome, 'gerado em ' + hoje()].filter(Boolean).join(' · ');

  function imprimir(r) {
    document.querySelector('#papel')?.remove();
    const p = document.createElement('div'); p.id = 'papel';
    const C = 2 * Math.PI * 40;
    p.innerHTML = `<style>@page{size:A4 ${r.deitado ? 'landscape' : 'portrait'};margin:12mm}</style><h1>${esc(r.titulo)}</h1><p>${esc(r.periodo)}</p><p class="gerado">${esc(rotulo(r))}</p>${(r.roscas || []).length ? `<div class="roscas">${r.roscas.map(x => `<figure><svg viewBox="0 0 100 100">${arcos(x.itens).map(a => `<circle cx="50" cy="50" r="40" fill="none" stroke="${a.cor}" stroke-width="16" stroke-dasharray="${Math.max((a.f - a.i) * C - .5, .3)} ${C}" stroke-dashoffset="${-a.i * C}" transform="rotate(-90 50 50)"/>`).join('')}</svg><figcaption>${esc(x.nome)}</figcaption></figure>`).join('')}</div>` : ''}
    ${r.partes.map(t => `${t.h ? `<h2>${t.cor ? `<i style="background:${t.cor}"></i>` : ''}${esc(t.h)}</h2>` : ''}<table class="${t.miudo ? 'miudo' : ''}"><thead><tr>${t.col.map((c, i) => `<th class="${t.num.includes(i) ? 'n' : ''}">${esc(c)}</th>`).join('')}</tr></thead><tbody>${t.lin.map(l => `<tr>${l.map((c, i) => `<td class="${t.num.includes(i) ? 'n' : ''}">${t.cores && i === 0 ? `<i style="background:${t.cores[t.lin.indexOf(l)]}"></i>` : ''}${esc(c)}</td>`).join('')}</tr>`).join('')}${t.pe ? `<tr class="pe">${t.pe.map((c, i) => `<td class="${t.num.includes(i) ? 'n' : ''}">${esc(c)}</td>`).join('')}</tr>` : ''}</tbody></table>`).join('')}`;
    document.body.append(p);
    addEventListener('afterprint', () => setTimeout(() => p.remove(), 500), { once: true });
    window.print();
  }

  let libs;
  const carrega = s => new Promise((ok, no) => { const e = document.createElement('script'); e.src = s; e.onload = ok; e.onerror = () => { libs = null; no(new Error('rede')); }; document.head.append(e); });
  const preparar = () => libs ??= carrega('jspdf.js').then(() => carrega('jspdf-tabela.js'));
  // as letras padrão do PDF só têm caracteres latinos
  const lat = s => String(s ?? '').normalize('NFC').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—−]/g, '-').replace(/→/g, 'para').replace(/\u00a0/g, ' ').replace(/[^\x20-\xff\n]/g, '').trim();
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  async function pdf(r) {
    await preparar();
    const d = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: r.deitado ? 'landscape' : 'portrait', compress: true }), W = d.internal.pageSize.getWidth(), H = d.internal.pageSize.getHeight(), m = 12;
    d.setProperties({ title: lat(r.titulo + ' - ' + r.periodo) });
    d.setFont('helvetica', 'bold').setFontSize(18).text(lat(r.titulo), m, 18);
    d.setFont('helvetica', 'normal').setFontSize(11).setTextColor(70).text(lat(r.periodo), m, 25);
    d.setFontSize(9).text(lat(rotulo(r)), m, 30.5);
    let y = 37;
    if (r.roscas?.length) {
      const R = 23, q = R * .6;
      r.roscas.forEach((x, n) => {
        const cx = W * (n + 1) / (r.roscas.length + 1), cy = y + R;
        for (const a of arcos(x.itens)) {
          const k = Math.max(2, Math.ceil((a.f - a.i) * 90)), pt = []; const g = f => f * 2 * Math.PI - Math.PI / 2;
          for (let i = 0; i <= k; i++) { const t = g(a.i + (a.f - a.i) * i / k); pt.push([cx + R * Math.cos(t), cy + R * Math.sin(t)]); }
          for (let i = k; i >= 0; i--) { const t = g(a.i + (a.f - a.i) * i / k); pt.push([cx + q * Math.cos(t), cy + q * Math.sin(t)]); }
          d.setFillColor(...rgb(a.cor)).setDrawColor(255).setLineWidth(.25); d.lines(pt.slice(1).map((z, i) => [z[0] - pt[i][0], z[1] - pt[i][1]]), pt[0][0], pt[0][1], [1, 1], 'FD', true);
        }
        d.setTextColor(30).setFontSize(9.5).text(lat(x.nome), cx, cy + R + 5.5, { align: 'center' });
      });
      y += 2 * R + 12;
    }
    for (const t of r.partes) {
      if (t.h) { if (y > H - 32) { d.addPage(); y = 16; } if (t.cor) d.setFillColor(...rgb(t.cor)).roundedRect(m, y + .2, 3.4, 3.4, .8, .8, 'F'); d.setFont('helvetica', 'bold').setFontSize(11.5).setTextColor(20).text(lat(t.h), m + (t.cor ? 5 : 0), y + 3.2); y += 5.5; }
      d.autoTable({
        startY: y, margin: { left: m, right: m, top: 14, bottom: 14 }, head: [t.col.map(lat)], body: t.lin.map(l => l.map(lat)), foot: t.pe ? [t.pe.map(lat)] : undefined, showFoot: 'lastPage', rowPageBreak: 'avoid',
        theme: 'plain', styles: { font: 'helvetica', fontSize: t.miudo ? 7 : 9, cellPadding: { top: 1.3, bottom: 1.3, left: t.miudo ? .8 : 1.6, right: t.miudo ? .8 : 1.6 }, textColor: 30, lineColor: 220, lineWidth: { bottom: .15 } },
        headStyles: { fontStyle: 'bold', textColor: 90, lineColor: 120, lineWidth: { bottom: .3 } }, footStyles: { fontStyle: 'bold', textColor: 10, lineWidth: { top: .3 } },
        columnStyles: Object.fromEntries(t.num.map(i => [i, { halign: 'right', cellWidth: t.miudo ? 'auto' : t.larg?.[i] || 30 }]).concat(Object.entries(t.larg || {}).filter(([i]) => !t.num.includes(+i)).map(([i, w]) => [i, { cellWidth: w }]))),
        didParseCell: c => { if (c.section !== 'body' && t.num.includes(c.column.index)) c.cell.styles.halign = 'right'; if (t.cores && c.section === 'body' && c.column.index === 0) c.cell.styles.cellPadding = { top: 1.3, bottom: 1.3, left: 6, right: 1 }; },
        didDrawCell: c => { if (t.cores && c.section === 'body' && c.column.index === 0) d.setFillColor(...rgb(t.cores[c.row.index])).roundedRect(c.cell.x + 1, c.cell.y + 1.5, 3.2, 3.2, .8, .8, 'F'); },
      });
      y = d.lastAutoTable.finalY + 8;
    }
    const n = d.getNumberOfPages();
    for (let i = 1; i <= n; i++) d.setPage(i).setFont('helvetica', 'normal').setFontSize(8).setTextColor(110).text(`Página ${i} de ${n}`, W - m, H - 7, { align: 'right' });
    return d.output('blob');
  }
  return { imprimir, pdf, preparar };
})();
