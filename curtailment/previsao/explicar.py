"""Por que o modelo previu esse corte: soma os valores SHAP das 39 entradas em poucos fatores com nome claro."""
import numpy as np

# (nome no site, começo do nome das colunas em atributos.py). Cada coluna entra no primeiro grupo que combinar.
FATORES = [
    ("Vento previsto", ("ws", "wu", "wv")),
    ("Cortes recentes", ("k_", "kd_", "st_", "br_")),
    ("Dia da semana e feriado", ("dow", "fer")),
    ("Época do ano", ("doy",)),
    ("Consumo e geração na rede", ("sol_", "eol_", "carga_", "inter_", "csem", "c_7")),
    ("Hora, usina e geração recente", ("hora", "u", "hz", "p_")),
]


def grupo(coluna):
    for i, (_, comecos) in enumerate(FATORES):
        if any(coluna == c or (len(c) > 1 and coluna.startswith(c)) for c in comecos):
            return i
    raise KeyError(f"Entrada sem fator em explicar.FATORES: {coluna}")


def por_usina(contrib, colunas, mw_corte, u, cap):
    """MWh por usina no dia: [ponto de partida, um valor por fator, ajuste]. A soma de cada linha é o corte publicado.

    contrib: saída de Booster.predict(..., pred_contrib=True), em fração da capacidade; a última coluna é a média do treino.
    mw_corte: corte publicado em cada linha (hora e usina). O ajuste é a correção de nível dos últimos 28 dias.
    """
    grupos = np.array([grupo(c) for c in colunas])
    mwh = contrib * cap[u][:, None]
    partes = [mwh[:, -1]] + [mwh[:, :-1][:, grupos == i].sum(1) for i in range(len(FATORES))]
    partes.append(mw_corte - mwh.sum(1))
    return np.stack([np.bincount(u, p, len(cap)) for p in partes], 1)
