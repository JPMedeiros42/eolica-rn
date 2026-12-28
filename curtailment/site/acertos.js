(async () => {
let R, A, H;
try { [R, A, H] = await Promise.all(['publicadas', 'analise', 'historico'].map(n => fetch(`data/${n}.json`).then(r => { if (!r.ok) throw Error(n); return r.json(); }))); }
catch (e) { $('resumo').textContent = 'Não foi possível carregar o registro das previsões. Tente recarregar a página.'; return; }
const media = v => soma(v) / v.length, NOME = ['no próprio dia', 'na véspera'], quando = s => `${dma(s.slice(0, 10))} às ${s.slice(11)}`;
const dentro = l => l.real >= l.min && l.real <= l.max;
let a = R.some(l => l.antecedencia === 1) ? 1 : 0, L = [];

function publicadas() {
  L = R.filter(l => l.antecedencia === a); const F = L.filter(l => l.real != null), n = F.length, prox = L.filter(l => l.real == null);
  const erro = n && media(F.map(l => Math.abs(l.corte - l.real))), ok = F.filter(dentro).length, regra = n && Math.min(media(F.map(l => Math.abs(l.ultimo_dia - l.real))), media(F.map(l => Math.abs(l.media7 - l.real))));
  $('titulo').textContent = n ? `A previsão acertou a faixa em ${ok} de ${n} ${n === 1 ? 'dia' : 'dias'}` : L.length ? 'A previsão já está registrada. Falta o resultado do ONS.' : `Ainda não há previsão feita ${NOME[a]}`;
  $('resumo').textContent = n ? `São as previsões feitas ${NOME[a]}, comparadas com o corte que o ONS apurou depois.${n < 30 ? ' Ainda são poucos dias para tirar conclusão: o teste mais abaixo tem um período bem maior.' : ''}`
    : `Cada previsão é gravada antes e comparada quando o ONS publica o corte, no dia seguinte. Enquanto isso, veja mais abaixo como o modelo foi no teste.`;
  $('numeros').innerHTML = n ? [[NF(erro, 1) + ' GWh', 'de erro médio por dia'], [NF(regra, 1) + ' GWh', 'seria o erro da melhor regra simples nos mesmos dias'], [NF(media(F.map(l => l.real)), 1) + ' GWh', 'foi o corte médio por dia']].map(([b, s]) => `<div><b>${b}</b><span>${s}</span></div>`).join('') : '';
  $('blocog').hidden = L.length < 2;
  $('tabela').innerHTML = L.length ? '<table><thead><tr><th>Dia</th><th class="some">Publicada em</th><th>Previsto</th><th>Faixa</th><th>Realizado</th><th>Resultado</th></tr></thead><tbody>' + [...L].reverse().slice(0, 30).map(l => `<tr><td>${dma(l.data)}</td><td class="some">${quando(l.publicado)}</td><td>${NF(l.corte, 1)}</td><td>${NF(l.min, 0)} a ${NF(l.max, 0)}</td><td>${l.real == null ? '–' : NF(l.real, 1)}</td><td>${l.real == null ? 'Aguardando o ONS' : dentro(l) ? 'Dentro da faixa' : l.real > l.max ? 'Cortou mais' : 'Cortou menos'}</td></tr>`).join('') + '</tbody></table><p class="nota">Valores em GWh, últimos 30 dias.</p>' : `<p>Nenhuma previsão feita ${NOME[a]} até agora.</p>`;
  if (L.length < 2) return;
  const V = L.slice(-60); $('gpub')._v = V; $('gpub').dataset.t = 'Corte previsto com a faixa de 80% e corte realizado, por dia';
  grafico($('gpub'), (W, Hh) => {
    const mx = Math.max(...V.flatMap(l => [l.max, l.real || 0])) * 1.05, x0 = 34, e = (W - x0) / V.length, x = i => x0 + e * (i + .5), y = v => Hh - 24 - (Hh - 52) * v / mx, bw = Math.min(18, e * .6), pula = Math.ceil(V.length * 46 / W);
    return eixo(mx, y, x0, W) + V.map((l, i) => `<rect x="${x(i) - bw / 2}" y="${y(l.max)}" width="${bw}" height="${y(l.min) - y(l.max)}" rx="3" fill="var(--ger)" fill-opacity=".28"/><rect x="${x(i) - bw / 2}" y="${y(l.corte) - 1.5}" width="${bw}" height="3" fill="var(--ger)"/>${l.real == null ? '' : `<circle cx="${x(i)}" cy="${y(l.real)}" r="4.5" fill="var(--cor)" stroke="var(--bg)" stroke-width="2"/>`}${i % pula ? '' : `<text x="${x(i)}" y="${Hh - 4}" text-anchor="middle">${dma(l.data)}</text>`}`).join('')
      + '<g transform="translate(34,4)"><rect width="14" height="3" y="5" fill="var(--ger)"/><text x="20" y="11">previsto</text><rect x="86" width="14" height="11" y="1" rx="3" fill="var(--ger)" fill-opacity=".28"/><text x="106" y="11">faixa</text><circle cx="156" cy="7" r="4.5" fill="var(--cor)"/><text x="167" y="11">realizado</text></g>';
  });
}
passar($('gpub'), (x, y, w) => { const V = $('gpub')._v, l = V && V[Math.floor((x - 34) / ((w - 34) / V.length))]; return l && `${dma(l.data)}\nPrevisto ${NF(l.corte, 1)} GWh (${NF(l.min, 0)} a ${NF(l.max, 0)})\n${l.real == null ? 'Aguardando o ONS' : `Realizado ${NF(l.real, 1)} GWh`}`; });

function teste() {
  const m = A.metricas[a], T = H.filter(l => l[1] === a && l[3] != null && l[0] >= m.de && l[0] <= m.ate), g = {};
  T.forEach(l => (g[l[0].slice(0, 7)] ||= []).push(l));
  const M = Object.entries(g).map(([k, v]) => [k, media(v.map(l => Math.abs(l[2] - l[3]))), media(v.map(l => l[3]))]), mx = Math.max(...M.map(l => l[1])), pior = M.find(l => l[1] === mx);
  $('hteste').textContent = `Antes de ir ao ar: ${m.dias} dias de teste`;
  $('tteste').textContent = `Aqui o modelo refez ${m.de.slice(0, 4)} dia a dia, sempre treinando só com o passado. O erro médio da previsão feita ${NOME[a]} foi de ${NF(m.dia_gwh.modelo, 1)} GWh. O mês mais difícil foi ${new Date(pior[0] + '-15T12:00').toLocaleDateString('pt-BR', { month: 'long' })}, com erro de ${NF(pior[1], 1)} GWh para um corte médio de ${NF(pior[2], 1)} GWh por dia.`;
  $('gteste').innerHTML = M.map(([k, e, c]) => `<div class="h"><span>${MES[+k.slice(5) - 1]}</span><span><i style="width:${100 * e / mx}%"></i></span><span>${NF(e, 1)}</span><small>corte médio ${NF(c, 1)}</small></div>`).join('');
}
function tudo() { document.querySelectorAll('[data-a]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.a === a)); publicadas(); teste(); }
document.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => { a = +b.dataset.a; tudo(); }));
tudo();
})();
