(async () => {
const $ = i => document.getElementById(i), NF = (v, c = 0) => v.toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });
const soma = a => a.reduce((x, y) => x + y, 0), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const MES = 'jan fev mar abr mai jun jul ago set out nov dez'.split(' '), SEM = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];
const limpa = s => s.replace(/\s*-?\s*\d{2,3}\s?kVA?.*$/i, '').toLowerCase().replace(/(^|[\s.])(\p{L})/gu, (a, b, c) => b + c.toUpperCase()).replace(/\bI+\b/gi, x => x.toUpperCase());
const energia = m => m >= 1000 ? NF(m / 1000, 1) + ' GWh' : NF(m) + ' MWh', dma = s => s.slice(8) + '/' + s.slice(5, 7);
let P, A, H, G;
try { [P, A, H, G] = await Promise.all(['previsao', 'analise', 'historico', 'mapa'].map(n => fetch(`data/${n}.json`).then(r => { if (!r.ok) throw Error(n); return r.json(); }))); }
catch (e) { $('resumo').textContent = 'Não foi possível carregar os dados da previsão. Se você abriu o arquivo direto do computador, rode “python -m http.server” na pasta site.'; return; }
let dia = 1, hora = 11, sel = null, todas = false, toca = null; const U = P.usinas, D = () => P.dias[dia];
const nomeDia = d => { const t = new Date(d.data + 'T12:00'); const h = new Date(), dif = Math.round((t - new Date(h.getFullYear(), h.getMonth(), h.getDate(), 12)) / 864e5); return dif === 0 ? 'Hoje' : dif === 1 ? 'Amanhã' : dma(d.data); };
document.querySelectorAll('.dias button').forEach((b, i) => { const n = nomeDia(P.dias[i]); b.textContent = n === dma(P.dias[i].data) ? n : `${n}, ${dma(P.dias[i].data)}`; });

// ---------- gráficos em SVG
const obsG = new ResizeObserver(es => es.forEach(e => e.target._f && e.target._f()));
const grafico = (el, f) => { el._f = () => { const w = el.clientWidth, h = el.clientHeight; if (w) el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(el.dataset.t || '')}">${f(w, h)}</svg>`; }; el._f(); obsG.observe(el); };
const passo = m => { const p = 10 ** Math.floor(Math.log10(m / 3 || 1)); return [1, 2, 2.5, 5, 10].map(k => k * p).find(k => m / k <= 4.2) || 10 * p; };
const eixo = (max, y, x0, x1, un = '') => { let s = ''; for (let v = 0, p = passo(max); v <= max * 1.001; v += p) s += `<line x1="${x0}" x2="${x1}" y1="${y(v)}" y2="${y(v)}" stroke="currentColor" stroke-opacity=".16"/><text x="${x0 - 7}" y="${y(v) + 4}" text-anchor="end">${NF(v, p < 1 ? 1 : 0)}${v + p > max * 1.001 ? un : ''}</text>`; return s; };
const dg = $('dicag'), mostra = (box, e, t) => { box.hidden = false; box.textContent = t; const r = box.getBoundingClientRect(); box.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, e.clientX + 14)) + 'px'; box.style.top = (e.clientY + r.height + 24 > innerHeight ? e.clientY - r.height - 12 : e.clientY + 16) + 'px'; };
const passar = (el, txt) => { el.addEventListener('pointermove', e => { const r = el.getBoundingClientRect(), t = txt(e.clientX - r.left, e.clientY - r.top, r.width, r.height); t ? mostra(dg, e, t) : dg.hidden = true; }); el.addEventListener('pointerleave', () => dg.hidden = true); };
const degrau = (v, x, y) => v.map((a, i) => `${i ? 'L' : 'M'}${x(i)},${y(a)}L${x(i + 1)},${y(a)}`).join('');

