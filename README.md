# Previsão de cortes de energia eólica no RN

[![Previsão diária](https://github.com/JPMedeiros42/eolica-rn/actions/workflows/previsao.yml/badge.svg)](https://github.com/JPMedeiros42/eolica-rn/actions/workflows/previsao.yml)
[![Testes](https://github.com/JPMedeiros42/eolica-rn/actions/workflows/testes.yml/badge.svg)](https://github.com/JPMedeiros42/eolica-rn/actions/workflows/testes.yml)

**[Abrir o site](https://jpmedeiros42.github.io/eolica-rn/)**

[![Mapa 3D do Rio Grande do Norte com a geração e o corte previstos por usina](docs/mapa.jpg)](https://jpmedeiros42.github.io/eolica-rn/)

## O problema

Em 2026, até 22 de dezembro, o Rio Grande do Norte deixou de aproveitar 10,2 TWh de energia eólica, 28% do que o vento permitia gerar. O motivo não foi falta de vento: o ONS mandou as usinas gerarem menos, por sobra de energia no sistema ou por limite nas linhas de transmissão. Isso se chama *curtailment*.

## A solução

Um site que prevê, hora a hora, quanto 54 usinas e conjuntos eólicos devem gerar e quanto deve ser cortado. A previsão é refeita todos os dias. Saber do corte na véspera ajuda, por exemplo, a marcar manutenção para as horas em que a energia já seria perdida.

## O resultado

Teste em 356 dias de 2026, sempre treinando só com o passado. Erro médio do corte diário no estado, para um corte médio de 28,6 GWh por dia:

| Previsão para | Modelo | Melhor regra simples | Redução do erro |
|---|---|---|---|
| Hoje | 7,8 GWh | 12,4 GWh | 37% |
| Amanhã | 8,9 GWh | 16,0 GWh | 45% |

O modelo erra mais nos dias de corte muito alto: acima de 40 GWh, o erro médio da previsão para amanhã é de 12,9 GWh.

Isso é o teste. Desde 28/12/2026, cada previsão publicada fica registrada e é comparada com o que o ONS apura depois, na [página de acertos](https://jpmedeiros42.github.io/eolica-rn/acertos.html).

## Vale a pena guardar em baterias?

Só com a energia cortada, não. O [simulador](https://jpmedeiros42.github.io/eolica-rn/bateria.html) usa um ano de dados do ONS e uma bateria de 1 GWh e 4 horas:

- Ela aproveitaria 2,3% do corte e devolveria 206 GWh à rede no ano.
- A venda dessa energia cobriria cerca de 24% do custo anual, tomando como custo a receita contratada nos leilões de baterias de dezembro de 2026.
- O maior limite é a falta de espaço para devolver a energia: em agosto, só 3% das horas ficaram sem corte.

## Como funciona

```mermaid
flowchart LR
  A[Cortes e balanço<br>ONS] --> C[Tabela por<br>usina e hora]
  B[Vento previsto<br>GFS / NOAA] --> C
  C --> D[3 modelos<br>LightGBM]
  D --> E[Arquivos JSON]
  E --> F[Site com mapa 3D]
```

Ao clicar em uma usina, o site mostra quanto cada fator (vento, cortes recentes, dia da semana) somou ou tirou do corte previsto, com valores SHAP.

O GitHub Actions roda tudo por volta das 13h e publica no GitHub Pages, sem servidor. Os detalhes do código estão em [curtailment/README.md](curtailment/README.md).

**Tecnologias:** Python, pandas, LightGBM, scikit-learn, JavaScript, three.js, GitHub Actions.

## O que há no repositório

| Pasta | Conteúdo |
|---|---|
| [`curtailment/`](curtailment/) | Coleta, modelos, testes e site |
| [`notebooks/`](notebooks/) | Estudo inicial: vento em Natal, geração do ONS e cadastro de usinas |
| [`03_curva_potencia.ipynb`](03_curva_potencia.ipynb) | Curva de potência, primeiros modelos e detector de subdesempenho |
| `data/` | Dados usados nos notebooks |

## Rodar

```
git clone https://github.com/JPMedeiros42/eolica-rn.git
cd eolica-rn/curtailment
pip install -r requirements.txt
python -m previsao.prever
python -m http.server 8000 -d site
```

Depois abra http://localhost:8000.

## Limites

- O corte é a estimativa oficial do ONS, não uma medição.
- O modelo não conhece manutenções programadas nem falhas de linhas.
- Oeste Seridó, Serra do Tigre e Umari ficam de fora porque não aparecem na base de cortes do ONS.

## Autor

João Pedro Medeiros Santos.

Dados: [ONS](https://dados.ons.org.br/), [NOAA GFS](https://registry.opendata.aws/noaa-gfs-bdp-pds/), [IBGE](https://servicodados.ibge.gov.br/api/docs/malhas) e [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/).
