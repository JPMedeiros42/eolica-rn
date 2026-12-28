"""Dados do simulador de bateria: um ano de corte, potencial e preço por hora, com números oficiais do ONS.

Uso: python -m previsao.bateria 2026-12-25   (último dia do período de 365 dias)
"""
import io
import json
import sys
from pathlib import Path

import pandas as pd

from . import dados

EFICIENCIA = 0.85         # ida e volta; é também o mínimo exigido no leilão de baterias de 2026
DURACAO = 4               # horas para encher ou esvaziar, como no leilão
PLD_2026 = 57.31, 1611.04  # piso e teto horário do preço de curto prazo em 2026 (Aneel), R$/MWh


def simular(corte, potencial, preco, energia, limite=0.01):
    """Bateria única para o estado. Carrega só com energia cortada e devolve quando o corte é no máximo `limite` do potencial.

    Potências em MW por hora, energia em MWh, preço em R$/MWh. Devolve a energia guardada, a entregue e a receita.
    """
    potencia, carga, guardada, entregue, receita = energia / DURACAO, 0.0, 0.0, 0.0, 0.0
    for c, p, v in zip(corte, potencial, preco):
        if c <= limite * p:
            saida = min(potencia, carga * EFICIENCIA)
            carga -= saida / EFICIENCIA
            entregue += saida
            receita += saida * v
        else:
            entrada = min(c, potencia, energia - carga)
            carga += entrada
            guardada += entrada
    return guardada, entregue, receita


def preco_ne(inicio, fim):
    """Estimativa do preço horário no Nordeste: custo marginal do ONS dentro do piso e do teto da Aneel."""
    partes = [pd.read_parquet(io.BytesIO(dados.baixar(f"{dados.ONS}cmo_tm/CMO_SEMIHORARIO_{a}.parquet")))
              for a in range(inicio.year, fim.year + 1)]
    d = pd.concat(partes)
    d = d[d.id_subsistema == "NE"]
    return pd.to_numeric(d.val_cmo).groupby(pd.to_datetime(d.din_instante).dt.floor("h")).mean().clip(*PLD_2026)


def main(ultimo):
    fim = pd.Timestamp(ultimo)
    horas = pd.date_range(fim - pd.Timedelta(days=364), fim + pd.Timedelta(hours=23), freq="h")
    usinas = pd.read_csv("modelos/usinas.csv")
    c = dados.cortes(horas[0], horas[-1])
    r = c[c.id_ons.isin(usinas.id)].groupby("t")[["corte", "potencial"]].sum().reindex(horas) / 2  # duas meias horas
    r["preco"] = preco_ne(horas[0], horas[-1]).reindex(horas)
    falta = int(r.preco.isna().sum())
    # dias que o ONS não publicou: média do mesmo mês e hora
    r["preco"] = r.preco.fillna(r.preco.groupby([horas.month, horas.hour]).transform("mean"))
    if r.isna().any().any():
        raise SystemExit("Há horas sem dado de corte no período.")
    saida = {"de": str(horas[0].date()), "ate": str(fim.date()), "eficiencia": EFICIENCIA, "duracao": DURACAO,
             "horas_sem_preco": falta, **{k: r[k].round().astype(int).tolist() for k in r}}
    Path("site/data/bateria.json").write_text(json.dumps(saida, separators=(",", ":")))
    for e in (1000, 5000, 10000):
        g, s, v = simular(r.corte, r.potencial, r.preco, e)
        print(f"{e / 1000:.0f} GWh: guarda {100 * g / r.corte.sum():.1f}% do corte, entrega {s / 1000:.0f} GWh, receita R$ {v / 1e6:.0f} mi")


if __name__ == "__main__":
    main(sys.argv[1])
