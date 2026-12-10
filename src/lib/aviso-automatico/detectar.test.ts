import { describe, expect, test, vi } from "vitest";

import { detectarNovidades } from "@/lib/aviso-automatico/detectar";
import { ResyncNecessario } from "@/lib/aviso-automatico/portas";
import {
  L,
  MINUTO,
  T0,
  criarCenarioDeAviso,
  mudancaDeArquivo,
} from "@/testes/aviso-automatico-em-memoria";

async function montar() {
  const c = await criarCenarioDeAviso();
  const log = vi.fn();
  const rodar = (
    extra: Partial<Parameters<typeof detectarNovidades>[0]> = {},
  ) =>
    detectarNovidades({
      detector: c.detector,
      repositorio: c.repositorio,
      preferencias: c.preferencias,
      leitor: c.leitor,
      pastas: c.pastas,
      visibilidade: c.visibilidade,
      agora: c.relogio.agora,
      log,
      ...extra,
    });
  const noLote = () =>
    c.repositorio.lotes.flatMap((l) => l.arquivos.map((a) => a.itemId));
  const pagina = (...itens: ReturnType<typeof mudancaDeArquivo>[]) => ({
    itens,
    proximoLink: L("t1"),
    completo: true,
  });
  const criadoAgora = new Date(T0.getTime() + 5 * MINUTO);
  return { ...c, log, rodar, noLote, pagina, criadoAgora };
}

