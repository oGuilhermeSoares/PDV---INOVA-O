import { describe, expect, test, vi } from "vitest";

// `server-only` falha fora do servidor do Next: aqui é só um marcador.
vi.mock("server-only", () => ({}));

import { conferirAcessoAoItem } from "@/lib/acesso-a-arquivos/conferir-acesso";
import type { PastaLigada, Sessao } from "@/lib/acesso-a-arquivos/portas";
import {
  criarCenarioDeAcesso,
  DRIVE,
  PASTA_LOJAS,
  pedido,
  type ItemDeTeste,
} from "@/testes/acesso-a-arquivos-em-memoria";

const req = (sessao?: string) => pedido("/arquivos/x/ver", sessao);

describe("conferirAcessoAoItem: associado", () => {
  test("vê um arquivo da própria loja", async () => {
    const { deps } = criarCenarioDeAcesso();
    const r = await conferirAcessoAoItem(
      deps,
      req("associado:assoc-a"),
      "a-relatorio",
    );
    expect(r.tipo).toBe("permitido");
  });

  test("A pedindo um item de B: negado", async () => {
    const { deps } = criarCenarioDeAcesso();
    const r = await conferirAcessoAoItem(
      deps,
      req("associado:assoc-a"),
      "b-relatorio",
    );
    expect(r).toMatchObject({ tipo: "negado", motivo: "fora-das-pastas" });
  });

  test("não vê o que está em Interno, nem em subpasta de Interno", async () => {
    const { deps } = criarCenarioDeAcesso([
      { id: "a-fundo", nome: "Fundo", paiId: "a-interno", ehPasta: true },
      { id: "a-fundo-arq", nome: "x.pdf", paiId: "a-fundo" },
    ]);
    for (const id of ["a-segredo", "a-fundo-arq"]) {
      const r = await conferirAcessoAoItem(deps, req("associado:assoc-a"), id);
      expect(r).toMatchObject({ tipo: "negado", motivo: "interno" });
    }
  });

  test("Interno vale com acento, maiúscula e espaço", async () => {
    const { deps } = criarCenarioDeAcesso([
      { id: "pasta-i", nome: "Internos", paiId: "loja-a", ehPasta: true },
      { id: "arq-i", nome: "x.pdf", paiId: "pasta-i" },
    ]);
    // "Internos" não é "Interno": aparece.
    const diferente = await conferirAcessoAoItem(
      deps,
      req("associado:assoc-a"),
      "arq-i",
    );
    expect(diferente.tipo).toBe("permitido");

    const { deps: d2 } = criarCenarioDeAcesso([
      { id: "pasta-i", nome: " ÍNTERNO ", paiId: "loja-a", ehPasta: true },
      { id: "arq-i", nome: "x.pdf", paiId: "pasta-i" },
    ]);
    const r = await conferirAcessoAoItem(d2, req("associado:assoc-a"), "arq-i");
    expect(r).toMatchObject({ motivo: "interno" });
  });

  test("um nome que parece a loja não basta: compara por id", async () => {
    const { deps } = criarCenarioDeAcesso([
      {
        id: "loja-falsa",
        nome: "Loja A - Cidade",
        paiId: "raiz",
        ehPasta: true,
      },
      { id: "falso", nome: "x.pdf", paiId: "loja-falsa" },
    ]);
    const r = await conferirAcessoAoItem(
      deps,
      req("associado:assoc-a"),
      "falso",
    );
    expect(r).toMatchObject({ tipo: "negado" });
  });

  test("pasta ligada de outro drive não vale", async () => {
    const { deps, vinculo } = criarCenarioDeAcesso();
    const antes = vinculo.pastasDoAssociado.bind(vinculo);
    vinculo.pastasDoAssociado = async (id) =>
      (await antes(id)).map((p) => ({ ...p, driveId: "outro-drive" }));
    const r = await conferirAcessoAoItem(
      deps,
      req("associado:assoc-a"),
      "a-relatorio",
    );
    expect(r.tipo).toBe("negado");
  });

  test("associado sem pasta ligada: negado", async () => {
    const { deps } = criarCenarioDeAcesso();
    const r = await conferirAcessoAoItem(
      deps,
      req("associado:ninguem"),
      "a-relatorio",
    );
    expect(r.tipo).toBe("negado");
  });

  test("falha no vínculo nega (falha fechada)", async () => {
    const { deps, vinculo } = criarCenarioDeAcesso();
    vinculo.falhar = true;
    const r = await conferirAcessoAoItem(
      deps,
      req("associado:assoc-a"),
      "a-relatorio",
    );
    expect(r).toMatchObject({ tipo: "negado", motivo: "erro-no-vinculo" });
  });

  test("pasta ligada além de 10 níveis: negado", async () => {
    const fundo: ItemDeTeste[] = [];
    let pai = "loja-a";
    for (let i = 0; i < 11; i++) {
      fundo.push({ id: `n${i}`, nome: `N${i}`, paiId: pai, ehPasta: true });
      pai = `n${i}`;
    }
    fundo.push({ id: "fundo-arq", nome: "x.pdf", paiId: pai });
    const { deps } = criarCenarioDeAcesso(fundo);
    const r = await conferirAcessoAoItem(
      deps,
      req("associado:assoc-a"),
      "fundo-arq",
    );
    expect(r).toMatchObject({ tipo: "negado", motivo: "fora-das-pastas" });
  });
});

