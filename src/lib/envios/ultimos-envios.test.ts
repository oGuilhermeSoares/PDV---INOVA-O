import { describe, expect, test } from "vitest";

import {
  agruparEnvios,
  JANELA_DO_LOTE_MS,
  LIMITE_MAXIMO,
  listarUltimosEnvios,
} from "@/lib/envios/ultimos-envios";
import type { ArquivoRecente } from "@/lib/envios/portas";
import { criarHistoricoEmMemoria } from "@/testes/envios-em-memoria";

const AGORA = new Date("2026-11-26T15:00:00Z"); // 12:00 em Brasília
const MIN = 60_000;
const NOMES = { "loja-1": "Drogaria Jumalti", "loja-2": "Farmácia Geral" };

let contador = 0;
function arquivo(sobrescrever: Partial<ArquivoRecente> = {}): ArquivoRecente {
  contador++;
  return {
    envioId: `envio-${contador}`,
    lojaId: "loja-1",
    secao: "depois",
    nome: `foto-${contador}.jpg`,
    tamanhoBytes: 2_000_000,
    enviadoEm: new Date("2026-11-26T13:00:00Z"),
    avisado: true,
    ...sobrescrever,
  };
}

describe("agruparEnvios", () => {
  test("sem arquivos, lista vazia", () => {
    expect(agruparEnvios([], AGORA, NOMES)).toEqual([]);
  });

  test("devolve data, seção, quantidade, tamanho e selo prontos para a tela", () => {
    const fotos = Array.from({ length: 12 }, (_, i) =>
      arquivo({
        nome: `f${i}.jpg`,
        enviadoEm: new Date(Date.UTC(2026, 10, 26, 13, 0, 0) - i * 1000),
      }),
    );
    const video = arquivo({
      nome: "v.mp4",
      tamanhoBytes: 50_000_000,
      enviadoEm: new Date("2026-11-26T12:59:00Z"),
    });

    const [item, ...resto] = agruparEnvios([...fotos, video], AGORA, NOMES);

    expect(resto).toEqual([]);
    expect(item).toMatchObject({
      enviadoEm: "2026-11-26T13:00:00.000Z",
      quando: "26/11/2026 10:00",
      quandoRelativo: "há 2 horas",
      loja: "Drogaria Jumalti",
      lojaId: "loja-1",
      secao: "Fotos depois",
      quantidades: "12 fotos e 1 vídeo",
      tamanho: "74 MB",
      aviso: "avisado",
    });
    expect(item.id).toBe(fotos[0].envioId);
  });

  test("mesma loja e seção dentro da janela viram um grupo só", () => {
    const base = new Date("2026-11-26T13:00:00Z").getTime();
    const arquivos = [0, 3, 6, 9].map((minutos) =>
      arquivo({ enviadoEm: new Date(base - minutos * MIN) }),
    );
    expect(agruparEnvios(arquivos, AGORA, NOMES)).toHaveLength(1);
  });

  test("passou da janela entre dois arquivos consecutivos, separa", () => {
    const base = new Date("2026-11-26T13:00:00Z").getTime();
    const itens = agruparEnvios(
      [
        arquivo({ enviadoEm: new Date(base) }),
        arquivo({ enviadoEm: new Date(base - JANELA_DO_LOTE_MS - 1) }),
      ],
      AGORA,
      NOMES,
    );
    expect(itens).toHaveLength(2);
  });

  test("seção diferente ou loja diferente ficam separadas", () => {
    const quando = new Date("2026-11-26T13:00:00Z");
    const itens = agruparEnvios(
      [
        arquivo({ secao: "antes", enviadoEm: quando }),
        arquivo({ secao: "depois", enviadoEm: quando }),
        arquivo({ lojaId: "loja-2", enviadoEm: quando }),
      ],
      AGORA,
      NOMES,
    );
    expect(itens).toHaveLength(3);
    expect(itens.map((i) => i.loja).sort()).toEqual([
      "Drogaria Jumalti",
      "Drogaria Jumalti",
      "Farmácia Geral",
    ]);
  });

  test("ordena do mais recente para o mais antigo, mesmo com a entrada embaralhada", () => {
    const itens = agruparEnvios(
      [
        arquivo({
          secao: "antes",
          enviadoEm: new Date("2026-11-20T12:00:00Z"),
        }),
        arquivo({
          secao: "depois",
          enviadoEm: new Date("2026-11-25T12:00:00Z"),
        }),
        arquivo({
          lojaId: "loja-2",
          enviadoEm: new Date("2026-11-22T12:00:00Z"),
        }),
      ],
      AGORA,
      NOMES,
    );
    expect(itens.map((i) => i.enviadoEm)).toEqual([
      "2026-11-25T12:00:00.000Z",
      "2026-11-22T12:00:00.000Z",
      "2026-11-20T12:00:00.000Z",
    ]);
  });

  test("o selo é 'pendente' se qualquer arquivo do grupo não foi avisado", () => {
    const quando = new Date("2026-11-26T13:00:00Z");
    const [item] = agruparEnvios(
      [
        arquivo({ enviadoEm: quando }),
        arquivo({ enviadoEm: quando, avisado: false }),
      ],
      AGORA,
      NOMES,
    );
    expect(item.aviso).toBe("pendente");
  });

  test("arquivo que não é foto nem vídeo conta como 'outro arquivo'", () => {
    const [item] = agruparEnvios(
      [arquivo({ nome: "a.jpg" }), arquivo({ nome: "nota.pdf" })],
      AGORA,
      NOMES,
    );
    expect(item.quantidades).toBe("1 foto e 1 outro arquivo");
  });

  test("loja desconhecida vira 'Loja removida'", () => {
    const [item] = agruparEnvios([arquivo({ lojaId: "sumiu" })], AGORA, NOMES);
    expect(item.loja).toBe("Loja removida");
  });

  test("depois de 30 dias não há tempo relativo, só a data", () => {
    const [item] = agruparEnvios(
      [arquivo({ enviadoEm: new Date("2026-10-01T15:00:00Z") })],
      AGORA,
      NOMES,
    );
    expect(item.quandoRelativo).toBeNull();
    expect(item.quando).toBe("01/10/2026 12:00");
  });

  test("a data é a de Brasília, inclusive na virada do dia", () => {
    const [item] = agruparEnvios(
      [arquivo({ enviadoEm: new Date("2026-11-26T02:10:00Z") })],
      AGORA,
      NOMES,
    );
    expect(item.quando).toBe("25/11/2026 23:10");
  });
});