describe("detectarNovidades: cursor", () => {
  test("a primeira execução só pega o cursor e não avisa de nada", async () => {
    const c = await montar();
    c.repositorio.cursores.clear();
    c.detector.definir("@iniciar", {
      itens: [mudancaDeArquivo("a", { criadoEm: c.criadoAgora })],
      proximoLink: L("latest-1"),
      completo: true,
    });

    const r = await c.rodar();

    expect(r.novos).toBe(0);
    expect(c.noLote()).toEqual([]);
    expect(c.detector.chamadas).toEqual([
      { driveId: "drive-1", link: null, iniciar: true, maxPaginas: 5 },
    ]);
    expect(await c.repositorio.lerCursor("drive-1")).toEqual({
      link: L("latest-1"),
      atualizadoEm: T0,
    });
  });

  test("o cursor só avança depois de gravar o lote", async () => {
    const c = await montar();
    c.detector.definir(
      L("t0"),
      c.pagina(mudancaDeArquivo("a", { criadoEm: c.criadoAgora })),
    );
    c.repositorio.adicionarAoLote = async () => {
      throw new Error("banco fora");
    };

    await expect(c.rodar()).rejects.toThrow("banco fora");

    expect((await c.repositorio.lerCursor("drive-1"))?.link).toBe(L("t0"));
  });

  test("com tudo gravado, o cursor avança com a hora da execução", async () => {
    const c = await montar();
    c.detector.definir(
      L("t0"),
      c.pagina(mudancaDeArquivo("a", { criadoEm: c.criadoAgora })),
    );
    c.relogio.avancar(15 * MINUTO);

    await c.rodar();

    expect(await c.repositorio.lerCursor("drive-1")).toEqual({
      link: L("t1"),
      atualizadoEm: new Date(T0.getTime() + 15 * MINUTO),
    });
  });

  test("CAS perdido é inofensivo: a outra execução ganhou, o lote não duplica", async () => {
    const c = await montar();
    c.detector.definir(
      L("t0"),
      c.pagina(mudancaDeArquivo("a", { criadoEm: c.criadoAgora })),
    );
    const original = c.repositorio.avancarCursor;
    c.repositorio.avancarCursor = async () => false;
    await expect(c.rodar()).resolves.toEqual({ novos: 0 });
    c.repositorio.avancarCursor = original;

    await c.rodar();

    expect(c.noLote()).toEqual(["a"]);
    expect((await c.repositorio.lerCursor("drive-1"))?.link).toBe(L("t1"));
  });

  test("página incompleta guarda o proximoLink e mantém a data do cursor", async () => {
    const c = await montar();
    c.detector.definir(L("t0"), {
      itens: [mudancaDeArquivo("a", { criadoEm: c.criadoAgora })],
      proximoLink: L("meio"),
      completo: false,
    });
    c.detector.definir(L("meio"), {
      itens: [mudancaDeArquivo("b", { criadoEm: c.criadoAgora })],
      proximoLink: L("t2"),
      completo: true,
    });
    c.relogio.avancar(15 * MINUTO);

    await c.rodar();

    // As duas páginas foram lidas na mesma execução, a segunda a partir do L("meio").
    expect(c.detector.chamadas.map((x) => x.link)).toEqual([
      L("t0"),
      L("meio"),
    ]);
    expect(c.noLote()).toEqual(["a", "b"]);
    expect((await c.repositorio.lerCursor("drive-1"))?.link).toBe(L("t2"));
  });

  test("sem tempo para a segunda página, o cursor fica no meio e a data não muda", async () => {
    const c = await montar();
    c.detector.definir(L("t0"), {
      itens: [mudancaDeArquivo("a", { criadoEm: c.criadoAgora })],
      proximoLink: L("meio"),
      completo: false,
    });
    c.relogio.avancar(15 * MINUTO);
    // Gravar o cursor leva 1 s: o prazo acaba logo depois da primeira página.
    const avancar = c.repositorio.avancarCursor.bind(c.repositorio);
    c.repositorio.avancarCursor = async (...args) => {
      const ok = await avancar(...args);
      c.relogio.avancar(1000);
      return ok;
    };

    await detectarNovidades({
      detector: c.detector,
      repositorio: c.repositorio,
      preferencias: c.preferencias,
      leitor: c.leitor,
      pastas: c.pastas,
      visibilidade: c.visibilidade,
      agora: c.relogio.agora,
      // O prazo acaba logo depois da primeira página.
      prazoEm: new Date(T0.getTime() + 15 * MINUTO + 1),
    });

    expect(c.detector.chamadas.map((x) => x.link)).toEqual([L("t0")]);
    expect(await c.repositorio.lerCursor("drive-1")).toEqual({
      link: L("meio"),
      atualizadoEm: T0,
    });
  });

  test("resync: enumera o drive todo e só conta o criado depois do último delta", async () => {
    const c = await montar();
    c.detector.definir(L("t0"), new ResyncNecessario());
    c.detector.definir("@enumerar", {
      itens: [
        mudancaDeArquivo("velho", {
          criadoEm: new Date(T0.getTime() - 3 * 24 * 60 * MINUTO),
        }),
        mudancaDeArquivo("novo", { criadoEm: c.criadoAgora }),
        mudancaDeArquivo("na-margem", {
          criadoEm: new Date(T0.getTime() - 10 * MINUTO),
        }),
      ],
      proximoLink: L("t9"),
      completo: true,
    });

    const r = await c.rodar();

    expect(r.novos).toBe(2);
    expect(c.noLote()).toEqual(["novo", "na-margem"]);
    expect(c.detector.chamadas[1]).toMatchObject({
      link: null,
      iniciar: false,
    });
    expect((await c.repositorio.lerCursor("drive-1"))?.link).toBe(L("t9"));
  });

  test("prazo vencido: nem lê o drive", async () => {
    const c = await montar();
    await detectarNovidades({
      detector: c.detector,
      repositorio: c.repositorio,
      preferencias: c.preferencias,
      leitor: c.leitor,
      pastas: c.pastas,
      visibilidade: c.visibilidade,
      agora: c.relogio.agora,
      prazoEm: T0,
    });
    expect(c.detector.chamadas).toEqual([]);
  });
});