// ---------- mapa
let mapa = null;
try { mapa = criarMapa($('mapa'), $('rotulos'), G, P, i => { sel = i; tudo(); }, (i, e) => { if (i == null) { $('dica').hidden = true; return; } const d = D(), p = d.pot[i][hora], c = d.corte[i][hora]; mostra($('dica'), e, `${U[i].nome}\nGera ${NF(p - c)} MW, corte de ${NF(c)} MW\nChance de corte: ${NF(100 * d.chance[i][hora])}%`); }); }
catch (e) { $('mapa').innerHTML = '<p style="padding:200px 20px">O mapa 3D precisa de WebGL, que está desligado neste navegador. Os mesmos dados estão na tabela abaixo.</p>'; }
window.MAPA = mapa;

const linhaU = i => { const d = D(), p = d.pot[i], c = d.corte[i], sp = soma(p), sc = soma(c), ch = Math.max(...d.chance[i]); return { i, p: sp, c: sc, pct: sp ? 100 * sc / sp : 0, ch, hp: d.chance[i].indexOf(ch) }; };
const venta = (h, i) => { if (!mapa) return null; const w = i == null ? U.map((u, k) => [mapa.campo(k, h), u.cap]) : [[mapa.campo(i, h), 1]]; const ok = w.filter(x => x[0]), c = soma(ok.map(x => x[1])), a = ok.reduce((s, x) => [s[0] + x[0][0] * x[1], s[1] + x[0][1] * x[1], s[2] + Math.hypot(...x[0]) * x[1]], [0, 0, 0]).map(v => v / c); return { v: a[2], de: ['norte', 'nordeste', 'leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste'][Math.round(((Math.atan2(-a[0], -a[1]) * 180 / Math.PI) + 360) % 360 / 45) % 8] }; };
const serie = () => { const d = D(), f = m => sel == null ? m[0].map((_, h) => soma(m.map(u => u[h]))) : m[sel]; return { p: f(d.pot), c: f(d.corte) }; };

function ficha() {
  const s = serie(), d = D(), w = venta(dia * 24 + hora, sel), sp = soma(s.p), sc = soma(s.c);
  $('fnome').textContent = sel == null ? 'Todo o estado' : U[sel].nome; $('limpar').hidden = sel == null;
  $('fsub').textContent = sel == null ? `${U.length} conjuntos e usinas. Clique em uma torre para ver só ela.` : `${NF(U[sel].cap)} MW instalados. Conexão: ${limpa(U[sel].sub)}.`;
  $('fger').textContent = energia(sp - sc); $('fcor').textContent = energia(sc); $('fhora').textContent = hora + 'h'; $('fven').textContent = w ? NF(w.v, 1) + ' m/s' : '–';
  $('gficha').dataset.t = 'Potência prevista por hora, com a parte cortada no topo';
  grafico($('gficha'), (W, Hh) => {
    const m = Math.max(...s.p, .1) * 1.08, x = i => 60 + (W - 62) * i / 24, y = v => Hh - 22 - (Hh - 40) * v / m, g = s.p.map((p, i) => p - s.c[i]);
    return eixo(m, y, 60, W, ' MW') + `<path d="${degrau(s.p, x, y)}L${x(24)},${y(0)}L${x(0)},${y(0)}Z" fill="#ff6a50"/><path d="${degrau(g, x, y)}L${x(24)},${y(0)}L${x(0)},${y(0)}Z" fill="#2fb3c8"/><path d="${degrau(g, x, y)}" fill="none" stroke="#073942" stroke-width="2"/><rect x="${x(hora)}" y="${y(m)}" width="${x(1) - x(0)}" height="${y(0) - y(m)}" fill="#fff" fill-opacity=".28"/>` + [0, 6, 12, 18].map(h => `<text x="${x(h)}" y="${Hh - 4}">${h}h</text>`).join('');
  });
}
passar($('gficha'), (x, y, w) => { const h = Math.floor((x - 60) / (w - 62) * 24), s = serie(); if (h < 0 || h > 23) return; const f = sel == null ? `\nCorte entre ${NF(D().faixa[h][0])} e ${NF(D().faixa[h][1])} MW em 80% dos casos` : `\nChance de corte: ${NF(100 * D().chance[sel][h])}%`; return `${h}h\nGeração ${NF(s.p[h] - s.c[h])} MW\nCorte ${NF(s.c[h])} MW${f}`; });
$('gficha').addEventListener('click', e => { const r = $('gficha').getBoundingClientRect(), h = Math.floor((e.clientX - r.left - 60) / (r.width - 62) * 24); if (h >= 0 && h < 24) { hora = h; naHora(); } });