describe("listarUltimosEnvios", () => {
  test("devolve só os N grupos pedidos, do mais recente ao mais antigo", async () => {
    const arquivos = Array.from({ length: 30 }, (_, i) =>
      arquivo({ enviadoEm: new Date(AGORA.getTime() - i * 60 * MIN) }),
    );
    const historico = criarHistoricoEmMemoria({ "assoc-1": arquivos });
    const itens = await listarUltimosEnvios(historico, "assoc-1", {
      limite: 3,
      agora: AGORA,
      nomesDasLojas: NOMES,
    });
    expect(itens).toHaveLength(3);
    expect(itens[0].enviadoEm > itens[1].enviadoEm).toBe(true);
  });

  test("o limite padrão é 10 e o máximo é 50", async () => {
    const arquivos = Array.from({ length: 80 }, (_, i) =>
      arquivo({ enviadoEm: new Date(AGORA.getTime() - i * 60 * MIN) }),
    );
    const historico = criarHistoricoEmMemoria({ "assoc-1": arquivos });
    const opcoes = { agora: AGORA, nomesDasLojas: NOMES };
    expect(
      await listarUltimosEnvios(historico, "assoc-1", opcoes),
    ).toHaveLength(10);
    expect(
      await listarUltimosEnvios(historico, "assoc-1", {
        ...opcoes,
        limite: 500,
      }),
    ).toHaveLength(LIMITE_MAXIMO);
    expect(
      await listarUltimosEnvios(historico, "assoc-1", { ...opcoes, limite: 0 }),
    ).toHaveLength(1);
  });

  test("busca mais arquivos do que o limite, para os grupos fecharem", async () => {
    const quando = new Date("2026-11-26T13:00:00Z");
    const arquivos = Array.from({ length: 15 }, () =>
      arquivo({ enviadoEm: quando }),
    );
    const historico = criarHistoricoEmMemoria({ "assoc-1": arquivos });
    const [item] = await listarUltimosEnvios(historico, "assoc-1", {
      limite: 1,
      agora: AGORA,
      nomesDasLojas: NOMES,
    });
    expect(item.quantidades).toBe("15 fotos");
  });

  test("nunca mostra arquivos de outro associado", async () => {
    const historico = criarHistoricoEmMemoria({
      "assoc-1": [arquivo()],
      "assoc-2": [arquivo({ lojaId: "loja-2" })],
    });
    const itens = await listarUltimosEnvios(historico, "assoc-1", {
      agora: AGORA,
      nomesDasLojas: NOMES,
    });
    expect(itens).toHaveLength(1);
    expect(itens[0].loja).toBe("Drogaria Jumalti");
  });

  test("associado sem envios devolve lista vazia", async () => {
    const historico = criarHistoricoEmMemoria({});
    expect(
      await listarUltimosEnvios(historico, "assoc-1", {
        agora: AGORA,
        nomesDasLojas: NOMES,
      }),
    ).toEqual([]);
  });

  test("recusa associadoId vazio", async () => {
    const historico = criarHistoricoEmMemoria({});
    await expect(
      listarUltimosEnvios(historico, "  ", { nomesDasLojas: NOMES }),
    ).rejects.toThrow(/associadoId/);
  });
});