describe("detectarNovidades: novo ou não", () => {
  test("arquivo criado entra no lote do associado, com a loja", async () => {
    const c = await montar();
    c.detector.definir(
      L("t0"),
      c.pagina(mudancaDeArquivo("a", { criadoEm: c.criadoAgora })),
    );

    const r = await c.rodar();

    expect(r.novos).toBe(1);
    const [lote] = c.repositorio.lotes;
    expect(lote).toMatchObject({
      associadoId: "assoc-1",
      estado: "aberto",
      primeiroEm: T0,
      ultimoEm: T0,
    });
    expect(lote.arquivos[0]).toMatchObject({
      driveId: "drive-1",
      itemId: "a",
      lojaId: "loja-1",
      nome: "a.jpg",
    });
  });

  test("subpasta da loja conta", async () => {
    const c = await montar();
    c.detector.definir(
      L("t0"),
      c.pagina(
        mudancaDeArquivo("a", { paiId: "sub", criadoEm: c.criadoAgora }),
      ),
    );
    await c.rodar();
    expect(c.noLote()).toEqual(["a"]);
  });

  test.each([
    ["editado (criado há muito)", { criadoEm: new Date("2026-01-01") }],
    ["pasta", { ehPasta: true }],
    ["arquivo de sistema", { nome: "Thumbs.db" }],
    ["enviado pelo associado (app)", { criadoPorApp: true }],
    ["fora das pastas das lojas", { paiId: "fora" }],
    ["sem pasta pai", { paiId: null }],
    ["direto na pasta Interno", { paiId: "interno" }],
    ["subpasta de Interno", { paiId: "sub-interno" }],
  ])("%s não avisa", async (_nome, extra) => {
    const c = await montar();
    c.detector.definir(
      L("t0"),
      c.pagina(mudancaDeArquivo("x", { criadoEm: c.criadoAgora, ...extra })),
    );
    const r = await c.rodar();
    expect(r.novos).toBe(0);
    expect(c.noLote()).toEqual([]);
  });

  test("apagado sai do lote", async () => {
    const c = await montar();
    c.detector.definir(
      L("t0"),
      c.pagina(mudancaDeArquivo("a", { criadoEm: c.criadoAgora })),
    );
    await c.rodar();
    c.detector.definir(L("t1"), {
      itens: [mudancaDeArquivo("a", { apagado: true })],
      proximoLink: L("t2"),
      completo: true,
    });
    await c.rodar();
    expect(c.noLote()).toEqual([]);
  });

  test("movido para fora da pasta da loja sai do lote", async () => {
    const c = await montar();
    c.detector.definir(
      L("t0"),
      c.pagina(mudancaDeArquivo("a", { criadoEm: c.criadoAgora })),
    );
    await c.rodar();
    c.detector.definir(L("t1"), {
      itens: [
        mudancaDeArquivo("a", { paiId: "fora", criadoEm: c.criadoAgora }),
      ],
      proximoLink: L("t2"),
      completo: true,
    });
    await c.rodar();
    expect(c.noLote()).toEqual([]);
  });

  test("movido para Interno sai do lote", async () => {
    const c = await montar();
    c.detector.definir(
      L("t0"),
      c.pagina(mudancaDeArquivo("a", { criadoEm: c.criadoAgora })),
    );
    await c.rodar();
    c.detector.definir(L("t1"), {
      itens: [
        mudancaDeArquivo("a", { paiId: "interno", criadoEm: c.criadoAgora }),
      ],
      proximoLink: L("t2"),
      completo: true,
    });
    await c.rodar();
    expect(c.noLote()).toEqual([]);
  });

  test("renomeado dentro do lote troca o nome; fora do lote não faz nada", async () => {
    const c = await montar();
    c.detector.definir(
      L("t0"),
      c.pagina(mudancaDeArquivo("a", { criadoEm: c.criadoAgora })),
    );
    await c.rodar();
    c.detector.definir(L("t1"), {
      itens: [
        mudancaDeArquivo("a", {
          nome: "fachada.jpg",
          criadoEm: c.criadoAgora,
        }),
        mudancaDeArquivo("velho", {
          nome: "novo-nome.pdf",
          criadoEm: new Date("2026-01-01"),
        }),
      ],
      proximoLink: L("t2"),
      completo: true,
    });
    await c.rodar();
    expect(c.repositorio.lotes[0].arquivos).toHaveLength(1);
    expect(c.repositorio.lotes[0].arquivos[0].nome).toBe("fachada.jpg");
  });

  test("o mesmo arquivo visto de novo não duplica nem estende o lote", async () => {
    const c = await montar();
    c.detector.definir(
      L("t0"),
      c.pagina(mudancaDeArquivo("a", { criadoEm: c.criadoAgora })),
    );
    await c.rodar();
    c.relogio.avancar(15 * MINUTO);
    c.detector.definir(L("t1"), {
      itens: [mudancaDeArquivo("a", { criadoEm: c.criadoAgora })],
      proximoLink: L("t2"),
      completo: true,
    });
    await c.rodar();
    expect(c.noLote()).toEqual(["a"]);
    expect(c.repositorio.lotes[0].ultimoEm).toEqual(T0);
  });
});

