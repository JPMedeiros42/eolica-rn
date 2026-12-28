"""Rotina diária (menos de 1 min): baixa os últimos dados e grava a previsão de hoje e amanhã para o site."""
import json
from pathlib import Path

import lightgbm as lgb
import numpy as np
import pandas as pd

from . import atributos, dados, explicar, modelo, registro


def banda(tab, v):
    for limite, lo, hi in tab:
        if v <= limite:
            break
    return max(0.0, v + lo), v + hi


def main():
    usinas = pd.read_csv("modelos/usinas.csv")
    cap = usinas.cap.values
    agora = pd.Timestamp.now("America/Fortaleza").tz_localize(None)
    ini = agora.normalize() - pd.Timedelta(days=50)
    c = dados.cortes(ini, agora)
    ultimo = c.t.max().normalize()
    rodada = min(agora.normalize(), ultimo + pd.Timedelta(days=1))  # se o ONS atrasar, a previsão começa antes
    dias, campo = dados.vento(pd.date_range(rodada - pd.Timedelta(days=8), rodada))
    if dias[-1] != rodada:
        raise SystemExit(f"Sem vento previsto para {rodada.date()}; mantendo a previsão anterior.")
    f = atributos.montar(c, dados.balanco(ini, agora), dias, campo, usinas)
    modelos = {k: lgb.Booster(model_file=f"modelos/{k}.txt") for k in ("potencial", "corte", "chance")}
    f = f[f.tgt - pd.to_timedelta(f.hz, unit="D") == rodada]
    r = modelo.prever(modelos, f)
    colunas = modelos["corte"].feature_name()
    contrib = pd.DataFrame(modelos["corte"].predict(f[colunas], pred_contrib=True), index=f.index)

    # histórico: guarda a previsão bruta e completa com o que de fato aconteceu
    hist = pd.read_csv("modelos/historico.csv", parse_dates=["tgt"])
    novo = modelo.por_dia(r, cap)
    hist = pd.concat([hist, novo]).drop_duplicates(["tgt", "hz"], keep="last").sort_values(["hz", "tgt"])
    rn = c[c.id_ons.isin(usinas.id) & (c.t.dt.normalize() < rodada)]
    real = rn.groupby(rn.t.dt.normalize())[["corte", "potencial"]].sum() / 2000
    for col, q in (("real_corte", "corte"), ("real_pot", "potencial")):
        hist[col] = hist[col].fillna(hist.tgt.map(real[q]))
    hist.round(3).to_csv("modelos/historico.csv", index=False)
    r = modelo.calibrar(r, hist)

    bandas = json.loads(Path("modelos/bandas.json").read_text())
    dias_saida = []
    for hz, g in r.groupby("hz"):
        g = g.sort_values(["u", "hora"])
        mw = lambda k: (g[k].values.reshape(len(cap), 24) * cap[:, None])
        pot, cor, ch = mw("potencial"), mw("corte"), g.chance.values.reshape(len(cap), 24)
        porque = explicar.por_usina(contrib.loc[g.index].values, colunas, g.corte.values * cap[g.u.values], g.u.values, cap)
        faixa = [banda(bandas[str(hz)]["hora"], v) for v in cor.sum(0)]
        faixa = [(lo, min(hi, p)) for (lo, hi), p in zip(faixa, pot.sum(0))]
        dias_saida.append({"data": str(g.tgt.iloc[0].date()), "hz": int(hz), "pot": pot.round(1).tolist(), "corte": cor.round(1).tolist(),
                           "chance": ch.round(2).tolist(), "porque": porque.round(1).tolist(), "faixa": np.round(faixa, 0).tolist(),
                           "faixa_dia": [round(x, 1) for x in banda(bandas[str(hz)]["dia"], cor.sum() / 1000)]})
    # vento para as partículas do mapa: grade de 0,25 grau, de 3 em 3 h
    i0, i1, j0, j1 = 10, 22, 28, 46  # lat -4,5 a -7,25; lon -39 a -34,75
    v = campo[-1][:16, :, i0:i1, j0:j1]
    saida = {"gerado": agora.strftime("%Y-%m-%d %H:%M"), "ons_ate": str(ultimo.date()), "rodada": str(rodada.date()), "dias": dias_saida,
             "fatores": [nome for nome, _ in explicar.FATORES],
             "usinas": [{"id": u.id, "nome": u.nome.replace("Conj. ", ""), "cap": u.cap, "lat": round(u.lat, 4), "lon": round(u.lon, 4),
                         "uf": u.uf, "sub": u.sub} for u in usinas.itertuples()],
             "vento": {"lat0": -2 - i0 * 0.25, "lon0": -46 + j0 * 0.25, "passo": 0.25, "ny": i1 - i0, "nx": j1 - j0,
                       "u": np.round(v[:, 0], 1).reshape(16, -1).tolist(), "v": np.round(v[:, 1], 1).reshape(16, -1).tolist()}}
    Path("site/data/previsao.json").write_text(json.dumps(saida, ensure_ascii=False, separators=(",", ":")))

    linhas = []
    for (hz, tgt), g in hist.groupby(["hz", "tgt"]):
        ro = tgt - pd.Timedelta(days=int(hz))
        k, p = (g[f"prev_{q}"].iloc[0] * modelo.fator(hist, ro, hz, q) for q in ("corte", "pot"))
        linhas.append([str(tgt.date()), int(hz), round(min(k, p), 1), None if g.real_corte.isna().iloc[0] else round(g.real_corte.iloc[0], 1)])
    Path("site/data/historico.json").write_text(json.dumps(linhas))
    registro.gravar(dias_saida, agora, real["corte"])
    for d in dias_saida:
        print(d["data"], "potencial", round(np.sum(d["pot"]) / 1000, 1), "GWh | corte", round(np.sum(d["corte"]) / 1000, 1), "GWh", d["faixa_dia"])


if __name__ == "__main__":
    main()
