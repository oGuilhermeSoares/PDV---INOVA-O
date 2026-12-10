import { describe, expect, test, vi } from "vitest";

import { criarAcaoDeInterruptor } from "@/lib/aviso-automatico/preferencia";
import {
  DependenciasNaoConfiguradas,
  type LeitorDeSessaoDoAdmin,
} from "@/lib/aviso-automatico/portas";
import {
  T0,
  criarPreferenciasEmMemoria,
} from "@/testes/aviso-automatico-em-memoria";

function montar(
  sessao: LeitorDeSessaoDoAdmin["ler"] = async () => ({
    adminId: "admin-7",
    nome: "Camila Couto",
  }),
) {
  const preferencias = criarPreferenciasEmMemoria();
  const log = vi.fn();
  const acao = criarAcaoDeInterruptor({
    sessao: { ler: sessao },
    preferencias,
    agora: () => T0,
    log,
  });
  return { preferencias, log, acao };
}

describe("ação do interruptor", () => {
  test("sem sessão: nega com 401 e não grava", async () => {
    const { acao, preferencias } = montar(async () => null);
    const r = await acao("assoc-1", false);
    expect(r).toMatchObject({ ok: false, status: 401 });
    expect(preferencias.mapa.size).toBe(0);
  });

  test("desliga: grava quem e quando, e devolve o novo estado", async () => {
    const { acao, preferencias } = montar();
    const r = await acao("assoc-1", false);
    expect(r).toEqual({
      ok: true,
      ligado: false,
      alteradoEm: T0.toISOString(),
      alteradoPor: "Camila Couto",
    });
    expect(await preferencias.ler("assoc-1")).toEqual({
      ligado: false,
      alteradoEm: T0,
      alteradoPor: "Camila Couto",
    });
  });

  test("religa", async () => {
    const { acao, preferencias } = montar();
    await acao("assoc-1", false);
    const r = await acao("assoc-1", true);
    expect(r).toMatchObject({ ok: true, ligado: true });
    expect((await preferencias.ler("assoc-1"))?.ligado).toBe(true);
  });

  test("dependências não configuradas: 503", async () => {
    const sem = montar(async () => {
      throw new DependenciasNaoConfiguradas();
    });
    expect(await sem.acao("assoc-1", true)).toMatchObject({
      ok: false,
      status: 503,
    });

    const preferencias = criarPreferenciasEmMemoria();
    preferencias.gravar = async () => {
      throw new DependenciasNaoConfiguradas();
    };
    const acao = criarAcaoDeInterruptor({
      sessao: { ler: async () => ({ adminId: "a", nome: "A" }) },
      preferencias,
      agora: () => T0,
      log: vi.fn(),
    });
    expect(await acao("assoc-1", true)).toMatchObject({
      ok: false,
      status: 503,
    });
  });

  test("falha ao gravar: 500, só o nome do erro no log", async () => {
    const { acao, preferencias, log } = montar();
    preferencias.gravar = async () => {
      throw new TypeError("senha=123 no banco");
    };
    const r = await acao("assoc-1", true);
    expect(r).toMatchObject({ ok: false, status: 500 });
    const linha = String(log.mock.calls[0][0]);
    expect(JSON.parse(linha)).toMatchObject({
      evento: "aviso-automatico-alterar-falhou",
      erro: "TypeError",
    });
    expect(linha).not.toContain("senha");
    expect(JSON.stringify(r)).not.toContain("senha");
  });

  test.each([
    ["", true],
    [123, true],
    ["assoc 1", true],
    ["assoc/1", true],
    ["a".repeat(65), true],
    ["../admin", true],
    ["assoc-1", "sim"],
    ["assoc-1", undefined],
  ])("entrada inválida (%j, %j): 400", async (id, ligado) => {
    const { acao, preferencias } = montar();
    const r = await acao(id as string, ligado as boolean);
    expect(r).toMatchObject({ ok: false, status: 400 });
    expect(preferencias.mapa.size).toBe(0);
  });

  test("o log da mudança não leva e-mail", async () => {
    const { acao, log } = montar();
    await acao("assoc-1", false);
    const linha = String(log.mock.calls[0][0]);
    expect(JSON.parse(linha)).toEqual({
      evento: "aviso-automatico-alterado",
      associadoId: "assoc-1",
      ligado: false,
      por: "admin-7",
      em: T0.toISOString(),
    });
  });
});

describe("ação do interruptor: associado e nome", () => {
  test("grava o nome de exibição de quem alterou, não o id", async () => {
    const { acao, preferencias } = montar();
    await acao("assoc-1", false);
    expect((await preferencias.ler("assoc-1"))?.alteradoPor).toBe(
      "Camila Couto",
    );
  });

  test("sessão sem nome: usa o id, nunca grava vazio", async () => {
    const { acao, preferencias } = montar(async () => ({
      adminId: "admin-7",
      nome: "  ",
    }));
    await acao("assoc-1", false);
    expect((await preferencias.ler("assoc-1"))?.alteradoPor).toBe("admin-7");
  });

  test("associado que não existe: 404, sem gravar", async () => {
    const preferencias = criarPreferenciasEmMemoria();
    const acao = criarAcaoDeInterruptor({
      sessao: { ler: async () => ({ adminId: "a", nome: "A" }) },
      preferencias,
      associados: { paraAviso: async () => null },
      agora: () => T0,
      log: vi.fn(),
    });
    expect(await acao("assoc-1", true)).toMatchObject({
      ok: false,
      status: 404,
    });
    expect(preferencias.mapa.size).toBe(0);
  });

  test("associado que existe: grava", async () => {
    const preferencias = criarPreferenciasEmMemoria();
    const acao = criarAcaoDeInterruptor({
      sessao: { ler: async () => ({ adminId: "a", nome: "A" }) },
      preferencias,
      associados: {
        paraAviso: async (id) => ({
          id,
          nome: "X",
          ativo: true,
          emails: [],
          lojas: [],
        }),
      },
      agora: () => T0,
      log: vi.fn(),
    });
    expect(await acao("assoc-1", true)).toMatchObject({ ok: true });
    expect(preferencias.mapa.size).toBe(1);
  });

  test("leitor de associados não configurado: 503, sem gravar", async () => {
    const preferencias = criarPreferenciasEmMemoria();
    const acao = criarAcaoDeInterruptor({
      sessao: { ler: async () => ({ adminId: "a", nome: "A" }) },
      preferencias,
      associados: {
        paraAviso: async () => {
          throw new DependenciasNaoConfiguradas();
        },
      },
      agora: () => T0,
      log: vi.fn(),
    });
    expect(await acao("assoc-1", true)).toMatchObject({
      ok: false,
      status: 503,
    });
    expect(preferencias.mapa.size).toBe(0);
  });
});