describe("agruparEnvios: bordas", () => {
  const base = new Date("2026-11-26T13:00:00Z").getTime();

  test("diferença exatamente igual à janela agrupa; 1 ms a mais separa", () => {
    expect(
      agruparEnvios(
        [
          arquivo({ enviadoEm: new Date(base) }),
          arquivo({ enviadoEm: new Date(base - JANELA_DO_LOTE_MS) }),
        ],
        AGORA,
        NOMES,
      ),
    ).toHaveLength(1);
    expect(
      agruparEnvios(
        [
          arquivo({ enviadoEm: new Date(base) }),
          arquivo({ enviadoEm: new Date(base - JANELA_DO_LOTE_MS - 1) }),
        ],
        AGORA,
        NOMES,
      ),
    ).toHaveLength(2);
  });

  test("a janela encadeia: arquivos a 9 minutos um do outro viram um grupo, mesmo passando de 10 minutos no total", () => {
    const encadeados = [0, 9, 18, 27, 36].map((m) =>
      arquivo({ enviadoEm: new Date(base - m * MIN) }),
    );
    const itens = agruparEnvios(encadeados, AGORA, NOMES);
    expect(itens).toHaveLength(1);
    expect(itens[0].quantidades).toBe("5 fotos");
  });

  test("a entrada fora de ordem dá o mesmo resultado", () => {
    const lista = [
      arquivo({ enviadoEm: new Date(base) }),
      arquivo({ enviadoEm: new Date(base - 2 * MIN), avisado: false }),
      arquivo({ secao: "antes", enviadoEm: new Date(base - 3 * MIN) }),
      arquivo({ lojaId: "loja-2", enviadoEm: new Date(base - 4 * MIN) }),
      arquivo({ enviadoEm: new Date(base - 60 * MIN) }),
    ];
    const embaralhada = [lista[3], lista[0], lista[4], lista[2], lista[1]];
    expect(agruparEnvios(embaralhada, AGORA, NOMES)).toEqual(
      agruparEnvios(lista, AGORA, NOMES),
    );
  });

  test("duas lojas e duas seções no mesmo instante dão quatro grupos", () => {
    const quando = new Date(base);
    const itens = agruparEnvios(
      [
        arquivo({ lojaId: "loja-1", secao: "antes", enviadoEm: quando }),
        arquivo({ lojaId: "loja-1", secao: "depois", enviadoEm: quando }),
        arquivo({ lojaId: "loja-2", secao: "antes", enviadoEm: quando }),
        arquivo({ lojaId: "loja-2", secao: "depois", enviadoEm: quando }),
      ],
      AGORA,
      NOMES,
    );
    expect(itens).toHaveLength(4);
  });

  test("grupo misto, avisado e pendente, fica pendente", () => {
    const [item] = agruparEnvios(
      [
        arquivo({ enviadoEm: new Date(base), avisado: true }),
        arquivo({ enviadoEm: new Date(base - MIN), avisado: false }),
      ],
      AGORA,
      NOMES,
    );
    expect(item.aviso).toBe("pendente");
  });

  test("data inválida é descartada, sem lançar", () => {
    const itens = agruparEnvios(
      [
        arquivo({ enviadoEm: new Date("lixo") }),
        arquivo({ enviadoEm: new Date(base) }),
      ],
      AGORA,
      NOMES,
    );
    expect(itens).toHaveLength(1);
    expect(itens[0].quantidades).toBe("1 foto");
  });

  test.each(["constructor", "__proto__", "toString"])(
    "loja com id %j não pega nome do protótipo",
    (lojaId) => {
      const [item] = agruparEnvios([arquivo({ lojaId })], AGORA, NOMES);
      expect(item.loja).toBe("Loja removida");
    },
  );

  test("com loteId, agrupa pelo lote, mesmo com horas de diferença", () => {
    const itens = agruparEnvios(
      [
        arquivo({ loteId: "L1", enviadoEm: new Date(base) }),
        arquivo({ loteId: "L1", enviadoEm: new Date(base - 3 * 60 * MIN) }),
        arquivo({ loteId: "L2", enviadoEm: new Date(base - MIN) }),
      ],
      AGORA,
      NOMES,
    );
    expect(itens).toHaveLength(2);
    expect(itens.map((i) => i.quantidades)).toEqual(["2 fotos", "1 foto"]);
  });

  test("lotes diferentes no mesmo minuto não se misturam", () => {
    const itens = agruparEnvios(
      [
        arquivo({ loteId: "L1", enviadoEm: new Date(base) }),
        arquivo({ loteId: "L2", enviadoEm: new Date(base) }),
      ],
      AGORA,
      NOMES,
    );
    expect(itens).toHaveLength(2);
  });
});