describe("conferirAcessoAoItem: o item", () => {
  const negado = async (extra: ItemDeTeste, motivo: string) => {
    const { deps } = criarCenarioDeAcesso([extra]);
    const r = await conferirAcessoAoItem(
      deps,
      req("associado:assoc-a"),
      extra.id,
    );
    expect(r).toMatchObject({ tipo: "negado", motivo });
  };

  test("pasta, apagado, sem pai e de outro drive são negados", async () => {
    await negado(
      { id: "p", nome: "P", paiId: "loja-a", ehPasta: true },
      "nao-e-arquivo",
    );
    await negado(
      { id: "ap", nome: "a.pdf", paiId: "loja-a", apagado: true },
      "apagado",
    );
    await negado({ id: "sp", nome: "a.pdf", paiId: null }, "sem-pai");
    await negado(
      { id: "od", nome: "a.pdf", paiId: "loja-a", driveId: "outro" },
      "drive-diferente",
    );
  });

  test("item inexistente e id malformado são negados", async () => {
    const { deps, armazenamento } = criarCenarioDeAcesso();
    const r = await conferirAcessoAoItem(
      deps,
      req("associado:assoc-a"),
      "nao-existe",
    );
    expect(r).toMatchObject({ tipo: "negado", motivo: "item-ausente" });

    for (const ruim of ["", "a/b", "a b", "../x", "a%2Fb", "x".repeat(257)]) {
      const m = await conferirAcessoAoItem(deps, req("admin"), ruim);
      expect(m).toEqual({ tipo: "negado", motivo: "formato" });
    }
    // O id malformado nem chega ao Graph.
    expect(armazenamento.chamadas).toEqual(["obterItem:nao-existe"]);
  });

  test("ancestral de outro drive quebra a cadeia", async () => {
    const { deps } = criarCenarioDeAcesso([
      { id: "pd", nome: "P", paiId: "loja-a", ehPasta: true, driveId: "outro" },
      { id: "arq-pd", nome: "x.pdf", paiId: "pd" },
    ]);
    const r = await conferirAcessoAoItem(
      deps,
      req("associado:assoc-a"),
      "arq-pd",
    );
    expect(r).toMatchObject({ tipo: "negado", motivo: "drive-diferente" });
  });

  test("erro do Graph sobe (a rota responde 502)", async () => {
    const { deps, armazenamento } = criarCenarioDeAcesso();
    armazenamento.falhar = new Error("graph fora do ar");
    await expect(
      conferirAcessoAoItem(deps, req("associado:assoc-a"), "a-relatorio"),
    ).rejects.toThrow();
  });
});