describe("detectarNovidades: preferências e associado", () => {
  test("associado com o aviso desligado não ganha lote", async () => {
    const c = await montar();
    await c.preferencias.gravar("assoc-1", false, "admin-1", T0);
    c.detector.definir(
      L("t0"),
      c.pagina(mudancaDeArquivo("a", { criadoEm: c.criadoAgora })),
    );
    const r = await c.rodar();
    expect(r.novos).toBe(0);
    expect(c.repositorio.lotes).toEqual([]);
  });

  test("sem registro de preferência vale ligado", async () => {
    const c = await montar();
    c.detector.definir(
      L("t0"),
      c.pagina(mudancaDeArquivo("a", { criadoEm: c.criadoAgora })),
    );
    await c.rodar();
    expect(c.repositorio.lotes).toHaveLength(1);
  });

  test("associado inativo não ganha lote", async () => {
    const c = await montar();
    c.leitor.mapa.get("assoc-1")!.ativo = false;
    c.detector.definir(
      L("t0"),
      c.pagina(mudancaDeArquivo("a", { criadoEm: c.criadoAgora })),
    );
    await c.rodar();
    expect(c.repositorio.lotes).toEqual([]);
  });

  test("religar só vale para os novos: o que chegou desligado não volta", async () => {
    const c = await montar();
    await c.preferencias.gravar("assoc-1", false, "admin-1", T0);
    c.detector.definir(
      L("t0"),
      c.pagina(mudancaDeArquivo("a", { criadoEm: c.criadoAgora })),
    );
    await c.rodar();
    await c.preferencias.gravar("assoc-1", true, "admin-1", T0);
    c.detector.definir(L("t1"), {
      itens: [mudancaDeArquivo("b", { criadoEm: c.criadoAgora })],
      proximoLink: L("t2"),
      completo: true,
    });
    await c.rodar();
    expect(c.noLote()).toEqual(["b"]);
  });
});

