import { describe, expect, test } from "vitest";

import {
  CARACTERES_MAXIMOS_POR_CELULA,
  COLUNAS_MAXIMAS,
  LINHAS_MAXIMAS,
  TAMANHO_MAXIMO_DO_ARQUIVO,
} from "@/lib/importacao/limites";
import { lerPlanilha } from "@/lib/importacao/ler-planilha";
import { PlanilhaRecusada, type CodigoDaRecusa } from "@/lib/importacao/tipos";
import { criarXlsx } from "@/testes/xlsx";

const codificar = (texto: string) => new TextEncoder().encode(texto);

async function codigoDaRecusa(
  nome: string,
  bytes: Uint8Array,
): Promise<CodigoDaRecusa> {
  const erro = await lerPlanilha({ nome, bytes }).catch((e: unknown) => e);
  expect(erro).toBeInstanceOf(PlanilhaRecusada);
  return (erro as PlanilhaRecusada).codigo;
}

describe("lerPlanilha", () => {
  test("lê um .csv e apara os espaços das células", async () => {
    const { matriz } = await lerPlanilha({
      nome: "associados.csv",
      bytes: codificar("a;b\n  1 ; 2  "),
    });
    expect(matriz).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  test("lê um .xlsx, e a extensão vale em maiúsculas", async () => {
    const { matriz } = await lerPlanilha({
      nome: "ASSOCIADOS.XLSX",
      bytes: criarXlsx([["a"], ["x"]]),
    });
    expect(matriz).toEqual([["a"], ["x"]]);
  });

  test("recusa outras extensões", async () => {
    expect(await codigoDaRecusa("a.xls", codificar("a;b\n1;2"))).toBe(
      "extensao",
    );
    expect(await codigoDaRecusa("a.csv.exe", codificar("a;b\n1;2"))).toBe(
      "extensao",
    );
    expect(await codigoDaRecusa("semextensao", codificar("a;b\n1;2"))).toBe(
      "extensao",
    );
  });

  test("recusa um .xlsx que não começa com a assinatura do zip", async () => {
    expect(await codigoDaRecusa("a.xlsx", codificar("a;b\n1;2"))).toBe(
      "conteudo",
    );
  });

  test("recusa um .csv que é um zip ou tem byte nulo", async () => {
    expect(await codigoDaRecusa("a.csv", criarXlsx([["a"], ["x"]]))).toBe(
      "conteudo",
    );
    expect(
      await codigoDaRecusa("a.csv", new Uint8Array([97, 59, 0, 98, 10])),
    ).toBe("conteudo");
  });

  test("recusa arquivo acima de 800 KB", async () => {
    const grande = new Uint8Array(TAMANHO_MAXIMO_DO_ARQUIVO + 1).fill(97);
    expect(await codigoDaRecusa("a.csv", grande)).toBe("tamanho");
  });

  test("recusa mais de 1000 linhas de dados", async () => {
    const linhas = Array.from({ length: LINHAS_MAXIMAS + 1 }, () => "x;y");
    expect(
      await codigoDaRecusa("a.csv", codificar(["a;b", ...linhas].join("\n"))),
    ).toBe("linhas");
  });

  test("aceita exatamente 1000 linhas de dados", async () => {
    const linhas = Array.from({ length: LINHAS_MAXIMAS }, () => "x;y");
    const { matriz } = await lerPlanilha({
      nome: "a.csv",
      bytes: codificar(["a;b", ...linhas].join("\n")),
    });
    expect(matriz).toHaveLength(LINHAS_MAXIMAS + 1);
  });

  test("recusa mais de 30 colunas", async () => {
    const cabecalho = Array.from(
      { length: COLUNAS_MAXIMAS + 1 },
      (_, i) => `c${i}`,
    ).join(";");
    expect(await codigoDaRecusa("a.csv", codificar(`${cabecalho}\nx`))).toBe(
      "colunas",
    );
  });

  test("a célula com mais de 500 caracteres vira célula ilegível", async () => {
    const longa = "x".repeat(CARACTERES_MAXIMOS_POR_CELULA + 1);
    const { matriz } = await lerPlanilha({
      nome: "a.csv",
      bytes: codificar(`a;b\n${longa};ok`),
    });
    expect(matriz[1]).toEqual([{ ilegivel: "longa" }, "ok"]);
  });

  test("recusa a planilha sem nenhuma linha de dados", async () => {
    expect(await codigoDaRecusa("a.csv", codificar("a;b\n"))).toBe("vazia");
    expect(await codigoDaRecusa("a.csv", new Uint8Array())).toBe("vazia");
    expect(await codigoDaRecusa("a.csv", codificar("a;b\n;\n;"))).toBe("vazia");
  });

  test("ignora as linhas em branco do fim, mas guarda as do meio", async () => {
    const { matriz } = await lerPlanilha({
      nome: "a.csv",
      bytes: codificar("a;b\n1;2\n;\n3;4\n;\n;"),
    });
    expect(matriz).toHaveLength(4);
    expect(matriz[2]).toEqual(["", ""]);
  });

  describe("planilha .xlsx com várias abas", () => {
    test("lê só a primeira aba e avisa das outras, com o nome da lida", async () => {
      const { matriz, avisos } = await lerPlanilha({
        nome: "a.xlsx",
        bytes: criarXlsx([["a"], ["da primeira"]], {
          nomeDaAba: "Lojas",
          outrasAbas: [
            { nome: "Rascunho", linhas: [["z"], ["da segunda"]] },
            { nome: "Backup", linhas: [["y"]] },
          ],
        }),
      });
      expect(matriz).toEqual([["a"], ["da primeira"]]);
      expect(avisos).toEqual([
        "A planilha tem 3 abas; só a primeira foi lida: Lojas.",
      ]);
    });

    test("uma aba só não avisa nada", async () => {
      const { avisos } = await lerPlanilha({
        nome: "a.xlsx",
        bytes: criarXlsx([["a"], ["x"]]),
      });
      expect(avisos).toEqual([]);
    });

    test("o CSV não tem aviso de abas", async () => {
      const { avisos } = await lerPlanilha({
        nome: "a.csv",
        bytes: codificar("a;b\n1;2"),
      });
      expect(avisos).toEqual([]);
    });
  });

  test("célula mesclada: só a primeira célula do intervalo tem valor, as outras ficam vazias", async () => {
    const { matriz } = await lerPlanilha({
      nome: "a.xlsx",
      bytes: criarXlsx(
        [
          ["Nome", "Cidade"],
          ["Maria", "Maringá"],
          [null, "Londrina"],
        ],
        { mesclar: ["A2:A3"] },
      ),
    });
    expect(matriz[1]).toEqual(["Maria", "Maringá"]);
    expect(matriz[2]).toEqual(["", "Londrina"]);
  });
});
