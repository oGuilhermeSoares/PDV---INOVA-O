import { describe, expect, test, vi } from "vitest";

import { criarAcaoDeInterruptor } from "@/lib/aviso-automatico/preferencia";
import { verificarNovidades } from "@/lib/aviso-automatico/verificar-novidades";
import {
  L,
  MINUTO,
  T0,
  criarCenarioDeAviso,
  mudancaDeArquivo,
} from "@/testes/aviso-automatico-em-memoria";

async function montar(
  destino: "associado" | "equipe" | "desligado" = "equipe",
) {
  const c = await criarCenarioDeAviso();
  const log = vi.fn();
  const rodar = () =>
    verificarNovidades({
      detector: c.detector,
      repositorio: c.repositorio,
      preferencias: c.preferencias,
      leitor: c.leitor,
      pastas: c.pastas,
      visibilidade: c.visibilidade,
      enviador: c.enviador,
      registro: c.registro,
      destino,
      regra: { silencioMs: 60 * MINUTO, esperaMaximaMs: 480 * MINUTO },
      agora: c.relogio.agora,
      log,
    });
  /** O Graph passa a devolver estas fotos no link atual, e o cursor anda. */
  const chegam = (de: string, para: string, ids: string[]) =>
    c.detector.definir(de, {
      itens: ids.map((id) =>
        mudancaDeArquivo(id, { criadoEm: c.relogio.agora() }),
      ),
      proximoLink: para,
      completo: true,
    });
  return { ...c, log, rodar, chegam };
}

describe("verificarNovidades: o aviso automático de ponta a ponta", () => {
  test("10 fotos em 3 execuções (4+3+3) e uma 61 min depois: um e-mail com 10 arquivos", async () => {
    const c = await montar();

    c.chegam(L("t0"), L("t1"), ["a1", "a2", "a3", "a4"]);
    expect(await c.rodar()).toMatchObject({ novos: 4, lotesEnviados: 0 });

    c.relogio.avancar(15 * MINUTO);
    c.chegam(L("t1"), L("t2"), ["b1", "b2", "b3"]);
    expect(await c.rodar()).toMatchObject({ novos: 3, lotesEnviados: 0 });

    c.relogio.avancar(15 * MINUTO);
    c.chegam(L("t2"), L("t3"), ["c1", "c2", "c3"]);
    expect(await c.rodar()).toMatchObject({ novos: 3, lotesEnviados: 0 });
    expect(c.enviador.enviados).toHaveLength(0);

    // Silêncio de 60 minutos desde a última novidade (T0 + 30).
    c.relogio.avancar(60 * MINUTO);
    expect(await c.rodar()).toEqual({
      novos: 0,
      lotesEnviados: 1,
      lotesDescartados: 0,
      lotesIncertos: 0,
      falhas: 0,
    });

    expect(c.enviador.enviados).toHaveLength(1);
    const { aviso, destino } = c.enviador.enviados[0];
    expect(destino).toBe("equipe");
    expect(aviso.lojas).toHaveLength(1);
    expect(aviso.lojas[0].arquivos).toBe(10);
    expect(aviso.primeiroEm).toEqual(T0);
    expect(aviso.ultimoEm).toEqual(new Date(T0.getTime() + 30 * MINUTO));

    // Mais execuções não reenviam.
    c.relogio.avancar(15 * MINUTO);
    await c.rodar();
    expect(c.enviador.enviados).toHaveLength(1);
  });

  test("a novidade reinicia a contagem dos 60 minutos", async () => {
    const c = await montar();
    c.chegam(L("t0"), L("t1"), ["a"]);
    await c.rodar();
    c.relogio.avancar(45 * MINUTO);
    c.chegam(L("t1"), L("t2"), ["b"]);
    await c.rodar();

    // 60 min depois do primeiro arquivo, mas só 15 depois do segundo.
    c.relogio.avancar(15 * MINUTO);
    await c.rodar();
    expect(c.enviador.enviados).toHaveLength(0);

    c.relogio.avancar(45 * MINUTO);
    await c.rodar();
    expect(c.enviador.enviados).toHaveLength(1);
    expect(c.enviador.enviados[0].aviso.lojas[0].arquivos).toBe(2);
  });

  test("equipe desligou o aviso do associado: nada é enviado", async () => {
    const c = await montar();
    await c.preferencias.gravar("assoc-1", false, "admin-1", T0);
    c.chegam(L("t0"), L("t1"), ["a", "b"]);
    await c.rodar();
    c.relogio.avancar(120 * MINUTO);
    await c.rodar();
    expect(c.repositorio.lotes).toEqual([]);
    expect(c.enviador.enviados).toHaveLength(0);
  });

  test("desligar com o lote aberto descarta no fechamento; religar só vale para os novos", async () => {
    const c = await montar();
    c.chegam(L("t0"), L("t1"), ["a"]);
    await c.rodar();
    await c.preferencias.gravar("assoc-1", false, "admin-1", c.relogio.agora());

    c.relogio.avancar(60 * MINUTO);
    const r = await c.rodar();
    expect(r.lotesDescartados).toBe(1);
    expect(c.enviador.enviados).toHaveLength(0);

    await c.preferencias.gravar("assoc-1", true, "admin-1", c.relogio.agora());
    c.chegam(L("t1"), L("t2"), ["b"]);
    await c.rodar();
    c.relogio.avancar(60 * MINUTO);
    await c.rodar();
    expect(c.enviador.enviados).toHaveLength(1);
    expect(c.enviador.enviados[0].aviso.lojas[0].nomesDeArquivos).toEqual([
      "b.jpg",
    ]);
  });

  test("destino desligado: nem lê o drive", async () => {
    const c = await montar("desligado");
    c.chegam(L("t0"), L("t1"), ["a"]);
    expect(await c.rodar()).toEqual({
      novos: 0,
      lotesEnviados: 0,
      lotesDescartados: 0,
      lotesIncertos: 0,
      falhas: 0,
    });
    expect(c.detector.chamadas).toEqual([]);
  });

  test("duas execuções ao mesmo tempo: um e-mail só", async () => {
    const c = await montar();
    c.chegam(L("t0"), L("t1"), ["a", "b", "c"]);
    await Promise.all([c.rodar(), c.rodar()]);
    expect(c.repositorio.lotes).toHaveLength(1);
    expect(c.repositorio.lotes[0].arquivos).toHaveLength(3);

    c.relogio.avancar(60 * MINUTO);
    await Promise.all([c.rodar(), c.rodar()]);
    expect(c.enviador.enviados).toHaveLength(1);
  });

  test("a resposta e o log não levam nome de arquivo, e-mail nem link", async () => {
    const c = await montar();
    c.enviador.falharSempre = true;
    c.chegam(L("t0"), L("t1"), ["a"]);
    await c.rodar();
    c.relogio.avancar(60 * MINUTO);
    const r = await c.rodar();
    const texto = JSON.stringify([r, c.log.mock.calls]);
    expect(texto).not.toContain("a.jpg");
    expect(texto).not.toContain("contato@exemplo.com");
    expect(texto).not.toContain("t1");
  });
});

