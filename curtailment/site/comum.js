// Formatação e gráficos em SVG usados nas duas páginas.
const $ = i => document.getElementById(i), NF = (v, c = 0) => v.toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });
const soma = a => a.reduce((x, y) => x + y, 0), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const MES = 'jan fev mar abr mai jun jul ago set out nov dez'.split(' '), SEM = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];
const energia = m => m >= 1000 ? NF(m / 1000, 1) + '\u00a0GWh' : NF(m) + '\u00a0MWh', dma = s => s.slice(8) + '/' + s.slice(5, 7);

const obsG = new ResizeObserver(es => es.forEach(e => e.target._f && e.target._f()));
const grafico = (el, f) => { el._f = () => { const w = el.clientWidth, h = el.clientHeight; if (w) el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(el.dataset.t || '')}">${f(w, h)}</svg>`; }; el._f(); obsG.observe(el); };
const passo = m => { const p = 10 ** Math.floor(Math.log10(m / 3 || 1)); return [1, 2, 2.5, 5, 10].map(k => k * p).find(k => m / k <= 4.2) || 10 * p; };
const eixo = (max, y, x0, x1, un = '') => { let s = ''; for (let v = 0, p = passo(max); v <= max * 1.001; v += p) s += `<line x1="${x0}" x2="${x1}" y1="${y(v)}" y2="${y(v)}" stroke="currentColor" stroke-opacity=".16"/><text x="${x0 - 7}" y="${y(v) + 4}" text-anchor="end">${NF(v, p < 1 ? 1 : 0)}${v + p > max * 1.001 ? un : ''}</text>`; return s; };
const dg = $('dicag'), mostra = (box, e, t) => { box.hidden = false; box.textContent = t; const r = box.getBoundingClientRect(); box.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, e.clientX + 14)) + 'px'; box.style.top = (e.clientY + r.height + 24 > innerHeight ? e.clientY - r.height - 12 : e.clientY + 16) + 'px'; };
const passar = (el, txt) => { el.addEventListener('pointermove', e => { const r = el.getBoundingClientRect(), t = txt(e.clientX - r.left, e.clientY - r.top, r.width, r.height); t ? mostra(dg, e, t) : dg.hidden = true; }); el.addEventListener('pointerleave', () => dg.hidden = true); };
