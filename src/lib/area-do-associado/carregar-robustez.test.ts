import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { DependenciasDaArea } from "@/lib/area-do-associado/portas";
import type { PastaDaLoja } from "@/lib/loja";
import {
  criarLeitorDeSessaoEmMemoria,
  pedido,
} from "@/testes/acesso-a-arquivos-em-memoria";
import {
  criarLeitorDeConteudoEmMemoria,
  criarLojasEmMemoria,
} from "@/testes/area-do-associado-em-memoria";

// `server-only` falha fora do servidor do Next: aqui é só um marcador.
vi.mock("server-only", () => ({}));

const { carregarAreaDoAssociado, TEMPO_DA_LEITURA_MS } =
  await import("@/lib/area-do-associado/carregar");

const DRIVE = "drive";
const pasta = (itemId: string) => ({ itemId, driveId: DRIVE });
const pastas: PastaDaLoja[] = [
  {
    nome: "",
    arquivos: [{ id: "x", nome: "a.pdf", atualizadoEm: "2026-10-01" }],
  },
];

function montar() {
  const sessao = criarLeitorDeSessaoEmMemoria();
  const lojas = criarLojasEmMemoria({
    "assoc-a": [
      { id: "loja-1", nome: "Alfa", pasta: pasta("sp-1") },
      { id: "loja-2", nome: "Beta", pasta: pasta("sp-2") },
    ],
  });
  const conteudo = criarLeitorDeConteudoEmMemoria({
    "sp-1": pastas,
    "sp-2": pastas,
  });
  const deps: DependenciasDaArea = { sessao, lojas, conteudo };
  return { deps, conteudo };
}

const sessaoA = () => pedido("/loja", "associado:assoc-a");

describe("lojaId hostil", () => {
  test.each([
    "",
    "  ",
    "../x",
    "%00",
    "constructor",
    "__proto__",
    "toString",
    "LOJA-1",
    "loja-1 ",
    "loja-1\u0000",
  ])("%j: loja-nao-encontrada e o leitor nunca é chamado", async (lojaId) => {
    const { deps, conteudo } = montar();
    const r = await carregarAreaDoAssociado(deps, sessaoA(), lojaId);
    expect(r).toEqual({ tipo: "loja-nao-encontrada" });
    expect(conteudo.chamadas).toEqual([]);
  });

  test("duas lojas, pedindo a segunda: o leitor é chamado uma vez, com a pasta dela", async () => {
    const { deps, conteudo } = montar();
    const r = await carregarAreaDoAssociado(deps, sessaoA(), "loja-2");
    expect(r.tipo).toBe("ok");
    expect(conteudo.chamadas).toEqual([pasta("sp-2")]);
  });
});

describe("prazo e limpeza da leitura", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  test("leitor que nunca responde: pendente em 14_999 ms, erro em 15_000, sinal abortado, log só com o nome", async () => {
    expect(TEMPO_DA_LEITURA_MS).toBe(15_000);
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    let sinal: AbortSignal | undefined;
    const { deps } = montar();
    deps.conteudo = {
      listarPastasDaLoja: (_pasta, s) => {
        sinal = s;
        return new Promise(() => {});
      },
    };
    let resultado: unknown;
    const p = carregarAreaDoAssociado(deps, sessaoA()).then((r) => {
      resultado = r;
    });
    await vi.advanceTimersByTimeAsync(14_999);
    expect(resultado).toBeUndefined();
    expect(sinal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await p;
    expect(resultado).toMatchObject({ tipo: "ok", erro: true, secoes: [] });
    expect(sinal?.aborted).toBe(true);
    const log = aviso.mock.calls.flat().join(" ");
    expect(log).toContain("TempoEsgotado");
    expect(vi.getTimerCount()).toBe(0);
  });

  test("leitor que lança de forma síncrona: erro:true, sem timer pendente nem rejeição solta", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const soltas: unknown[] = [];
    const guardar = (e: unknown) => soltas.push(e);
    process.on("unhandledRejection", guardar);
    try {
      const { deps } = montar();
      deps.conteudo = {
        listarPastasDaLoja: () => {
          throw new TypeError("boom");
        },
      };
      const r = await carregarAreaDoAssociado(deps, sessaoA());
      expect(r).toMatchObject({ tipo: "ok", erro: true });
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(16_000);
      await Promise.resolve();
      expect(soltas).toEqual([]);
    } finally {
      process.off("unhandledRejection", guardar);
    }
  });

  test("leitor que não devolve Promise também funciona", async () => {
    const { deps } = montar();
    deps.conteudo = {
      listarPastasDaLoja: (() => pastas) as never,
    };
    const r = await carregarAreaDoAssociado(deps, sessaoA());
    expect(r).toMatchObject({ tipo: "ok", erro: false });
    expect(vi.getTimerCount()).toBe(0);
  });

  test("leitor que resolve depois do prazo: erro:true e nenhuma rejeição solta", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const soltas: unknown[] = [];
    const guardar = (e: unknown) => soltas.push(e);
    process.on("unhandledRejection", guardar);
    try {
      const { deps } = montar();
      deps.conteudo = {
        listarPastasDaLoja: () =>
          new Promise((resolver) => setTimeout(() => resolver(pastas), 20_000)),
      };
      const p = carregarAreaDoAssociado(deps, sessaoA());
      await vi.advanceTimersByTimeAsync(15_000);
      await expect(p).resolves.toMatchObject({ erro: true });
      await vi.advanceTimersByTimeAsync(10_000);
      expect(soltas).toEqual([]);
    } finally {
      process.off("unhandledRejection", guardar);
    }
  });

  test("leitor que rejeita depois do prazo não vira rejeição solta", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const soltas: unknown[] = [];
    const guardar = (e: unknown) => soltas.push(e);
    process.on("unhandledRejection", guardar);
    try {
      const { deps } = montar();
      deps.conteudo = {
        listarPastasDaLoja: () =>
          new Promise((_, rejeitar) =>
            setTimeout(() => rejeitar(new Error("tarde")), 20_000),
          ),
      };
      const p = carregarAreaDoAssociado(deps, sessaoA());
      await vi.advanceTimersByTimeAsync(15_000);
      await p;
      await vi.advanceTimersByTimeAsync(10_000);
      expect(soltas).toEqual([]);
    } finally {
      process.off("unhandledRejection", guardar);
    }
  });

  test("depois de um sucesso, nenhum timer fica pendente", async () => {
    const { deps } = montar();
    const r = await carregarAreaDoAssociado(deps, sessaoA());
    expect(r).toMatchObject({ tipo: "ok", erro: false });
    expect(vi.getTimerCount()).toBe(0);
  });

  test("erro cuja mensagem tem URL: o log não vaza https:// nem sharepoint", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { deps, conteudo } = montar();
    conteudo.falhar = new Error(
      "falhou em https://contoso.sharepoint.com/sites/x?tempauth=SEGREDO",
    );
    await carregarAreaDoAssociado(deps, sessaoA());
    const log = aviso.mock.calls.flat().join(" ").toLowerCase();
    expect(log).not.toContain("https://");
    expect(log).not.toContain("sharepoint");
    expect(log).not.toContain("segredo");
  });

  test("bug nosso ao preparar as seções vai ao error.tsx, não vira erro do SharePoint", async () => {
    const { deps } = montar();
    deps.conteudo = {
      listarPastasDaLoja: async () => null as never,
    };
    await expect(carregarAreaDoAssociado(deps, sessaoA())).rejects.toThrow();
  });
});