describe("detectarNovidades: poucas consultas", () => {
  /** Conta as consultas de ancestrais. */
  function contarAncestrais(c: Awaited<ReturnType<typeof montar>>) {
    const original = c.visibilidade.ancestraisDe.bind(c.visibilidade);
    const chamadas: string[] = [];
    c.visibilidade.ancestraisDe = async (driveId, itemId) => {
      chamadas.push(itemId);
      return original(driveId, itemId);
    };
    return chamadas;
  }

  test("item antigo que não está em lote não gera consulta de ancestrais nem de lote", async () => {
    const c = await montar();
    const ancestrais = contarAncestrais(c);
    const velhos = Array.from({ length: 30 }, (_, i) =>
      mudancaDeArquivo(`v${i}`, { criadoEm: new Date("2026-01-01") }),
    );
    c.detector.definir(L("t0"), c.pagina(...velhos));

    await c.rodar();

    expect(ancestrais).toEqual([]);
    expect(c.repositorio.chamadas.removerDoLote ?? 0).toBe(0);
    expect(c.repositorio.chamadas.renomearNoLote ?? 0).toBe(0);
    expect(c.repositorio.chamadas.itensEmLotesAbertos).toBe(1);
  });

  test("apagado que não está em lote não chama removerDoLote", async () => {
    const c = await montar();
    c.detector.definir(
      L("t0"),
      c.pagina(mudancaDeArquivo("x", { apagado: true })),
    );
    await c.rodar();
    expect(c.repositorio.chamadas.removerDoLote ?? 0).toBe(0);
  });

  test("uma consulta de lotes por página, e só o que está em lote é tocado", async () => {
    const c = await montar();
    c.detector.definir(
      L("t0"),
      c.pagina(mudancaDeArquivo("a", { criadoEm: c.criadoAgora })),
    );
    await c.rodar();
    const ancestrais = contarAncestrais(c);
    c.detector.definir(L("t1"), {
      itens: [
        mudancaDeArquivo("a", {
          nome: "novo.jpg",
          criadoEm: new Date("2026-01-01"),
        }),
        mudancaDeArquivo("velho1", { criadoEm: new Date("2026-01-01") }),
        mudancaDeArquivo("velho2", { criadoEm: new Date("2026-01-01") }),
      ],
      proximoLink: L("t2"),
      completo: true,
    });
    c.repositorio.chamadas.itensEmLotesAbertos = 0;

    await c.rodar();

    expect(c.repositorio.chamadas.itensEmLotesAbertos).toBe(1);
    expect(c.repositorio.chamadas.renomearNoLote).toBe(1);
    expect(ancestrais).toEqual(["pasta-loja"]);
    expect(c.repositorio.lotes[0].arquivos[0].nome).toBe("novo.jpg");
  });
});

describe("detectarNovidades: teto de páginas e prazo por drive", () => {
  const incompleta = (de: string, para: string) => ({
    itens: [],
    proximoLink: para,
    completo: false,
  });

  test("maxChamadas limita as chamadas por execução", async () => {
    const c = await montar();
    for (let i = 0; i < 20; i++) {
      c.detector.definir(
        L(i === 0 ? "t0" : `p${i}`),
        incompleta("", L(`p${i + 1}`)),
      );
    }
    await c.rodar({ maxChamadas: 3 });
    expect(c.detector.chamadas).toHaveLength(3);
    expect((await c.repositorio.lerCursor("drive-1"))?.link).toBe(L("p3"));
  });

  test("sem prazoEm também há teto (padrão de 10 chamadas)", async () => {
    const c = await montar();
    for (let i = 0; i < 30; i++) {
      c.detector.definir(
        L(i === 0 ? "t0" : `p${i}`),
        incompleta("", L(`p${i + 1}`)),
      );
    }
    await c.rodar();
    expect(c.detector.chamadas).toHaveLength(10);
  });

  test("proximoLink igual ao link pedido, sem terminar: não entra em laço", async () => {
    const c = await montar();
    c.detector.definir(L("t0"), incompleta("", L("t0")));
    await c.rodar();
    expect(c.detector.chamadas).toHaveLength(1);
  });

  test("um drive lento não deixa o seguinte faminto", async () => {
    const c = await montar();
    c.pastas.lista.push({
      associadoId: "assoc-1",
      lojaId: "loja-1",
      driveId: "drive-2",
      itemId: "pasta-d2",
    });
    await c.repositorio.avancarCursor("drive-2", null, {
      link: L("d2-0", "drive-2"),
      atualizadoEm: T0,
    });
    for (let i = 0; i < 50; i++) {
      c.detector.definir(
        L(i === 0 ? "t0" : `p${i}`),
        incompleta("", L(`p${i + 1}`)),
      );
    }
    // Cada chamada ao Graph leva 10 s.
    const leitura = c.detector.buscarMudancas.bind(c.detector);
    c.detector.buscarMudancas = async (...args) => {
      const pagina = await leitura(...args);
      c.relogio.avancar(10_000);
      return pagina;
    };

    await c.rodar({
      prazoEm: new Date(T0.getTime() + 40_000),
      maxChamadas: 50,
    });

    const drives = c.detector.chamadas.map((x) => x.driveId);
    expect(drives).toContain("drive-1");
    expect(drives).toContain("drive-2");
  });
});