describe("conferirAcessoAoItem: sessão", () => {
  test("sem sessão: pede login, sem tocar no Graph", async () => {
    const { deps, armazenamento } = criarCenarioDeAcesso();
    const r = await conferirAcessoAoItem(deps, req(), "a-relatorio");
    expect(r).toEqual({ tipo: "sem-sessao", itemId: "a-relatorio" });
    expect(armazenamento.chamadas).toEqual([]);
  });

  test("falha ao ler a sessão nega", async () => {
    const { deps, sessao } = criarCenarioDeAcesso();
    sessao.falhar = true;
    const r = await conferirAcessoAoItem(deps, req("admin"), "a-relatorio");
    expect(r).toMatchObject({ tipo: "negado", motivo: "erro-na-sessao" });
  });

  test("associado sem id nega", async () => {
    const { deps } = criarCenarioDeAcesso();
    const r = await conferirAcessoAoItem(
      deps,
      req("associado:"),
      "a-relatorio",
    );
    expect(r).toMatchObject({ tipo: "negado" });
  });
});

describe("conferirAcessoAoItem: falha fechada contra portas que erram", () => {
  test("sessão de tipo desconhecido nega, sem consultar o vínculo", async () => {
    // Um vínculo que, como `where: { associadoId: undefined }` no Prisma,
    // devolve todas as pastas quando o id falta.
    const { deps, sessao, vinculo } = criarCenarioDeAcesso();
    let consultou = false;
    vinculo.pastasDoAssociado = async () => {
      consultou = true;
      return [{ itemId: "loja-b", driveId: DRIVE }];
    };
    for (const lida of [
      { tipo: "visitante" },
      { tipo: "associado", associadoId: 42 },
      { tipo: "associado" },
    ]) {
      sessao.ler = async () => lida as unknown as Sessao;
      const r = await conferirAcessoAoItem(deps, req("x"), "b-relatorio");
      expect(r).toMatchObject({ tipo: "negado", motivo: "erro-na-sessao" });
    }
    expect(consultou).toBe(false);
  });

  test("ancestrais fora de ordem (da raiz ao arquivo) negam, e Interno não vaza", async () => {
    const { deps, armazenamento } = criarCenarioDeAcesso();
    const antes = armazenamento.ancestrais.bind(armazenamento);
    armazenamento.ancestrais = async (d, id, l) =>
      (await antes(d, id, l))?.reverse() ?? null;
    for (const id of ["a-segredo", "a-relatorio"]) {
      const r = await conferirAcessoAoItem(deps, req("associado:assoc-a"), id);
      expect(r).toMatchObject({ tipo: "negado" });
    }
  });

  test("ancestrais que não começam no pai do arquivo negam", async () => {
    const { deps, armazenamento } = criarCenarioDeAcesso();
    // A cadeia de outro item (b-relatorio sob loja-b) devolvida para a-relatorio.
    armazenamento.ancestrais = async () => [
      { id: "loja-b", driveId: DRIVE, nome: "Loja B" },
      { id: PASTA_LOJAS, driveId: DRIVE, nome: "Lojas" },
    ];
    const r = await conferirAcessoAoItem(
      deps,
      req("associado:assoc-b"),
      "a-relatorio",
    );
    expect(r).toMatchObject({ tipo: "negado" });
  });

  test("vínculo com a raiz das lojas (ou acima) não abre todas as lojas", async () => {
    for (const pasta of [PASTA_LOJAS, "raiz"]) {
      const { deps, vinculo } = criarCenarioDeAcesso();
      vinculo.pastasDoAssociado = async () => [
        { itemId: pasta, driveId: DRIVE },
      ];
      for (const id of ["a-relatorio", "b-relatorio", "fora"]) {
        const r = await conferirAcessoAoItem(
          deps,
          req("associado:assoc-a"),
          id,
        );
        expect(r).toMatchObject({ tipo: "negado" });
      }
    }
  });

  test("Interno com caractere invisível ou de largura total ainda é Interno", async () => {
    for (const nome of ["Inter​no", "Ｉｎｔｅｒｎｏ", "Interno­"]) {
      const { deps } = criarCenarioDeAcesso([
        { id: "pasta-i", nome, paiId: "loja-a", ehPasta: true },
        { id: "arq-i", nome: "x.pdf", paiId: "pasta-i" },
      ]);
      const r = await conferirAcessoAoItem(
        deps,
        req("associado:assoc-a"),
        "arq-i",
      );
      expect(r).toMatchObject({ tipo: "negado", motivo: "interno" });
    }
  });
});

