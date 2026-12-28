"""Registro das previsões que foram ao ar: grava antes, compara depois e nunca reescreve uma previsão."""
import json
from pathlib import Path

import pandas as pd

ARQUIVO = Path("modelos/publicadas.csv")
CHAVE = ["data", "antecedencia"]
COLUNAS = CHAVE + ["publicado", "corte", "min", "max", "potencial", "ultimo_dia", "media7", "real"]


def linhas(dias, publicado, real):
    """Uma linha por dia previsto. `real` é o corte diário já conhecido (GWh), usado nas duas regras simples."""
    conhecidos = real.sort_index().astype(float)
    saida = []
    for d in dias:
        antecedencia = (pd.Timestamp(d["data"]) - publicado.normalize()).days
        if antecedencia < 0:  # o ONS atrasou e a rodada inclui um dia que já acabou: isso não é previsão
            continue
        saida.append({"data": d["data"], "antecedencia": antecedencia, "publicado": publicado.strftime("%Y-%m-%d %H:%M"),
                      "corte": sum(map(sum, d["corte"])) / 1000, "min": d["faixa_dia"][0], "max": d["faixa_dia"][1],
                      "potencial": sum(map(sum, d["pot"])) / 1000, "ultimo_dia": conhecidos.iloc[-1],
                      "media7": conhecidos.iloc[-7:].mean(), "real": None})
    return pd.DataFrame(saida, columns=COLUNAS)


def atualizar(registro, novas, real):
    """Vale a primeira previsão publicada para cada dia e antecedência. Só o valor real é preenchido depois."""
    r = pd.concat([x for x in (registro, novas) if len(x)]).drop_duplicates(CHAVE, keep="first")
    r["real"] = pd.to_numeric(r.real).astype(float).fillna(pd.to_datetime(r.data).map(real.astype(float)))
    return r.sort_values(CHAVE).round(1).reset_index(drop=True)


def gravar(dias, publicado, real):
    r = atualizar(pd.read_csv(ARQUIVO), linhas(dias, publicado, real), real)
    r.to_csv(ARQUIVO, index=False)
    Path("site/data/publicadas.json").write_text(json.dumps(json.loads(r.to_json(orient="records")), separators=(",", ":")))