describe("detectarNovidades: link do cursor", () => {
  const RUINS: [string, string][] = [
    [
      "host de fora",
      "https://evil.example/v1.0/drives/drive-1/root/delta?token=x",
    ],
    [
      "host parecido",
      "https://graph.microsoft.com.evil.example/v1.0/drives/drive-1/root/delta",
    ],
    [
      "http",
      "http://graph.microsoft.com/v1.0/drives/drive-1/root/delta?token=x",
    ],
    [
      "outro drive",
      "https://graph.microsoft.com/v1.0/drives/drive-2/root/delta?token=x",
    ],
    [
      "prefixo do drive",
      "https://graph.microsoft.com/v1.0/drives/drive-10/root/delta",
    ],
    [
      "com senha na URL",
      "https://u:p@graph.microsoft.com/v1.0/drives/drive-1/root/delta",
    ],
    [
      "porta estranha",
      "https://graph.microsoft.com:8443/v1.0/drives/drive-1/root/delta",
    ],
    [
      "fora de /v1.0",
      "https://graph.microsoft.com/beta/drives/drive-1/root/delta",
    ],
    ["não é URL", "t0"],
  ];

  test.each(RUINS)(
    "cursor com %s: não chama o detector com ele, registra e enumera de novo",
    async (_nome, ruim) => {
      const c = await montar();
      c.repositorio.cursores.set("drive-1", { link: ruim, atualizadoEm: T0 });
      c.detector.definir("@enumerar", {
        itens: [mudancaDeArquivo("a", { criadoEm: c.criadoAgora })],
        proximoLink: L("t5"),
        completo: true,
      });

      await c.rodar();

      expect(c.detector.chamadas.map((x) => x.link)).toEqual([null]);
      expect(c.detector.chamadas[0].iniciar).toBe(false);
      expect(c.noLote()).toEqual(["a"]);
      const linhas = c.log.mock.calls.map((x) => String(x[0])).join("\n");
      expect(linhas).toContain("cursor-invalido");
      expect(linhas).not.toContain("evil");
      expect(linhas).not.toContain("token");
      expect((await c.repositorio.lerCursor("drive-1"))?.link).toBe(L("t5"));
    },
  );

  test("o proximoLink inválido que o detector devolve não é guardado", async () => {
    const c = await montar();
    c.detector.definir(L("t0"), {
      itens: [mudancaDeArquivo("a", { criadoEm: c.criadoAgora })],
      proximoLink:
        "https://evil.example/v1.0/drives/drive-1/root/delta?token=x",
      completo: true,
    });
    const r = await c.rodar();
    expect(r.novos).toBe(0);
    expect((await c.repositorio.lerCursor("drive-1"))?.link).toBe(L("t0"));
    const linhas = c.log.mock.calls.map((x) => String(x[0])).join("\n");
    expect(linhas).toContain("cursor-invalido");
    expect(linhas).not.toContain("evil");
  });

  test("na primeira execução, o link inválido de 'agora' também não é guardado", async () => {
    const c = await montar();
    c.repositorio.cursores.clear();
    c.detector.definir("@iniciar", {
      itens: [],
      proximoLink: "http://graph.microsoft.com/v1.0/drives/drive-1/root/delta",
      completo: true,
    });
    await c.rodar();
    expect(await c.repositorio.lerCursor("drive-1")).toBeNull();
  });

  test("driveId com caracteres especiais do Graph (b!...) passa", async () => {
    const c = await montar();
    c.pastas.lista[0].driveId = "b!AbC-123_x";
    c.repositorio.cursores.clear();
    await c.repositorio.avancarCursor("b!AbC-123_x", null, {
      link: L("t0", "b!AbC-123_x"),
      atualizadoEm: T0,
    });
    c.detector.definir(L("t0", "b!AbC-123_x"), {
      itens: [],
      proximoLink: L("t1", "b!AbC-123_x"),
      completo: true,
    });
    await c.rodar();
    expect((await c.repositorio.lerCursor("b!AbC-123_x"))?.link).toBe(
      L("t1", "b!AbC-123_x"),
    );
  });
});