describe("listarUltimosEnvios: limites e corte", () => {
  const opcoes = { agora: AGORA, nomesDasLojas: NOMES };
  const espiao = (arquivos: ArquivoRecente[] = []) => {
    const pedidos: number[] = [];
    return {
      pedidos,
      historico: {
        async listarRecentes(_id: string, limite: number) {
          pedidos.push(limite);
          return arquivos.slice(0, limite);
        },
      },
    };
  };

  test.each([
    [undefined, 10],
    [0, 1],
    [-5, 1],
    [Number.NaN, 10],
    [Number.POSITIVE_INFINITY, 50],
    [Number.NEGATIVE_INFINITY, 1],
    [999, 50],
    [3.9, 3],
  ])(
    "limite %s vira %i e busca min(limite*20, 500)",
    async (pedido, limite) => {
      const { historico, pedidos } = espiao();
      await listarUltimosEnvios(historico, "assoc-1", {
        ...opcoes,
        limite: pedido,
      });
      expect(pedidos).toEqual([Math.min(limite * 20, 500)]);
    },
  );

  test("se o histórico voltou cheio, descarta o grupo mais antigo, que pode estar pela metade", async () => {
    // limite 1 => pede 20. Dois grupos: 15 fotos recentes e 5 antigas (cortadas).
    const recentes = Array.from({ length: 15 }, () =>
      arquivo({ enviadoEm: new Date("2026-11-26T13:00:00Z") }),
    );
    const antigas = Array.from({ length: 5 }, () =>
      arquivo({ enviadoEm: new Date("2026-11-20T13:00:00Z") }),
    );
    const { historico } = espiao([...recentes, ...antigas]);
    const itens = await listarUltimosEnvios(historico, "assoc-1", {
      ...opcoes,
      limite: 5,
    });
    // pediu 100, devolveu 20: não está cheio, os dois grupos ficam.
    expect(itens).toHaveLength(2);

    const cheio = [
      ...recentes,
      ...Array.from({ length: 5 }, () =>
        arquivo({ enviadoEm: new Date("2026-11-20T13:00:00Z") }),
      ),
    ];
    const { historico: h2 } = espiao(cheio);
    const so20 = await listarUltimosEnvios(h2, "assoc-1", {
      ...opcoes,
      limite: 1,
    });
    // limite 1 pede 20 e devolve 20: cheio. O mais antigo cai, o recente fica.
    expect(so20).toHaveLength(1);
    expect(so20[0].quantidades).toBe("15 fotos");
  });

  test("se o único grupo veio cheio, mantém (a lista não fica vazia)", async () => {
    const todos = Array.from({ length: 20 }, () =>
      arquivo({ enviadoEm: new Date("2026-11-26T13:00:00Z") }),
    );
    const { historico } = espiao(todos);
    const itens = await listarUltimosEnvios(historico, "assoc-1", {
      ...opcoes,
      limite: 1,
    });
    expect(itens).toHaveLength(1);
    expect(itens[0].quantidades).toBe("20 fotos");
  });
});
