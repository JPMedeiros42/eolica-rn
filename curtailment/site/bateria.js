(async () => {
let B;
try { const r = await fetch('data/bateria.json'); if (!r.ok) throw Error(r.status); B = await r.json(); }
catch (e) { $('resumo').textContent = 'Não foi possível carregar os dados da simulação. Tente recarregar a página.'; return; }
const TAM = [0.5, 1, 2, 3, 5, 7.5, 10, 15, 20, 30, 50], N = B.corte.length, total = soma(B.corte), t0 = new Date(B.de + 'T00:00Z').getTime();
const mesDe = Array.from({ length: N }, (_, i) => new Date(t0 + i * 36e5).toISOString().slice(0, 7)), gwh = v => NF(v, v % 1 ? 1 : 0) + '\u00a0GWh';

// A mesma regra de previsao/bateria.py: carrega só com energia cortada e devolve quando há folga
function simular(E, limite) {
  const pot = E / B.duracao, enche = {}; let carga = 0, guardada = 0, entregue = 0, receita = 0;
  for (let i = 0; i < N; i++) {
    if (B.corte[i] <= limite * B.potencial[i]) { const s = Math.min(pot, carga * B.eficiencia); carga -= s / B.eficiencia; entregue += s; receita += s * B.preco[i]; }
    else { const e = Math.min(B.corte[i], pot, E - carga); carga += e; guardada += e; enche[mesDe[i]] = (enche[mesDe[i]] || 0) + e; }
  }
  return { guardada, entregue, receita, enche };
}
function folga(limite) {
  const livre = B.corte.map((c, i) => c <= limite * B.potencial[i]), m = {}; let semFolga = 0, seq = 0, maior = 0;
  livre.forEach((l, i) => { const k = m[mesDe[i]] ||= { h: 0, livres: 0, corte: 0 }; k.h++; k.livres += l; k.corte += B.corte[i]; seq = l ? 0 : seq + 1; maior = Math.max(maior, seq); if (i % 24 === 23 && !livre.slice(i - 23, i + 1).some(Boolean)) semFolga++; });
  return { m, semFolga, maior };
}
const barra = (r, v, mx, t, x, d) => `<div class="h${d ? ' m' : ''}"><span>${r}</span><span><i style="width:${100 * v / mx}%"></i></span><span>${t}</span><small>${x}</small></div>`;

function tudo() {
  const g = TAM[+$('tam').value], E = g * 1000, lim = +$('regra').value, custo = +$('custo').value * 1000, r = simular(E, lim), f = folga(lim), paga = r.receita / (custo * E), preco = r.receita / r.entregue;
  $('tamt').textContent = gwh(g); $('custot').textContent = `R$ ${$('custo').value} mil por MWh`;
  $('titulo').textContent = `Uma bateria de ${gwh(g)} aproveitaria ${NF(100 * r.guardada / total, 1)}% do corte do RN`;
  $('resumo').textContent = paga < 1 ? `Vendendo só essa energia, ela pagaria ${NF(100 * paga)}% do próprio custo. Sem outra fonte de receita, não é viável.` : `Com esse custo, vender só essa energia já pagaria a bateria, com ${NF(100 * paga)}% do custo coberto.`;
  $('numeros').innerHTML = [[gwh(Math.round(r.entregue / 1000)), `voltariam para a rede, de ${NF(total / 1000)} GWh cortados`], [`${NF(r.guardada / E)} vezes`, 'é quanto a bateria encheria no ano, somando cargas parciais'], [`R$ ${NF(r.receita / 1e6)} mi`, `de receita com essa energia, a R$ ${NF(preco)} por MWh em média`]].map(([b, s]) => `<div><b>${b}</b><span>${s}</span></div>`).join('');

  const M = Object.entries(f.m).filter(([, k]) => k.h > 24 * 7), mx = Math.max(...M.map(([k]) => (r.enche[k] || 0) / E)), pior = M.reduce((a, b) => b[1].livres / b[1].h < a[1].livres / a[1].h ? b : a), nome = k => new Date(k + '-15T12:00').toLocaleDateString('pt-BR', { month: 'long' });
  $('hmes').textContent = 'A bateria fica cheia justamente quando o corte é maior';
  $('tmes').textContent = `Para devolver a energia, é preciso uma hora com espaço na rede. Em ${nome(pior[0])}, só ${NF(100 * pior[1].livres / pior[1].h)}% das horas tiveram esse espaço. No ano, ${f.semFolga} dias inteiros passaram sem nenhuma, e a maior sequência sem folga durou ${NF(f.maior)} horas.`;
  $('gmes').innerHTML = M.map(([k, v]) => { const n = (r.enche[k] || 0) / E; return barra(MES[+k.slice(5) - 1], n, mx, NF(n), `${NF(100 * v.livres / v.h)}% das horas livres`); }).join('');

  const C = TAM.map(t => [t, 100 * simular(t * 1000, lim).guardada / total]);
  $('gcurva').dataset.t = 'Parte do corte aproveitada para cada tamanho de bateria'; $('gcurva')._c = C;
  grafico($('gcurva'), (W, Hh) => {
    const my = Math.max(...C.map(c => c[1])) * 1.1, x = v => 36 + (W - 56) * v / 50, y = v => Hh - 24 - (Hh - 40) * v / my, a = C.find(c => c[0] === g);
    return eixo(my, y, 36, W) + `<path d="${C.map(([t, v], i) => `${i ? 'L' : 'M'}${x(t)},${y(v)}`).join('')}" fill="none" stroke="var(--ger)" stroke-width="2" stroke-linejoin="round"/><circle cx="${x(g)}" cy="${y(a[1])}" r="6" fill="var(--cor)" stroke="var(--fundo)" stroke-width="2"/>` + [0, 10, 20, 30, 40, 50].map(v => `<text x="${x(v)}" y="${Hh - 4}" text-anchor="middle">${v}${v === 50 ? ' GWh' : ''}</text>`).join('');
  });

  $('hvale').textContent = paga < 1 ? 'Só com a energia cortada, a conta não fecha' : 'Com esse custo, a conta fecharia';
  $('tvale').textContent = paga < 1 ? `Para empatar, a energia teria de ser vendida a R$ ${NF(custo * E / r.entregue)} por MWh, ou o custo teria de cair ${NF(100 * (1 - paga))}%. Aumentar a bateria piora a conta, porque cada GWh a mais é usado menos vezes.` : `A receita por ano fica acima do custo escolhido. Isso exige uma bateria muito mais barata que as contratadas no leilão de dezembro de 2026.`;
  const v = [['Receita', r.receita / E / 1000], ['Custo', custo / 1000]], mv = Math.max(v[0][1], v[1][1]);
  $('gvale').innerHTML = v.map(([n, k], i) => barra(n, k, mv, NF(k), 'R$ mil por MWh ao ano', !i)).join('');
}
$('penergia').textContent = `O período vai de ${B.de.split('-').reverse().join('/')} a ${B.ate.split('-').reverse().join('/')}, hora a hora, com o corte oficial do ONS somado nas 54 usinas do mapa. A bateria carrega só com energia cortada, leva ${B.duracao} horas para encher e perde ${NF(100 * (1 - B.eficiencia))}% no caminho. “Não há corte” quer dizer corte de até 1% do potencial. As 4 horas e a perda seguem as exigências do leilão de 2026.${B.horas_sem_preco ? ` Em ${B.horas_sem_preco / 24} dias o ONS não publicou o custo marginal, e usamos a média do mês.` : ''}`;
passar($('gcurva'), (x, y, w) => { const C = $('gcurva')._c, t = (x - 36) / (w - 56) * 50, c = C && C.reduce((a, b) => Math.abs(b[0] - t) < Math.abs(a[0] - t) ? b : a); return c && `${gwh(c[0])}\n${NF(c[1], 1)}% do corte aproveitado`; });
$('regra').addEventListener('change', tudo); $('tam').addEventListener('input', tudo); $('custo').addEventListener('input', tudo);
tudo();
})();
