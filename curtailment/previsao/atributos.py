"""Monta a tabela do modelo: uma linha por usina e hora, só com o que se sabe na hora de prever."""
import warnings

import numpy as np
import pandas as pd

# Pontos do Nordeste que ajudam a explicar o excesso de energia na região
REGIOES = {"ba_s": (-14.1, -42.6), "ba_n": (-10.6, -40.6), "pi": (-8.2, -41.2),
           "ce": (-3.1, -39.9), "pb": (-7.0, -36.7), "pe": (-8.9, -36.6)}
FORA = ("tgt", "y_pot", "y_corte")  # colunas que não entram no modelo


def pascoa(ano):
    a, b, c = ano % 19, ano // 100, ano % 100
    h = (19 * a + b - b // 4 - (b - (b + 8) // 25 + 1) // 3 + 15) % 30
    l = (32 + 2 * (b % 4) + 2 * (c // 4) - h - c % 4) % 7
    m = (a + 11 * h + 22 * l) // 451
    return pd.Timestamp(ano, (h + l - 7 * m + 114) // 31, (h + l - 7 * m + 114) % 31 + 1)


def feriado(dia):
    fixos = {(1, 1), (4, 21), (5, 1), (9, 7), (10, 12), (11, 2), (11, 15), (11, 20), (12, 24), (12, 25), (12, 31)}
    return int((dia.month, dia.day) in fixos or (dia - pascoa(dia.year)).days in (-48, -47, -2, 60))


def interpolar(campo, lat, lon):
    y, x = (-2 - lat) / 0.25, (lon + 46) / 0.25
    i, j = int(y), int(x)
    a, b = y - i, x - j
    return ((1 - a) * ((1 - b) * campo[..., i, j] + b * campo[..., i, j + 1])
            + a * ((1 - b) * campo[..., i + 1, j] + b * campo[..., i + 1, j + 1]))


def de_hora_em_hora(x):
    """Passos de 3 h viram 48 horas locais (hoje e amanhã)."""
    s = np.arange(48) / 3
    k = s.astype(int)
    p = (s - k)[None, :, None]
    return x[:, k] * (1 - p) + x[:, np.minimum(k + 1, 16)] * p


def montar(cortes, balanco, dias_vento, campo, usinas, horizontes=(0, 1)):
    """horizonte 0 = o próprio dia; 1 = o dia seguinte. O ONS é conhecido só até a véspera da rodada."""
    warnings.filterwarnings("ignore", message="Mean of empty slice")
    ids, cap = list(usinas.id), usinas.cap.values
    n = len(ids)
    T = pd.date_range(cortes.t.min().normalize(), cortes.t.max().normalize() + pd.Timedelta(days=2, hours=23), freq="h")
    dias = {d: i for i, d in enumerate(T[::24])}
    cubo = lambda df: df.values.astype("float32").reshape(len(T) // 24, 24, -1)

    rn = cortes[cortes.id_ons.isin(ids)].groupby(["t", "id_ons"])[["potencial", "corte"]].mean()
    pot = cubo(rn.potencial.unstack().reindex(index=T, columns=ids) / cap)
    cor = cubo(rn.corte.unstack().reindex(index=T, columns=ids) / cap)
    estado = np.nansum(cor * cap, 2) / np.maximum(np.nansum(pot * cap, 2), 1)
    estado[np.isnan(pot).all(2)] = np.nan
    br = cortes.groupby("t")[["potencial", "corte"]].sum()
    brasil = cubo((br.corte / br.potencial).reindex(T).to_frame())[..., 0]
    colunas = ["val_gersolar", "val_gereolica", "val_carga", "val_intercambio"]
    sub = lambda s: balanco[balanco.id_subsistema == s].drop_duplicates("din_instante").set_index("din_instante").reindex(T)
    ne, sin = cubo(sub("NE")[colunas]), cubo(sub("SIN")[["val_carga"]])[..., 0]

    uv = np.stack([de_hora_em_hora(interpolar(campo, a, o)) for a, o in zip(usinas.lat, usinas.lon)], 1)
    vel = np.hypot(uv[..., 0], uv[..., 1])  # (dia, usina, 48 h)
    fora = {k: np.hypot(*np.moveaxis(de_hora_em_hora(interpolar(campo, *v)), -1, 0)) for k, v in REGIOES.items()}
    geral = lambda x: np.repeat(np.asarray(x), n)       # um valor por hora, igual para todas as usinas
    usina = lambda x: np.asarray(x).reshape(-1)         # um valor por hora e usina
    media = lambda x: np.nanmean(x, 0)
    saida = []
    for hz in horizontes:
        for g, rodada in enumerate(dias_vento):
            alvo = rodada + pd.Timedelta(days=hz)
            i, u = dias.get(alvo), dias.get(rodada)
            if i is None or u is None or u < 30:
                continue
            u -= 1  # último dia com dado do ONS
            h = np.arange(hz * 24, hz * 24 + 24)
            v = vel[g].T
            ant = vel[g - 1][:, :24].T if g and (rodada - dias_vento[g - 1]).days == 1 else np.full((24, n), np.nan)
            o = {"tgt": np.repeat(alvo, 24 * n), "hora": np.repeat(np.arange(24), n), "u": np.tile(np.arange(n), 24),
                 "ws": usina(v[h]), "ws_a": usina(v[np.maximum(h - 2, 0)]), "ws_d": usina(v[np.minimum(h + 2, 47)]),
                 "wu": usina(uv[g][:, h, 0].T), "wv": usina(uv[g][:, h, 1].T),
                 "ws_rn": geral((v[h] * cap).sum(1) / cap.sum())}
            for k in REGIOES:
                o["ws_" + k] = geral(fora[k][g, h])
            o |= {"ws_L": usina(ant), "ws_rn_L": geral((ant * cap).sum(1) / cap.sum()),
                  "p_L": usina(pot[u]), "k_L": usina(cor[u]), "k_L2": usina(cor[u - 1]),
                  "p_7": usina(media(pot[u - 6:u + 1])), "k_7": usina(media(cor[u - 6:u + 1])),
                  "k_28": usina(media(cor[u - 27:u + 1])), "k_sem": usina(cor[i - 7]), "kd_L": np.tile(media(cor[u]), 24),
                  "st_L": geral(estado[u]), "st_7": geral(media(estado[u - 6:u + 1])), "st_sem": geral(estado[i - 7]),
                  "br_L": geral(brasil[u]), "br_7": geral(media(brasil[u - 6:u + 1]))}
            for j, k in enumerate(["sol", "eol", "carga", "inter"]):
                o[k + "_7"] = geral(media(ne[u - 7:u, :, j]))
            o |= {"csem": geral(sin[i - 7]), "c_7": geral(media(sin[u - 7:u]))}
            for k, x in {"dow": alvo.dayofweek, "fer": feriado(alvo), "doy": alvo.dayofyear, "hz": hz}.items():
                o[k] = np.full(24 * n, x)
            o |= {"y_pot": usina(pot[i]), "y_corte": usina(cor[i])}
            saida.append(pd.DataFrame(o))
    f = pd.concat(saida, ignore_index=True)
    reais = f.select_dtypes("float64").columns
    f[reais] = f[reais].astype("float32")
    return f