describe("conferirAcessoAoItem: variações do nome Interno", () => {
  const resultadoPara = async (nome: string) => {
    const { deps } = criarCenarioDeAcesso([
      { id: "pasta-i", nome, paiId: "loja-a", ehPasta: true },
      { id: "arq-i", nome: "x.pdf", paiId: "pasta-i" },
    ]);
    return conferirAcessoAoItem(deps, req("associado:assoc-a"), "arq-i");
  };

  test("pontuação, sublinhado, espaços e caixa ainda são Interno", async () => {
    const nomes = [
      "Interno.",
      "_Interno",
      "Interno ",
      "  interno",
      "INTERNO",
      "Ínterno",
      "Interno-",
      "-Interno-",
      "(Interno)",
      "Inter.no",
      "Inter no",
      "Interno	",
    ];
    for (const nome of nomes) {
      expect(await resultadoPara(nome), nome).toMatchObject({
        tipo: "negado",
        motivo: "interno",
      });
    }
  });

  test("decisão: Internos e Interno (2) NÃO são Interno e aparecem", async () => {
    // Só o nome inteiro conta (depois de tirar o que não é letra nem número).
    // "Internos" e "Interno (2)" são outras pastas: o associado as vê.
    for (const nome of ["Internos", "Interno (2)", "Interno 2", "Externo"]) {
      expect((await resultadoPara(nome)).tipo, nome).toBe("permitido");
    }
  });

  test("risco aceito: homóglifo cirílico não é detectado", async () => {
    // "Іnterno" com U+0406 (І cirílico) e "Interno" com U+043E (о) não viram
    // "interno". Registra o comportamento atual. A saída é marcar a pasta
    // restrita por id no banco, não por nome (cards #5 e #8).
    for (const nome of ["Іnterno", "Internо"]) {
      expect((await resultadoPara(nome)).tipo, nome).toBe("permitido");
    }
  });

  test("Interno fora da pasta ligada (acima dela) não afeta", async () => {
    // A pasta ligada (loja-c) está sob "Interno", que está sob a raiz das
    // lojas. O nome só vale entre o arquivo e a pasta ligada.
    const { deps, vinculo } = criarCenarioDeAcesso([
      { id: "acima", nome: "Interno", paiId: PASTA_LOJAS, ehPasta: true },
      { id: "loja-c", nome: "Loja C", paiId: "acima", ehPasta: true },
      { id: "c-rel", nome: "c.pdf", paiId: "loja-c" },
    ]);
    vinculo.pastasDoAssociado = async () => [
      { itemId: "loja-c", driveId: DRIVE },
    ];
    const r = await conferirAcessoAoItem(
      deps,
      req("associado:assoc-c"),
      "c-rel",
    );
    expect(r.tipo).toBe("permitido");
  });

  test("Interno acima da raiz das lojas também não afeta", async () => {
    const { deps } = criarCenarioDeAcesso();
    const antes = deps.armazenamento.ancestrais.bind(deps.armazenamento);
    deps.armazenamento.ancestrais = async (d, id, l) =>
      (await antes(d, id, l))?.map((p) =>
        p.id === "raiz" ? { ...p, nome: "Interno" } : p,
      ) ?? null;
    const r = await conferirAcessoAoItem(
      deps,
      req("associado:assoc-a"),
      "a-relatorio",
    );
    expect(r.tipo).toBe("permitido");
  });
});