function naHora() { $('hora').value = hora; $('horat').textContent = hora + 'h'; const d = D(); mapa && mapa.hora(U.map((_, i) => d.pot[i][hora] - d.corte[i][hora]), U.map((_, i) => d.corte[i][hora]), dia * 24 + hora); ficha(); }

function lista() {
  const q = $('busca').value.toLowerCase(), o = $('ordem').value, L = U.map((_, i) => linhaU(i)).filter(l => (U[l.i].nome + ' ' + U[l.i].sub).toLowerCase().includes(q));
  L.sort((a, b) => o === 'nome' ? U[a.i].nome.localeCompare(U[b.i].nome) : o === 'pct' ? b.pct - a.pct : o === 'ch' ? b.ch - a.ch : b.c - a.c);
  const mx = Math.max(...U.map((_, i) => linhaU(i).p)), n = todas || q ? L.length : 10;
  $('lista').innerHTML = '<div class="u cab"><span>Usina ou conjunto</span><span class="barra"></span><span>Corte</span><span>% do dia</span><span>Pico da chance</span></div>' + L.slice(0, n).map(l => `<button class="u" data-i="${l.i}"><span><b>${esc(U[l.i].nome)}</b><small>${esc(limpa(U[l.i].sub))}</small></span><span class="barra"><i style="width:${100 * (l.p - l.c) / mx}%"></i><i style="width:${100 * l.c / mx}%"></i></span><span>${NF(l.c)} MWh</span><span>${NF(l.pct)}%</span><span>${NF(100 * l.ch)}% às ${l.hp}h</span></button>`).join('') + (L.length ? '' : '<p>Nenhuma usina com esse nome.</p>');
  $('mais').hidden = !!q; $('mais').textContent = todas ? 'Mostrar só as 10 primeiras' : `Mostrar todas as ${U.length}`; $('rdia').textContent = `em ${dma(D().data)}`;
}
$('lista').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) { sel = +b.dataset.i; tudo(); scrollTo({ top: 0, behavior: 'smooth' }); } });

