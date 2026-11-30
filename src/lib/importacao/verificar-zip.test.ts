import { describe, expect, test } from "vitest";

import { PlanilhaRecusada } from "@/lib/importacao/tipos";
import { verificarZip } from "@/lib/importacao/verificar-zip";
import { criarXlsx } from "@/testes/xlsx";
import { criarZip } from "@/testes/zip";

const codificar = (texto: string) => new TextEncoder().encode(texto);
const MB = 1024 * 1024;

function recusa(bytes: Uint8Array): PlanilhaRecusada {
  try {
    verificarZip(bytes);
  } catch (erro) {
    if (erro instanceof PlanilhaRecusada) return erro;
    throw erro;
  }
  throw new Error("o zip deveria ter sido recusado");
}

describe("verificarZip", () => {
  test("aceita uma planilha pequena", () => {
    expect(() => verificarZip(criarXlsx([["a", "b"]]))).not.toThrow();
  });

  test("recusa o que não é zip", () => {
    expect(recusa(codificar("isto não é um zip")).codigo).toBe("zip");
    expect(recusa(new Uint8Array()).codigo).toBe("zip");
  });

  test("recusa um zip cortado no meio", () => {
    const inteiro = criarXlsx([["a", "b"]]);
    expect(recusa(inteiro.slice(0, inteiro.length - 10)).codigo).toBe("zip");
  });

  test("recusa quando a soma dos tamanhos declarados passa de 20 MB", () => {
    const zip = criarZip([
      { nome: "a.xml", dados: codificar("x"), tamanhoDeclarado: 12 * MB },
      { nome: "b.xml", dados: codificar("y"), tamanhoDeclarado: 12 * MB },
    ]);
    expect(recusa(zip).codigo).toBe("zip");
  });

  test("aceita quando a soma fica abaixo de 20 MB", () => {
    const dados = new Uint8Array(1 * MB);
    const zip = criarZip([{ nome: "a.xml", dados, deflate: true }]);
    expect(() => verificarZip(zip)).not.toThrow();
  });

  test("recusa o zip que declara pouco e descompacta muito (zip bomb)", () => {
    const dados = new Uint8Array(30 * MB);
    const zip = criarZip([
      { nome: "a.xml", dados, deflate: true, tamanhoDeclarado: 100 },
    ]);
    expect(zip.byteLength).toBeLessThan(100 * 1024);
    expect(recusa(zip).codigo).toBe("zip");
  });

  test("recusa o zip que declara um tamanho diferente do real", () => {
    const zip = criarZip([
      {
        nome: "a.xml",
        dados: codificar("abcdef"),
        deflate: true,
        tamanhoDeclarado: 3,
      },
    ]);
    expect(recusa(zip).codigo).toBe("zip");
  });

  test("recusa método de compressão que a importação não aceita", () => {
    const zip = criarZip([
      { nome: "a.xml", dados: codificar("abc"), metodo: 12 },
    ]);
    expect(recusa(zip).codigo).toBe("zip");
  });

  // A biblioteca lê os cabeçalhos locais em sequência, sem olhar o diretório
  // central: o que só existe ali escaparia da conferência.
  test("recusa entrada local escondida do diretório central", () => {
    const zip = criarZip([
      {
        nome: "xl/worksheets/sheet1.xml",
        dados: new Uint8Array(1 * MB),
        deflate: true,
        escondida: true,
      },
      { nome: "a.xml", dados: codificar("x"), deflate: true },
    ]);
    expect(recusa(zip).codigo).toBe("zip");
  });

  test("recusa cabeçalho local que declara tamanho diferente do central", () => {
    // A biblioteca aloca o tamanho do cabeçalho local: 4 GB por um arquivo de 1 KB.
    const zip = criarZip([
      {
        nome: "a.xml",
        dados: codificar("abc"),
        deflate: true,
        tamanhoLocal: 0xfffffff0,
      },
    ]);
    expect(recusa(zip).codigo).toBe("zip");
  });

  test("recusa bytes soltos entre a última entrada e o diretório", () => {
    const inteiro = criarXlsx([["a"]]);
    const vista = new DataView(inteiro.buffer);
    const fim = inteiro.length - 22;
    const inicio = vista.getUint32(fim + 16, true);
    // Desloca o diretório 4 bytes para frente, deixando lixo antes dele.
    const comLixo = new Uint8Array(inteiro.length + 4);
    comLixo.set(inteiro.subarray(0, inicio));
    comLixo.set([0x50, 0x4b, 0x03, 0x04], inicio);
    comLixo.set(inteiro.subarray(inicio), inicio + 4);
    new DataView(comLixo.buffer).setUint32(fim + 4 + 16, inicio + 4, true);
    expect(recusa(comLixo).codigo).toBe("zip");
  });

  test("aceita entradas com descritor de dados (bit 3)", () => {
    expect(() =>
      verificarZip(criarXlsx([["a", "b"]], { descritor: true })),
    ).not.toThrow();
  });

  test("recusa descritor cuja assinatura aparece dentro dos dados", () => {
    // O leitor em fluxo pararia na assinatura falsa, no meio dos dados.
    const zip = criarZip([
      {
        nome: "a.xml",
        dados: Uint8Array.from([0x50, 0x4b, 0x07, 0x08, 1, 2, 3]),
        descritor: true,
      },
    ]);
    expect(recusa(zip).codigo).toBe("zip");
  });

  describe("endereços das células", () => {
    const aba = (xml: string) => criarXlsx([["a"]], { xmlExtraDaAba: xml });
    const celula = (r: string) =>
      `<row r="2"><c r="${r}" t="inlineStr"><is><t>x</t></is></c></row>`;

    test("recusa célula na última coluna e linha do Excel", () => {
      expect(recusa(aba(celula("XFD1048576"))).codigo).toBe("dimensao");
    });

    test("recusa linha com número gigante, também em notação científica", () => {
      expect(recusa(aba('<row r="1e9"/>')).codigo).toBe("dimensao");
      expect(recusa(aba('<row r="Infinity"/>')).codigo).toBe("dimensao");
    });

    test("recusa endereço escrito com referência numérica ou prefixo", () => {
      // &#49;&#48;... decodifica para 1000000000.
      const mil = "&#49;" + "&#48;".repeat(9);
      expect(recusa(aba(`<row r="${mil}"/>`)).codigo).toBe("dimensao");
      expect(recusa(aba(`<x:row x:r='5000000'/>`)).codigo).toBe("dimensao");
    });

    test("recusa a área grande demais, mesmo com linha e coluna no limite", () => {
      // 100 000 linhas x coluna ZZ (702): passa de 2 milhões de células.
      expect(recusa(aba(celula("ZZ100000"))).codigo).toBe("dimensao");
    });

    test("aceita a planilha do tamanho permitido, com folga de formatação", () => {
      expect(() => verificarZip(aba(celula("AD1001")))).not.toThrow();
      expect(() => verificarZip(aba('<row r="5000"/>'))).not.toThrow();
    });
  });

  test("recusa zip com entradas demais", () => {
    const entradas = Array.from({ length: 201 }, (_, i) => ({
      nome: `e${i}.xml`,
      dados: codificar("x"),
    }));
    expect(recusa(criarZip(entradas)).codigo).toBe("zip");
  });
});
