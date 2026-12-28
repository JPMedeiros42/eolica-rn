"""Treino completo (uns 10 min): baixa o histórico, avalia em janelas de tempo, salva modelos e a análise do site."""
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.metrics import roc_auc_score

from . import atributos, dados, modelo

INICIO, INICIO_VENTO = "2023-06-01", "2023-07-01"
TAB = Path("cache/tabela.parquet")


def tabela(usinas):
    ontem = pd.Timestamp.now("America/Fortaleza").tz_localize(None).normalize()
    c = dados.cortes(INICIO, ontem)
    ultimo = c.t.max().normalize()
    dias, campo = dados.vento(pd.date_range(INICIO_VENTO, ultimo))
    f = atributos.montar(c, dados.balanco(INICIO, ontem), dias, campo, usinas)
    f[f.tgt >= "2023-11-01"].to_parquet(TAB)


def janela(par):
    """Treina só com o passado e prevê o trimestre seguinte."""
    a, b = par
    f = pd.read_parquet(TAB)
    m = modelo.treinar(f, a - pd.Timedelta(days=1), threads=1)
    te = f[f.y_pot.notna() & (f.tgt >= a) & (f.tgt < b)]
    r = modelo.prever(m, te)
    for k in ("k_L", "k_7", "k_sem"):
        r[k] = te[k]
    return r


def avaliar(cap):
    fim = pd.read_parquet(TAB, columns=["tgt", "y_pot"]).dropna().tgt.max()
    tri = pd.period_range(end=fim.to_period("Q"), periods=4)
    with ProcessPoolExecutor(4) as ex:
        bruto = pd.concat(ex.map(janela, [(q.start_time, q.end_time) for q in tri]), ignore_index=True)
    hist = modelo.por_dia(bruto, cap)
    r = modelo.calibrar(bruto, hist)
    r["c"] = cap[r.u.values]
    met, bandas = {}, {}
    for hz, g in r.groupby("hz"):
        s = pd.DataFrame({k: g[v] * g.c for k, v in dict(real="y_corte", modelo="corte", ontem="k_L", media7="k_7", semana="k_sem").items()})
        s = s.groupby([g.tgt, g.hora]).sum()
        d = s.groupby("tgt").sum() / 1000
        y = g.y_corte > 0.05
        met[int(hz)] = {"dia_gwh": {k: round(float((d.real - d[k]).abs().mean()), 2) for k in s if k != "real"},
                        "hora_mw": {k: round(float((s.real - s[k]).abs().mean())) for k in s if k != "real"},
                        "media_gwh": round(float(d.real.mean()), 1), "vies_gwh": round(float((d.modelo - d.real).mean()), 2),
                        "r2_dia": round(float(1 - ((d.real - d.modelo) ** 2).sum() / ((d.real - d.real.mean()) ** 2).sum()), 2),
                        "auc": round(float(roc_auc_score(y, g.chance)), 3), "dias": len(d),
                        "de": str(d.index.min().date()), "ate": str(d.index.max().date())}
        # faixa 80%: quanto a previsão errou quando previa valores parecidos
        b = {}
        for nome, x, q in (("hora", s, 6), ("dia", d, 3)):
            grupo = pd.qcut(x.modelo, q, duplicates="drop")
            e = (x.real - x.modelo).groupby(grupo, observed=True).quantile([0.1, 0.9]).unstack()
            b[nome] = [[round(float(i.right), 2), round(float(l), 2), round(float(h), 2)] for i, (l, h) in zip(e.index, e.values)]
        bandas[int(hz)] = b
    return hist, met, bandas


def analise(usinas, met):
    """Números históricos do site, calculados direto dos dados oficiais do ONS."""
    c = dados.cortes("2022-01-01", pd.Timestamp.now())
    c["gwh"], c["gwh_pot"] = c.corte / 2000, c.potencial / 2000
    rn = c[c.id_estado == "RN"].copy()
    rn["mes"], ano = rn.din_instante.dt.to_period("M").astype(str), rn.din_instante.dt.year.max()
    m = rn.groupby("mes")[["gwh", "gwh_pot"]].sum()
    raz = rn[rn.corte > 0].pivot_table(index="mes", columns="cod_razaorestricao", values="gwh", aggfunc="sum").reindex(m.index).fillna(0)
    a = rn[rn.din_instante.dt.year == ano]
    calor = a.groupby([a.din_instante.dt.month, a.din_instante.dt.hour])[["gwh", "gwh_pot"]].sum()
    calor = (100 * calor.gwh / calor.gwh_pot).unstack()
    sem = a.groupby(a.din_instante.dt.dayofweek)[["gwh", "gwh_pot"]].sum()
    uf = c[c.din_instante.dt.year == ano].groupby("id_estado")[["gwh", "gwh_pot"]].sum().sort_values("gwh", ascending=False)
    txt = a.dsc_restricao.fillna("").str.upper()
    causa = np.select([txt.str.contains("FREQU"), txt.str.contains("AÇU III")], ["frequencia", "acu"], "outras")
    pu = a.groupby("id_ons")[["gwh", "gwh_pot"]].sum()
    saida = {"ano": int(ano), "ate": str(rn.din_instante.max().date()), "meses": list(m.index), "corte": m.gwh.round(1).tolist(),
             "potencial": m.gwh_pot.round(1).tolist(), "razoes": {k: raz[k].round(1).tolist() for k in raz},
             "calor": {int(k): [round(float(x), 1) for x in v] for k, v in zip(calor.index, calor.values)},
             "semana": (100 * sem.gwh / sem.gwh_pot).round(1).tolist(),
             "estados": [[k, round(float(x.gwh), 1), round(float(x.gwh_pot), 1)] for k, x in uf.iterrows()],
             "causas": {k: round(float(v), 1) for k, v in a.groupby(causa).gwh.sum().items()},
             "usinas": {k: [round(float(x.gwh), 1), round(float(x.gwh_pot), 1)] for k, x in pu.iterrows()}, "metricas": met}
    Path("site/data/analise.json").write_text(json.dumps(saida, ensure_ascii=False))


def main():
    usinas = pd.read_csv("modelos/usinas.csv")
    cap = usinas.cap.values
    tabela(usinas)
    hist, met, bandas = avaliar(cap)
    print(json.dumps(met, indent=1))
    hist.round(3).to_csv("modelos/historico.csv", index=False)
    Path("modelos/bandas.json").write_text(json.dumps(bandas))
    f = pd.read_parquet(TAB)
    for nome, m in modelo.treinar(f, f.tgt.max() + pd.Timedelta(days=1)).items():
        m.save_model(f"modelos/{nome}.txt")
    analise(usinas, met)


if __name__ == "__main__":
    main()
