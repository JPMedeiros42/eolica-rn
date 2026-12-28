# Previsão de curtailment eólico no RN

Site que mostra, em um mapa 3D do Rio Grande do Norte, quanto cada conjunto eólico deve gerar hoje e amanhã e quanto deve ser cortado pelo ONS (curtailment, ou *constrained-off*).

## Como funciona

1. `previsao/dados.py` baixa os cortes oficiais (ONS), o balanço do sistema (ONS) e o vento previsto a 100 m (GFS/NOAA).
2. `previsao/atributos.py` monta uma linha por usina e hora, só com o que já se sabe na hora de prever.
3. `previsao/modelo.py` tem três modelos LightGBM: energia possível, energia cortada e chance de corte.
4. `previsao/treinar.py` avalia em quatro trimestres seguidos, sempre treinando só com o passado, e salva os modelos.
5. `previsao/prever.py` roda todo dia e grava os arquivos em `site/data/`.
6. `site/` é uma página estática (HTML, JavaScript e three.js), sem servidor.

## Rodar no seu computador

```
cd curtailment
pip install -r requirements.txt
python -m previsao.prever
cd site
python -m http.server 8000
```

Depois abra http://localhost:8000. Para treinar tudo de novo (uns 15 minutos): `python -m previsao.treinar`.

## Publicar

Em **Settings > Pages** do repositório, escolha **Source: GitHub Actions**. O arquivo `.github/workflows/previsao.yml` atualiza a previsão e o site todos os dias às 13h.

## Resultado

Teste em 356 dias de 2026 (1º de janeiro a 22 de dezembro), sempre treinando só com o passado. Erro médio absoluto do corte diário no estado, para um corte médio de 28,6 GWh por dia:

| Previsão para | Modelo | Repetir o último dia conhecido | Média de 7 dias |
|---|---|---|---|
| Hoje | 7,8 GWh | 12,4 GWh | 14,6 GWh |
| Amanhã | 8,9 GWh | 16,9 GWh | 16,0 GWh |

Em linguagem de negócio: em 2026 o RN perdeu 10,2 TWh, 28% do que o vento podia gerar. Saber na véspera quando o corte vem ajuda a marcar manutenção para essas horas e a planejar a venda de energia.

## Limites

- O corte é a estimativa oficial do ONS (geração não realizada apurada), não uma medição.
- O modelo não conhece manutenções programadas nem falhas de linhas.
- O balanço do ONS chega com um dia a mais de atraso, e o modelo já considera isso.