function manchete() {
  const d = D(), p = soma(d.pot.flat()), c = soma(d.corte.flat()), h = d.corte[0].map((_, k) => soma(d.corte.map(u => u[k]))), pico = h.indexOf(Math.max(...h)), n = nomeDia(d), f = d.faixa_dia, w = venta(dia * 24 + pico);
  $('titulo').textContent = `${n === dma(d.data) ? 'Em ' + n : n}, o RN deve perder ${NF(100 * c / p)}% da energia do vento`;
  $('resumo').textContent = `São ${NF(c / 1000, 1)} GWh cortados de ${NF(p / 1000, 1)} GWh possíveis. O corte deve ficar entre ${NF(f[0], 0)} e ${NF(f[1], 0)} GWh em 80% dos casos, com pico às ${pico}h${w ? ` e vento de ${w.de}` : ''}.`;
}
function custo() { const p = +$('preco').value, c = soma(D().corte.flat()), r = v => v >= 1e9 ? `R$ ${NF(v / 1e9, 1)} bi` : `R$ ${NF(v / 1e6, 1)} mi`; $('precot').textContent = `R$ ${p}/MWh`; const k = A.meses.map((m, i) => m.startsWith(A.ano) ? i : -1).filter(i => i >= 0), t = soma(k.map(i => A.corte[i])), po = soma(k.map(i => A.potencial[i])); $('r1').textContent = r(c * p); $('r1t').textContent = `previstos para ${dma(D().data)}`; $('r2').textContent = r(t * 1000 * p); $('r2t').textContent = `em ${A.ano}, até ${dma(A.ate)}`; $('r3').textContent = r(po * 10 * p); }
function conf() {
  const m = A.metricas[dia], b = m.dia_gwh, base = Math.min(b.ontem, b.media7, b.semana), ult = H.filter(l => l[1] === dia), alt = ult.filter(l => l[3] > 40);
  $('hconf').textContent = `A previsão feita ${dia ? 'na véspera' : 'no próprio dia'} erra ${NF(100 * (1 - b.modelo / base))}% menos que a melhor regra simples`;
  $('tconf').textContent = `Testamos em ${m.dias} dias de ${m.de.slice(0, 4)}, sempre treinando só com o passado. O erro médio foi de ${NF(b.modelo, 1)} GWh por dia, para um corte médio de ${NF(m.media_gwh, 1)} GWh. Nos dias com mais de 40 GWh de corte, o erro médio sobe para ${NF(soma(alt.map(l => Math.abs(l[2] - l[3]))) / alt.length, 1)} GWh.`;
  grafico($('ghist'), (W, Hh) => { const mx = Math.max(...ult.flatMap(l => [l[2], l[3] || 0])) * 1.05, x = i => 34 + (W - 40) * i / (ult.length - 1), y = v => Hh - 24 - (Hh - 40) * v / mx, cam = k => { let s = '', on = false; ult.forEach((l, i) => { if (l[k] == null) { on = false; return; } s += `${on ? 'L' : 'M'}${x(i).toFixed(1)},${y(l[k]).toFixed(1)}`; on = true; }); return s; };
    return eixo(mx, y, 34, W) + `<path d="${cam(3)}" fill="none" stroke="var(--cor)" stroke-width="2" stroke-linejoin="round"/><path d="${cam(2)}" fill="none" stroke="var(--ger)" stroke-width="2" stroke-linejoin="round"/>` + ult.map((l, i) => l[0].endsWith('-01') && (W > 560 || +l[0].slice(5, 7) % 2) ? `<text x="${x(i)}" y="${Hh - 4}">${MES[+l[0].slice(5, 7) - 1]}</text>` : '').join('') + `<g transform="translate(44,8)"><rect width="14" height="4" y="4" rx="2" fill="var(--ger)"/><text x="20" y="11">previsto</text><rect x="90" width="14" height="4" y="4" rx="2" fill="var(--cor)"/><text x="110" y="11">aconteceu</text></g>`; });
  $('ghist')._t = ult;
  const nm = { modelo: 'Este modelo', ontem: dia ? 'Repetir ontem' : 'Repetir ontem', media7: 'Média de 7 dias', semana: 'Semana passada' }, mx = Math.max(...Object.values(b));
  $('gerro').innerHTML = Object.entries(b).sort((a, c) => a[1] - c[1]).map(([k, v]) => `<div class="h${k === 'modelo' ? ' m' : ''}"><span>${nm[k]}</span><span><i style="width:${100 * v / mx}%"></i></span><span>${NF(v, 1)}</span></div>`).join('');
  $('nerro').textContent = `Para dizer se uma usina terá corte em uma hora, o modelo acerta a ordem de risco em ${NF(100 * m.auc)}% dos pares (AUC ${NF(m.auc, 2)}).${dia ? ' “Repetir ontem” usa o último dia conhecido quando a previsão é feita.' : ''}`;
}
passar($('ghist'), (x, y, w) => { const u = $('ghist')._t, i = Math.round((x - 34) / (w - 40) * (u.length - 1)), l = u[i]; return l && `${dma(l[0])}\nPrevisto ${NF(l[2], 1)} GWh${l[3] == null ? '' : `\nAconteceu ${NF(l[3], 1)} GWh`}`; });

