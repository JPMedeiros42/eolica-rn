"""Os três modelos LightGBM e a correção do nível pelos últimos 28 dias."""
import lightgbm as lgb
import numpy as np
import pandas as pd

from .atributos import FORA

# O potencial depende do vento e da usina; as colunas de corte e de sistema ficam de fora dele
SO_CORTE = ("k_", "kd_", "st_", "br_", "sol", "eol", "carga", "inter", "csem", "c_7", "dow", "fer", "ws_ba", "ws_pi", "ws_pe")
PARAMETROS = dict(learning_rate=0.05, num_leaves=63, min_data_in_leaf=400, feature_fraction=0.6, bagging_fraction=0.5,
                  bagging_freq=1, max_bin=127, verbose=-1, seed=7)
JANELA = 28


def treinar(f, corte_data, threads=0):
    """Treina com tudo que aconteceu antes de corte_data. Dias recentes pesam mais (meia-vida de 1 ano)."""
    f = f[f.y_pot.notna() & (f.tgt < corte_data)]
    peso = 0.5 ** ((corte_data - f.tgt).dt.days / 365).values
    todas = [c for c in f.columns if c not in FORA]
    vento = [c for c in todas if not c.startswith(SO_CORTE)]
    receita = {"potencial": (f.y_pot, vento, "l2", 350), "corte": (f.y_corte, todas, "l2", 350),
               "chance": ((f.y_corte > 0.05).astype(int), todas, "binary", 250)}
    return {nome: lgb.train({**PARAMETROS, "objective": obj, "num_threads": threads},
                            lgb.Dataset(f[cols], y, weight=peso, categorical_feature=["u"]), n)
            for nome, (y, cols, obj, n) in receita.items()}


def prever(modelos, f):
    r = f[["tgt", "hz", "hora", "u", "y_pot", "y_corte"]].copy()
    for nome, m in modelos.items():
        r[nome] = m.predict(f[m.feature_name()])
    r["potencial"] = r.potencial.clip(0, 1)
    r["corte"] = np.minimum(r.corte.clip(lower=0), r.potencial)
    return r


def por_dia(r, cap):
    """Soma do estado por dia, em GWh, previsto e real."""
    c = cap[r.u.values] / 1000
    x = pd.DataFrame({"tgt": r.tgt, "hz": r.hz, "prev_corte": r.corte * c, "prev_pot": r.potencial * c,
                      "real_corte": r.y_corte * c, "real_pot": r.y_pot * c})
    return x.groupby(["tgt", "hz"]).sum(min_count=1).reset_index()


def fator(hist, rodada, hz, qual):
    """Razão real/previsto nos últimos 28 dias já conhecidos: corrige mudanças de nível entre treinos."""
    h = hist[(hist.hz == hz) & (hist.tgt < rodada) & (hist.tgt >= rodada - pd.Timedelta(days=JANELA + hz)) & hist.real_corte.notna()]
    if len(h) < 10:
        return 1.0
    return float(np.clip(h[f"real_{qual}"].sum() / max(h[f"prev_{qual}"].sum(), 1e-6), 0.6, 1.7))


def calibrar(r, hist):
    r = r.copy()
    for (alvo, hz), g in r.groupby(["tgt", "hz"]):
        rodada = alvo - pd.Timedelta(days=int(hz))
        r.loc[g.index, "potencial"] = (g.potencial * fator(hist, rodada, hz, "pot")).clip(0, 1)
        r.loc[g.index, "corte"] = g.corte * fator(hist, rodada, hz, "corte")
    r["corte"] = np.minimum(r.corte, r.potencial)
    return r