describe("detectarNovidades: lote esvaziado e religar", () => {
  test("tirar o único arquivo descarta o lote; o próximo abre um lote novo", async () => {
    const c = await montar();
    c.detector.definir(
      L("t0"),
      c.pagina(mudancaDeArquivo("a", { criadoEm: c.criadoAgora })),
    );
    await c.rodar();
    c.detector.definir(L("t1"), {
      itens: [mudancaDeArquivo("a", { apagado: true })],
      proximoLink: L("t2"),
      completo: true,
    });
    await c.rodar();
    expect(c.repositorio.lotes[0].estado).toBe("descartado");

    c.relogio.avancar(300 * MINUTO);
    c.detector.definir(L("t2"), {
      itens: [mudancaDeArquivo("b", { criadoEm: c.relogio.agora() })],
      proximoLink: L("t3"),
      completo: true,
    });
    await c.rodar();
    expect(c.repositorio.lotes).toHaveLength(2);
    expect(c.repositorio.lotes[1]).toMatchObject({
      estado: "aberto",
      primeiroEm: c.relogio.agora(),
    });
  });

  test("religar vale pela data: o arquivo criado enquanto estava desligado não entra", async () => {
    const c = await montar();
    // Desliga em T0; arquivo criado em T0+2; religa em T0+3; o cron só vê em T0+8.
    await c.preferencias.gravar("assoc-1", false, "Camila", T0);
    await c.preferencias.gravar(
      "assoc-1",
      true,
      "Camila",
      new Date(T0.getTime() + 3 * MINUTO),
    );
    c.relogio.avancar(8 * MINUTO);
    c.detector.definir(
      L("t0"),
      c.pagina(
        mudancaDeArquivo("durante", {
          criadoEm: new Date(T0.getTime() + 2 * MINUTO),
        }),
        mudancaDeArquivo("depois", {
          criadoEm: new Date(T0.getTime() + 5 * MINUTO),
        }),
      ),
    );

    const r = await c.rodar();

    expect(r.novos).toBe(1);
    expect(c.noLote()).toEqual(["depois"]);
  });

  test("sem desligar nunca, a data da preferência não atrapalha", async () => {
    const c = await montar();
    c.detector.definir(
      L("t0"),
      c.pagina(mudancaDeArquivo("a", { criadoEm: c.criadoAgora })),
    );
    await c.rodar();
    expect(c.noLote()).toEqual(["a"]);
  });
});

describe("detectarNovidades: Interno", () => {
  test("pasta LIGADA cujo próprio nome é Interno também esconde", async () => {
    const c = await montar();
    c.visibilidade.registrar("pasta-interna", "Interno", "raiz");
    c.pastas.lista.push({
      associadoId: "assoc-1",
      lojaId: "loja-2",
      driveId: "drive-1",
      itemId: "pasta-interna",
    });
    c.detector.definir(
      L("t0"),
      c.pagina(
        mudancaDeArquivo("a", {
          paiId: "pasta-interna",
          criadoEm: c.criadoAgora,
        }),
      ),
    );
    await c.rodar();
    expect(c.noLote()).toEqual([]);
  });

  test("variações de Interno (como no #12) também escondem", async () => {
    const c = await montar();
    c.visibilidade.registrar("estranha", "Inter\u200Bno.", "pasta-loja");
    c.detector.definir(
      L("t0"),
      c.pagina(
        mudancaDeArquivo("a", { paiId: "estranha", criadoEm: c.criadoAgora }),
      ),
    );
    await c.rodar();
    expect(c.noLote()).toEqual([]);
  });
});