function historico() {
  const k = A.meses.map((m, i) => m.startsWith(A.ano) ? i : -1).filter(i => i >= 0), t = soma(k.map(i => A.corte[i])), po = soma(k.map(i => A.potencial[i])), br = soma(A.estados.map(e => e[1])), rn = A.estados.find(e => e[0] === 'RN'), ca = A.causas, tc = soma(Object.values(ca));
  $('hmes').textContent = `Em ${A.ano}, o RN já perdeu ${NF(100 * t / po)}% do que o vento podia gerar`;
  $('tmes').textContent = `Foram ${NF(t / 1000, 1)} TWh até ${dma(A.ate)}. Em 2022 o corte era quase zero. Ele sobe no segundo semestre, quando venta mais, e hoje se concentra no fim da manhã, quando a geração solar é alta.`;
  const R = [['ENE', 'sobra de energia', 'var(--cor)'], ['CNF', 'segurança da rede', 'var(--r2)'], ['REL', 'linha ou equipamento indisponível', 'var(--r3)']];
  grafico($('gmes'), (W, Hh) => { const mx = Math.max(...A.corte) * 1.05, n = A.meses.length, x = i => 46 + (W - 48) * i / n, y = v => Hh - 24 - (Hh - 64) * v / mx, bw = Math.max(2, (W - 48) / n - 2); let lx = 46, ly = 10, leg = '';
    R.forEach(r => { const w = r[1].length * 7.2 + 34; if (lx + w > W) { lx = 46; ly += 18; } leg += `<rect x="${lx}" y="${ly - 9}" width="11" height="11" rx="3" fill="${r[2]}"/><text x="${lx + 17}" y="${ly}">${r[1]}</text>`; lx += w; });
    return eixo(mx, y, 46, W) + A.meses.map((m, i) => { let b = 0; return R.map(r => { const v = (A.razoes[r[0]] || [])[i] || 0, s = v / mx * (Hh - 64); const o = s > .6 ? `<rect x="${x(i)}" y="${y(b + v)}" width="${bw}" height="${Math.max(.6, s - 1)}" fill="${r[2]}"/>` : ''; b += v; return o; }).join('') + (m.endsWith('-01') ? `<text x="${x(i)}" y="${Hh - 4}">${m.slice(0, 4)}</text>` : ''); }).join('') + leg; });
  $('hcalor').textContent = `Parte da energia cortada em cada hora e mês de ${A.ano} (%)`;
  const ms = Object.keys(A.calor), T = [[251, 233, 214], [240, 140, 100], [200, 50, 30], [110, 18, 30]], tom = v => { const t = Math.min(2.999, v / 80 * 3), i = t | 0; return `rgb(${T[i].map((a, j) => Math.round(a + (T[i + 1][j] - a) * (t - i)))})`; };
  grafico($('gcalor'), (W, Hh) => { const cw = (W - 36) / 24, ch = (Hh - 22) / ms.length; return ms.map((m, r) => `<text x="0" y="${r * ch + ch / 2 + 4}">${MES[m - 1]}</text>` + A.calor[m].map((v, h) => `<rect x="${36 + h * cw}" y="${r * ch}" width="${cw - 1.5}" height="${ch - 1.5}" rx="2" fill="${tom(v)}"/>`).join('')).join('') + [0, 6, 12, 18, 23].map(h => `<text x="${36 + h * cw}" y="${Hh - 4}">${h}h</text>`).join(''); });
  passar($('gcalor'), (x, y, w, h) => { const c = Math.floor((x - 36) / ((w - 36) / 24)), r = Math.floor(y / ((h - 22) / ms.length)); return c >= 0 && c < 24 && ms[r] && `${MES[ms[r] - 1]}, ${c}h\n${NF(A.calor[ms[r]][c])}% cortado`; });
  passar($('gmes'), (x, y, w) => { const i = Math.floor((x - 46) / ((w - 48) / A.meses.length)); return A.meses[i] && `${MES[+A.meses[i].slice(5) - 1]} de ${A.meses[i].slice(0, 4)}: ${NF(A.corte[i])} GWh (${NF(100 * A.corte[i] / A.potencial[i])}%)\n` + R.map(r => `${r[1]}: ${NF((A.razoes[r[0]] || [])[i] || 0)}`).join('\n'); });
  const barras = (el, L, dest) => { const mx = Math.max(...L.map(l => l[1])); el.innerHTML = L.map(l => `<div class="h${l[0] === dest ? ' m' : ''}"><span>${esc(l[0])}</span><span><i style="width:${100 * l[1] / mx}%"></i></span><span>${NF(l[1])}%</span></div>`).join(''); };
  $('hcausa').textContent = `O que o ONS registrou como causa em ${A.ano}`; barras($('gcausa'), [['Sobra de energia no país (controle de frequência)', 100 * ca.frequencia / tc], ['Linhas de 500 kV que saem de Açu III', 100 * ca.acu / tc], ['Outras', 100 * ca.outras / tc]].sort((a, b) => b[1] - a[1]));
  $('huf').textContent = `${NF(100 * rn[1] / br)}% do corte eólico do Brasil foi no RN`; barras($('guf'), A.estados.slice(0, 6).map(e => [e[0], 100 * e[1] / br]), 'RN');
}
function tudo() { document.querySelectorAll('.dias button').forEach((b, i) => b.setAttribute('aria-pressed', i === dia)); mapa && mapa.escolher(sel); naHora(); manchete(); lista(); conf(); custo(); const t = document.querySelector('.topo').offsetHeight; document.querySelector('.palco').style.setProperty('--mt', t + 'px'); }

