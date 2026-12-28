"""Testes rápidos, sem internet: usam dados sintéticos."""
import numpy as np
import pandas as pd
import pytest

from previsao import atributos, bateria, explicar, modelo, registro
from previsao.prever import banda

RODADA = pd.Timestamp("2026-03-10")


@pytest.fixture
def entrada():
    sorteio = np.random.default_rng(1)
    usinas = pd.DataFrame({"id": ["A", "B"], "cap": [100.0, 200.0], "lat": [-5.2, -6.1], "lon": [-36.0, -36.5]})
    horas = pd.date_range(RODADA - pd.Timedelta(days=40), RODADA + pd.Timedelta(days=1, hours=23), freq="h")
    cortes = pd.concat([pd.DataFrame({"t": horas, "id_ons": u, "corte": sorteio.uniform(0, 30, len(horas)),
                                      "potencial": sorteio.uniform(30, 90, len(horas))}) for u in usinas.id])
    balanco = pd.concat([pd.DataFrame({"din_instante": horas, "id_subsistema": s, "val_gersolar": sorteio.uniform(size=len(horas)),
                                       "val_gereolica": 1.0, "val_carga": sorteio.uniform(size=len(horas)), "val_intercambio": 0.0})
                         for s in ("NE", "SIN")])
    dias = pd.DatetimeIndex([RODADA - pd.Timedelta(days=1), RODADA])
    campo = sorteio.normal(6, 2, (2, 17, 2, 57, 49)).astype("float32")
    return cortes, balanco, dias, campo, usinas


def test_modelo_nao_ve_o_futuro(entrada):
    """Mudar o que acontece a partir do dia da rodada não pode mudar nenhuma coluna de entrada."""
    cortes, balanco, dias, campo, usinas = entrada
    antes = atributos.montar(cortes, balanco, dias, campo, usinas)
    cortes, balanco = cortes.copy(), balanco.copy()
    cortes.loc[cortes.t >= RODADA, ["corte", "potencial"]] = 999.0
    balanco.loc[balanco.din_instante >= RODADA, ["val_gersolar", "val_carga"]] = 999.0
    depois = atributos.montar(cortes, balanco, dias, campo, usinas)
    da_rodada = lambda f: f[f.tgt - pd.to_timedelta(f.hz, unit="D") == RODADA].reset_index(drop=True)
    a, d = da_rodada(antes), da_rodada(depois)
    entradas = [c for c in a if c not in atributos.FORA]
    assert len(a) == 2 * 24 * 2
    pd.testing.assert_frame_equal(a[entradas], d[entradas])
    assert not np.allclose(a.y_corte, d.y_corte)  # a resposta, sim, mudou


def test_ajuste_de_nivel_so_usa_dias_conhecidos():
    dias = pd.date_range("2026-01-01", "2026-03-20")
    hist = pd.DataFrame({"tgt": dias, "hz": 1, "prev_corte": 10.0, "real_corte": np.where(dias >= RODADA, 1000.0, 12.0)})
    assert modelo.fator(hist, RODADA, 1, "corte") == pytest.approx(1.2)


def test_corte_nunca_passa_do_potencial():
    r = pd.DataFrame({"tgt": RODADA, "hz": 0, "potencial": [0.5, 0.2], "corte": [0.45, 0.2]})
    dias = pd.date_range(end=RODADA - pd.Timedelta(days=1), periods=28)
    hist = pd.DataFrame({"tgt": dias, "hz": 0, "prev_corte": 10.0, "real_corte": 16.0, "prev_pot": 10.0, "real_pot": 10.0})
    c = modelo.calibrar(r, hist)
    assert (c.corte <= c.potencial).all()


@pytest.mark.parametrize("dia, esperado", [("2026-12-25", 1), ("2026-02-17", 1), ("2026-04-03", 1), ("2026-06-04", 1), ("2026-12-28", 0)])
def test_feriados(dia, esperado):
    assert atributos.feriado(pd.Timestamp(dia)) == esperado


def test_faixa_nao_fica_negativa_e_cobre_valores_altos():
    tabela = [[100, -80, 50], [500, -200, 300]]
    assert banda(tabela, 30) == (0.0, 80)
    assert banda(tabela, 9000) == (8800, 9300)


def previsao_do_dia(data, corte):
    return {"data": data, "corte": [[corte * 1000]], "pot": [[90000.0]], "faixa_dia": [corte - 5, corte + 5]}


def test_registro_nao_reescreve_previsao_publicada():
    """A segunda rodada do dia não troca o número que já foi ao ar, e o real entra só quando o ONS publica."""
    real = pd.Series([10.0, 20.0], pd.to_datetime(["2026-03-08", "2026-03-09"]))
    amanha = lambda corte, hora: registro.linhas([previsao_do_dia("2026-03-11", corte)], RODADA + pd.Timedelta(hours=hora), real)
    r = registro.atualizar(amanha(30.0, 13), amanha(50.0, 17), real)
    assert r[["corte", "publicado", "antecedencia"]].values.tolist() == [[30.0, "2026-03-10 13:00", 1]]
    assert r.real.isna().all() and r.ultimo_dia[0] == 20 and r.media7[0] == 15
    real[pd.Timestamp("2026-03-11")] = 33.0
    depois = registro.atualizar(r, r.iloc[:0], real)
    assert depois.real[0] == 33.0 and depois.corte[0] == 30.0


def test_registro_ignora_dia_que_ja_acabou():
    real = pd.Series([10.0], pd.to_datetime(["2026-03-08"]))
    dias = [previsao_do_dia("2026-03-09", 20.0), previsao_do_dia("2026-03-10", 25.0)]
    r = registro.linhas(dias, RODADA + pd.Timedelta(hours=9), real)
    assert r[["data", "antecedencia"]].values.tolist() == [["2026-03-10", 0]]


def test_bateria_guarda_perde_e_devolve():
    """100 MWh, 25 MW: enche em 4 h de corte, devolve 85 MWh nas horas livres e ignora o corte depois de cheia."""
    corte, potencial = [50] * 6 + [0] * 6, [100] * 12
    guardada, entregue, receita = bateria.simular(corte, potencial, [10] * 6 + [200] * 6, 100)
    assert guardada == 100
    assert entregue == pytest.approx(85)
    assert receita == pytest.approx(85 * 200)


def test_bateria_nao_devolve_durante_o_corte():
    assert bateria.simular([50] * 48, [100] * 48, [200] * 48, 100)[1:] == (0, 0)
    assert bateria.simular([5] * 48, [100] * 48, [200] * 48, 100, limite=0.10)[0] == 0  # abaixo do limite não carrega


def test_explicacao_soma_o_corte_publicado(entrada):
    """Toda entrada do modelo tem um fator, e as partes somam exatamente o corte que vai para o site."""
    f = atributos.montar(*entrada)
    colunas = [c for c in f if c not in atributos.FORA]
    sorteio = np.random.default_rng(2)
    contrib, u, cap = sorteio.normal(size=(len(f), len(colunas) + 1)), f.u.values, np.array([100.0, 200.0])
    corte = sorteio.uniform(0, 50, len(f))
    partes = explicar.por_usina(contrib, colunas, corte, u, cap)
    assert partes.shape == (2, len(explicar.FATORES) + 2)
    assert partes.sum(1) == pytest.approx([corte[u == i].sum() for i in (0, 1)])
    assert explicar.grupo("u") != explicar.grupo("wu")