describe("conferirAcessoAoItem: associado ligado a várias pastas", () => {
  const ordens: Record<string, PastaLigada[]> = {
    "A depois B": [
      { itemId: "loja-a", driveId: DRIVE },
      { itemId: "loja-b", driveId: DRIVE },
    ],
    "B depois A": [
      { itemId: "loja-b", driveId: DRIVE },
      { itemId: "loja-a", driveId: DRIVE },
    ],
    "outro drive e fora da raiz no meio": [
      { itemId: "loja-a", driveId: "outro-drive" },
      { itemId: "fora-da-raiz", driveId: DRIVE },
      { itemId: "loja-b", driveId: DRIVE },
      { itemId: "loja-a", driveId: DRIVE },
    ],
  };

  test.each(Object.keys(ordens))("%s: vê as duas lojas", async (ordem) => {
    const { deps, vinculo } = criarCenarioDeAcesso();
    vinculo.pastasDoAssociado = async () => ordens[ordem] ?? [];
    for (const id of ["a-relatorio", "a-foto", "b-relatorio"]) {
      const r = await conferirAcessoAoItem(deps, req("associado:multi"), id);
      expect(r.tipo, id).toBe("permitido");
    }
  });

  test.each(Object.keys(ordens))("%s: Interno segue negado", async (ordem) => {
    const { deps, vinculo } = criarCenarioDeAcesso();
    vinculo.pastasDoAssociado = async () => ordens[ordem] ?? [];
    const r = await conferirAcessoAoItem(
      deps,
      req("associado:multi"),
      "a-segredo",
    );
    expect(r).toMatchObject({ tipo: "negado", motivo: "interno" });
  });

  test("a pasta ligada fora da raiz das lojas não vale, mesmo com outras boas", async () => {
    const { deps, vinculo } = criarCenarioDeAcesso();
    vinculo.pastasDoAssociado = async () =>
      ordens["outro drive e fora da raiz no meio"] ?? [];
    const r = await conferirAcessoAoItem(deps, req("associado:multi"), "fora");
    expect(r).toMatchObject({ tipo: "negado", motivo: "fora-das-pastas" });
  });
});

describe("conferirAcessoAoItem: admin", () => {
  test("vê qualquer loja, inclusive Interno", async () => {
    const { deps } = criarCenarioDeAcesso();
    for (const id of ["a-relatorio", "b-relatorio", "a-segredo"]) {
      const r = await conferirAcessoAoItem(deps, req("admin"), id);
      expect(r.tipo).toBe("permitido");
    }
  });

  test("não vê o que está fora da raiz das lojas", async () => {
    const { deps } = criarCenarioDeAcesso();
    const r = await conferirAcessoAoItem(deps, req("admin"), "fora");
    expect(r).toMatchObject({ tipo: "negado", motivo: "fora-das-pastas" });
  });

  test("o resultado permitido traz a sessão e o nome do arquivo", async () => {
    const { deps } = criarCenarioDeAcesso();
    const associado = await conferirAcessoAoItem(
      deps,
      req("associado:assoc-a"),
      "a-relatorio",
    );
    expect(associado).toMatchObject({
      tipo: "permitido",
      sessao: { tipo: "associado", associadoId: "assoc-a" },
      nome: "Relatório.pdf",
    });
    const admin = await conferirAcessoAoItem(deps, req("admin"), "a-foto");
    expect(admin).toMatchObject({
      tipo: "permitido",
      sessao: { tipo: "admin" },
      nome: "Foto.jpg",
    });
  });

  test("o link do Graph vai só no resultado permitido", async () => {
    const { deps } = criarCenarioDeAcesso();
    const ok = await conferirAcessoAoItem(deps, req("admin"), "a-relatorio");
    expect(ok).toMatchObject({ driveId: DRIVE });
    const negado = await conferirAcessoAoItem(deps, req("admin"), "fora");
    expect(JSON.stringify(negado)).not.toContain("graph-teste");
  });

  test("admin com a raiz das lojas em outro drive: negado", async () => {
    const { deps, armazenamento } = criarCenarioDeAcesso();
    const antes = armazenamento.ancestrais.bind(armazenamento);
    armazenamento.ancestrais = async (d, id, l) =>
      (await antes(d, id, l))?.map((p) =>
        p.id === PASTA_LOJAS ? { ...p, driveId: "outro-drive" } : p,
      ) ?? null;
    const r = await conferirAcessoAoItem(deps, req("admin"), "a-relatorio");
    expect(r.tipo).toBe("negado");
  });

  test("admin com a raiz das lojas configurada em outro drive: negado", async () => {
    const { deps } = criarCenarioDeAcesso();
    const r = await conferirAcessoAoItem(
      { ...deps, driveId: "outro-drive" },
      req("admin"),
      "a-relatorio",
    );
    expect(r.tipo).toBe("negado");
  });
});
