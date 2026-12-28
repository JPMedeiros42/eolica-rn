"""Baixa os dados públicos: cortes e balanço (ONS) e vento previsto (NOAA GFS)."""
import io
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import pandas as pd
import requests

ONS = "https://ons-aws-prod-opendata.s3.amazonaws.com/dataset/"
GFS = "https://noaa-gfs-bdp-pds.s3.amazonaws.com"
CACHE = Path("cache")
PASSOS = list(range(3, 52, 3))  # f003 = 00h de Brasília do dia da rodada; f051 = 00h de dois dias depois
sessao = requests.Session()


def baixar(url, cabecalho=None, tentativas=5):
    """GET com novas tentativas. Devolve None se o arquivo não existe (404)."""
    for i in range(tentativas):
        try:
            r = sessao.get(url, headers=cabecalho or {}, timeout=180)
            if r.status_code in (200, 206):
                return r.content
            if r.status_code == 404:
                return None
        except requests.RequestException:
            pass
        time.sleep(1 + 2 * i)
    raise RuntimeError(f"Falhou após {tentativas} tentativas: {url}")


# ---------------------------------------------------------------- ONS
COLUNAS = ["id_estado", "nom_usina", "id_ons", "din_instante", "val_geracao", "cod_razaorestricao",
           "dsc_restricao", "val_geracaonaorealizadaapurada"]


def cortes(inicio, fim):
    """Cortes de geração eólica (constrained-off), de 30 em 30 min, Brasil todo."""
    partes = []
    for m in pd.period_range(inicio, fim, freq="M"):
        b = baixar(f"{ONS}restricao_coff_eolica_tm/RESTRICAO_COFF_EOLICA_{m.year}_{m.month:02d}.parquet")
        if b is not None:
            partes.append(pd.read_parquet(io.BytesIO(b), columns=COLUNAS))
    d = pd.concat(partes, ignore_index=True)
    # corte = geração não realizada apurada pelo ONS; potencial = o que teria sido gerado sem corte
    d["corte"] = pd.to_numeric(d.val_geracaonaorealizadaapurada).fillna(0).clip(lower=0).astype("float32")
    d["potencial"] = pd.to_numeric(d.val_geracao).fillna(0).clip(lower=0).astype("float32") + d.corte
    d["t"] = d.din_instante.dt.floor("h")
    return d


def balanco(inicio, fim):
    """Balanço horário por subsistema: carga, solar, eólica e intercâmbio."""
    partes = []
    for ano in range(pd.Timestamp(inicio).year, pd.Timestamp(fim).year + 1):
        b = baixar(f"{ONS}balanco_energia_subsistema_ho/BALANCO_ENERGIA_SUBSISTEMA_{ano}.parquet")
        if b is not None:
            partes.append(pd.read_parquet(io.BytesIO(b)))
    d = pd.concat(partes, ignore_index=True)
    d["id_subsistema"] = d.id_subsistema.str.strip()
    return d


# ---------------------------------------------------------------- NOAA GFS (vento previsto a 100 m)
def _decodificar(mensagem):
    import eccodes as ec
    g = ec.codes_new_from_message(mensagem)
    v = ec.codes_get_values(g).reshape(721, 1440)
    ec.codes_release(g)
    return v[368:425, 1256:1305]  # recorte do Nordeste: lat -2 a -16, lon -46 a -34 (0,25 grau)


def _passo(dia, f):
    """Baixa só as duas mensagens de vento (u e v a 100 m), não o arquivo de 500 MB."""
    url = f"{GFS}/gfs.{dia}/00/atmos/gfs.t00z.pgrb2.0p25.f{f:03d}"
    indice = baixar(url + ".idx")
    if indice is None:
        return None
    linhas = indice.decode().splitlines()
    i = next(k for k, l in enumerate(linhas) if ":UGRD:100 m above ground:" in l)
    assert ":VGRD:100 m above ground:" in linhas[i + 1]
    a, b, c = (int(linhas[k].split(":")[1]) for k in (i, i + 1, i + 2))
    bruto = baixar(url, {"Range": f"bytes={a}-{c - 1}"})
    return np.stack([_decodificar(bruto[: b - a]), _decodificar(bruto[b - a:])])


def vento(dias):
    """Matriz (dia, passo, u/v, lat, lon) com a rodada das 00h UTC de cada dia. Pula dias incompletos."""
    CACHE.mkdir(exist_ok=True)
    bons, campos = [], []
    for dia in dias:
        nome = pd.Timestamp(dia).strftime("%Y%m%d")
        arq = CACHE / f"gfs_{nome}.npy"
        if not arq.exists():
            with ThreadPoolExecutor(8) as ex:
                p = list(ex.map(lambda f: _passo(nome, f), PASSOS))
            if any(x is None for x in p):
                print("GFS incompleto em", nome)
                continue
            np.save(arq, np.stack(p).astype("float16"))
        bons.append(pd.Timestamp(dia))
        campos.append(np.load(arq))
    return pd.DatetimeIndex(bons), np.stack(campos).astype("float32")
