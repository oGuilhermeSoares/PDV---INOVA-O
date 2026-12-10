import { describe, expect, test } from "vitest";

import { lerXlsx } from "@/lib/importacao/ler-xlsx";
import { PlanilhaRecusada } from "@/lib/importacao/tipos";
import { criarXlsx } from "@/testes/xlsx";
import { criarZip } from "@/testes/zip";

describe("lerXlsx", () => {
  test("lê textos, em qualquer coluna", async () => {
    const { matriz } = await lerXlsx(
      criarXlsx([
        ["Nome do associado", "CNPJ"],
        ["Maria Silva", "11.222.333/0001-81"],
      ]),
    );
    expect(matriz).toEqual([
      ["Nome do associado", "CNPJ"],
      ["Maria Silva", "11.222.333/0001-81"],
    ]);
  });

  test("devolve o CNPJ numérico como número, sem perder dígitos", async () => {
    const { matriz } = await lerXlsx(
      criarXlsx([
        ["CNPJ"],
        [11222333000181],
        [{ numeroBruto: "1222333000181" }],
      ]),
    );
    expect(matriz[1][0]).toEqual({ numero: "11222333000181" });
    expect(matriz[2][0]).toEqual({ numero: "1222333000181" });
  });

  test("marca como ilegível o número em notação científica", async () => {
    const { matriz } = await lerXlsx(
      criarXlsx([["CNPJ"], [{ numeroBruto: "1.1222333000181E+13" }]]),
    );
    expect(matriz[1][0]).toEqual({ ilegivel: "notacao-cientifica" });
  });

  test("vale o valor da fórmula, nunca a fórmula", async () => {
    const { matriz } = await lerXlsx(
      criarXlsx([
        ["Nome"],
        [
          {
            formula: 'HYPERLINK("http://mal.example","clique")',
            valor: "Maria",
          },
        ],
      ]),
    );
    expect(matriz[1][0]).toBe("Maria");
  });

  test("data e booleano viram célula ilegível", async () => {
    const { matriz } = await lerXlsx(
      criarXlsx([
        ["a", "b"],
        [{ data: 45000 }, true],
      ]),
    );
    expect(matriz[1]).toEqual([{ ilegivel: "tipo" }, { ilegivel: "tipo" }]);
  });

  test("célula vazia vira texto vazio, e a linha em branco do meio continua", async () => {
    const { matriz } = await lerXlsx(
      criarXlsx([
        ["a", "b"],
        [null, null],
        ["x", null],
      ]),
    );
    expect(matriz).toEqual([
      ["a", "b"],
      ["", ""],
      ["x", ""],
    ]);
  });

  test("recusa um zip que não é uma planilha", async () => {
    const zip = criarZip([
      { nome: "qualquer.txt", dados: new TextEncoder().encode("oi") },
    ]);
    await expect(lerXlsx(zip)).rejects.toMatchObject({
      name: "PlanilhaRecusada",
      codigo: "ilegivel",
    });
  });

  test("lê a planilha gravada com descritor de dados (bit 3)", async () => {
    const { matriz } = await lerXlsx(
      criarXlsx([["Nome"], ["Maria"]], { descritor: true }),
    );
    expect(matriz).toEqual([["Nome"], ["Maria"]]);
  });

  // Sem a conferência, a biblioteca tenta montar 17 bilhões de células e o
  // processo do servidor morre sem memória (prova local: exit 134).
  test("recusa a célula em XFD1048576 antes de passá-la à biblioteca", async () => {
    const xlsx = criarXlsx([["Nome"]], {
      xmlExtraDaAba:
        '<row r="1048576"><c r="XFD1048576" t="inlineStr"><is><t>x</t></is></c></row>',
    });
    await expect(lerXlsx(xlsx)).rejects.toMatchObject({
      name: "PlanilhaRecusada",
      codigo: "dimensao",
    });
  });

  test("recusa o zip bomb antes de passá-lo à biblioteca", async () => {
    const zip = criarZip([
      {
        nome: "xl/worksheets/sheet1.xml",
        dados: new Uint8Array(30 * 1024 * 1024),
        deflate: true,
        tamanhoDeclarado: 10,
      },
    ]);
    const erro = await lerXlsx(zip).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(PlanilhaRecusada);
    expect((erro as PlanilhaRecusada).codigo).toBe("zip");
  });
});