describe("detectarNovidades: resync e cursor", () => {
  test("no resync, arquivo antigo (renomeado) não entra e não é tocado", async () => {
    const c = await montar();
    c.detector.definir(L("t0"), new ResyncNecessario());
    c.detector.definir("@enumerar", {
      itens: [mudancaDeArquivo("velho", { criadoEm: new Date("2026-01-01") })],
      proximoLink: L("t9"),
      completo: true,
    });
    const r = await c.rodar();
    expect(r.novos).toBe(0);
    expect(c.repositorio.chamadas.renomearNoLote ?? 0).toBe(0);
    expect(c.noLote()).toEqual([]);
  });

  test("item já enviado que reaparece no resync não gera lote", async () => {
    const c = await montar();
    c.detector.definir(
      L("t0"),
      c.pagina(mudancaDeArquivo("a", { criadoEm: c.criadoAgora })),
    );
    await c.rodar();
    const [lote] = c.repositorio.lotes;
    lote.estado = "enviado";

    c.relogio.avancar(15 * MINUTO);
    c.detector.definir(L("t1"), new ResyncNecessario());
    c.detector.definir("@enumerar", {
      itens: [mudancaDeArquivo("a", { criadoEm: c.criadoAgora })],
      proximoLink: L("t9"),
      completo: true,
    });
    await c.rodar();

    expect(c.repositorio.lotes).toHaveLength(1);
    expect(c.repositorio.lotes[0].estado).toBe("enviado");
  });

  test("página incompleta no resync guarda um cursor que a próxima execução usa", async () => {
    const c = await montar();
    c.detector.definir(L("t0"), new ResyncNecessario());
    c.detector.definir("@enumerar", {
      itens: [mudancaDeArquivo("a", { criadoEm: c.criadoAgora })],
      proximoLink: L("enum-2"),
      completo: false,
    });
    c.detector.definir(L("enum-2"), {
      itens: [mudancaDeArquivo("b", { criadoEm: c.criadoAgora })],
      proximoLink: L("t9"),
      completo: true,
    });
    c.relogio.avancar(15 * MINUTO);

    await c.rodar({ maxChamadas: 2 });
    expect((await c.repositorio.lerCursor("drive-1"))?.link).toBe(L("enum-2"));
    expect((await c.repositorio.lerCursor("drive-1"))?.atualizadoEm).toEqual(
      T0,
    );

    await c.rodar();
    expect(c.noLote()).toEqual(["a", "b"]);
    expect((await c.repositorio.lerCursor("drive-1"))?.link).toBe(L("t9"));
  });
});

describe("detectarNovidades: prazo no meio da página", () => {
  test("o prazo vence no meio dos itens: não avança o cursor nem conta", async () => {
    const c = await montar();
    for (const id of ["s1", "s2", "s3", "s4", "s5"]) {
      c.visibilidade.registrar(id, `Pasta ${id}`, "pasta-loja");
    }
    const original = c.visibilidade.ancestraisDe.bind(c.visibilidade);
    c.visibilidade.ancestraisDe = async (d, i) => {
      c.relogio.avancar(1000);
      return original(d, i);
    };
    c.detector.definir(
      L("t0"),
      c.pagina(
        ...["s1", "s2", "s3", "s4", "s5"].map((p, i) =>
          mudancaDeArquivo(`f${i}`, { paiId: p, criadoEm: c.criadoAgora }),
        ),
      ),
    );

    const r = await c.rodar({ prazoEm: new Date(T0.getTime() + 2500) });

    expect(r.novos).toBe(0);
    expect((await c.repositorio.lerCursor("drive-1"))?.link).toBe(L("t0"));
  });
});