describe("verificarNovidades: orçamento por fase", () => {
  test("detecção que consome todo o prazo não impede o envio de um lote vencido", async () => {
    const c = await montar();
    c.chegam(L("t0"), L("t1"), ["a"]);
    await c.rodar();
    c.relogio.avancar(60 * MINUTO);

    // Agora o Graph fica lento: cada chamada leva 60 s.
    const leitura = c.detector.buscarMudancas.bind(c.detector);
    c.detector.buscarMudancas = async (...args) => {
      const pagina = await leitura(...args);
      c.relogio.avancar(60_000);
      return pagina;
    };

    const r = await c.rodar();

    expect(r.lotesEnviados).toBe(1);
    expect(c.enviador.enviados).toHaveLength(1);
  });

  test("o envio vem antes da detecção", async () => {
    const c = await montar();
    c.chegam(L("t0"), L("t1"), ["a"]);
    await c.rodar();
    c.relogio.avancar(60 * MINUTO);
    const ordem: string[] = [];
    const leitura = c.detector.buscarMudancas.bind(c.detector);
    c.detector.buscarMudancas = async (...args) => {
      ordem.push("detectar");
      return leitura(...args);
    };
    const antes = c.enviador.avisarEquipe.bind(c.enviador);
    c.enviador.avisarEquipe = async (a) => {
      ordem.push("enviar");
      return antes(a);
    };
    await c.rodar();
    expect(ordem).toEqual(["enviar", "detectar"]);
  });
});

describe("verificarNovidades: o interruptor de ponta a ponta (critério 2)", () => {
  test("desligar pela ação não cria lote nem e-mail; religar faz o arquivo novo gerar lote", async () => {
    const c = await montar();
    const acao = criarAcaoDeInterruptor({
      sessao: { ler: async () => ({ adminId: "admin-1", nome: "Camila" }) },
      preferencias: c.preferencias, // o MESMO que a detecção lê
      agora: c.relogio.agora,
      log: vi.fn(),
    });

    expect(await acao("assoc-1", false)).toMatchObject({ ok: true });
    c.relogio.avancar(5 * MINUTO);
    c.chegam(L("t0"), L("t1"), ["a", "b"]);
    await c.rodar();
    c.relogio.avancar(120 * MINUTO);
    await c.rodar();
    expect(c.repositorio.lotes).toEqual([]);
    expect(c.enviador.enviados).toHaveLength(0);

    c.relogio.avancar(1 * MINUTO);
    expect(await acao("assoc-1", true)).toMatchObject({ ok: true });
    c.relogio.avancar(1 * MINUTO);
    c.chegam(L("t1"), L("t2"), ["c"]);
    await c.rodar();
    expect(c.repositorio.lotes).toHaveLength(1);
    expect(c.repositorio.lotes[0].arquivos.map((a) => a.itemId)).toEqual(["c"]);

    c.relogio.avancar(60 * MINUTO);
    await c.rodar();
    expect(c.enviador.enviados).toHaveLength(1);
  });
});