document.querySelectorAll('.dias button').forEach((b, i) => b.addEventListener('click', () => { dia = i; tudo(); }));
document.querySelectorAll('.vistas button').forEach(b => b.addEventListener('click', () => { document.querySelectorAll('.vistas button').forEach(x => x.setAttribute('aria-pressed', x === b)); mapa && mapa.vista(b.dataset.v); }));
$('hora').addEventListener('input', e => { hora = +e.target.value; naHora(); });
$('tocar').addEventListener('click', () => { if (toca) { clearInterval(toca); toca = null; } else toca = setInterval(() => { hora = (hora + 1) % 24; naHora(); }, 900); $('tocar').textContent = toca ? 'Pausar' : 'Animar'; });
$('limpar').addEventListener('click', () => { sel = null; tudo(); });
$('busca').addEventListener('input', lista); $('ordem').addEventListener('change', lista); $('mais').addEventListener('click', () => { todas = !todas; lista(); }); $('preco').addEventListener('input', custo);
$('copiar').addEventListener('click', async () => { const d = D(), t = 'data;hora;usina;potencial_mw;corte_mw;chance\n' + U.flatMap((u, i) => d.pot[i].map((p, h) => [d.data, h, u.nome, p, d.corte[i][h], d.chance[i][h]].join(';').replace(/\./g, ','))).join('\n'); try { await navigator.clipboard.writeText(t); $('copiar').textContent = 'Copiado'; } catch { $('copiar').textContent = 'O navegador bloqueou a cópia'; } setTimeout(() => $('copiar').textContent = 'Copiar CSV', 2000); });
$('rodape').textContent = `Previsão gerada em ${dma(P.gerado.slice(0, 10))} às ${P.gerado.slice(11)}, com cortes do ONS até ${dma(P.ons_ate)} e a rodada de vento de ${dma(P.rodada)}. ${U.filter(u => u.uf !== 'RN').map(u => u.nome).join(' e ')} ficam no Ceará, na divisa, mas o ONS os conta no RN porque se conectam aqui.`;
historico(); tudo();
})();
