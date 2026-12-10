import { describe, expect, test } from "vitest";

import { lerCsv } from "@/lib/importacao/ler-csv";
import { PlanilhaRecusada } from "@/lib/importacao/tipos";

const codificar = (texto: string) => new TextEncoder().encode(texto);

describe("lerCsv", () => {
  test("separa por ponto e vírgula", () => {
    expect(lerCsv(codificar("a;b;c\n1;2;3"))).toEqual([
      ["a", "b", "c"],
      ["1", "2", "3"],
    ]);
  });

  test("separa por vírgula e por tabulação", () => {
    expect(lerCsv(codificar("a,b\n1,2"))).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
    expect(lerCsv(codificar("a\tb\n1\t2"))).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  test("detecta o separador pela primeira linha, ignorando o que está entre aspas", () => {
    expect(lerCsv(codificar('"a,x";b;c\n1;2;3'))).toEqual([
      ["a,x", "b", "c"],
      ["1", "2", "3"],
    ]);
  });

  test("em caso de empate, vale o ponto e vírgula", () => {
    expect(lerCsv(codificar("a;b,c\n1;2,3"))).toEqual([
      ["a", "b,c"],
      ["1", "2,3"],
    ]);
  });

  test("remove o BOM do UTF-8", () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...codificar("a;b\n1;2")]);
    expect(lerCsv(bytes)[0]).toEqual(["a", "b"]);
  });

  test("trata aspas, aspas duplicadas e quebra de linha dentro da célula", () => {
    const texto = 'a;b\n"diz ""oi""";"linha 1\nlinha 2"\n';
    expect(lerCsv(codificar(texto))).toEqual([
      ["a", "b"],
      ['diz "oi"', "linha 1\nlinha 2"],
    ]);
  });

  test("aceita CRLF e LF, e ignora as linhas em branco do fim", () => {
    expect(lerCsv(codificar("a;b\r\n1;2\r\n\r\n\n"))).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  test("mantém uma linha em branco no meio, para o número da linha não deslocar", () => {
    expect(lerCsv(codificar("a;b\n\n1;2"))).toEqual([
      ["a", "b"],
      [""],
      ["1", "2"],
    ]);
  });

  test("lê windows-1252 quando o arquivo não é UTF-8 válido", () => {
    // "Razão;São" em windows-1252: ã = 0xE3.
    const bytes = new Uint8Array([
      0x52, 0x61, 0x7a, 0xe3, 0x6f, 0x3b, 0x53, 0xe3, 0x6f,
    ]);
    expect(lerCsv(bytes)).toEqual([["Razão", "São"]]);
  });

  test("lê UTF-8 com acentos", () => {
    expect(lerCsv(codificar("Razão social;Cidade\nÁgua;Maringá"))).toEqual([
      ["Razão social", "Cidade"],
      ["Água", "Maringá"],
    ]);
  });

  test("um arquivo vazio não tem linhas", () => {
    expect(lerCsv(new Uint8Array())).toEqual([]);
  });

  describe("aspas não fechadas", () => {
    const recusa = (texto: string) => {
      try {
        lerCsv(codificar(texto));
      } catch (erro) {
        return erro;
      }
      throw new Error("deveria recusar");
    };

    test("recusa a planilha, dizendo a linha em que a aspa abriu", () => {
      const erro = recusa('a;b\n1;2\n3;"sem fim;4\n5;6\n');
      expect(erro).toBeInstanceOf(PlanilhaRecusada);
      expect((erro as PlanilhaRecusada).codigo).toBe("ilegivel");
      expect((erro as PlanilhaRecusada).message).toContain("aspas");
      expect((erro as PlanilhaRecusada).message).toContain("linha 3");
    });

    test("a linha conta as quebras que vieram dentro de células com aspas", () => {
      const erro = recusa('a;b\n"x\ny";2\n3;"aberta');
      expect((erro as PlanilhaRecusada).message).toContain("linha 4");
    });

    test("aspas fechadas no fim do arquivo continuam valendo", () => {
      expect(lerCsv(codificar('a;b\n1;"fim"'))).toEqual([
        ["a", "b"],
        ["1", "fim"],
      ]);
    });
  });

  // O que o Excel faz com aspas fora do começo da célula.
  describe("aspas fora do começo da célula", () => {
    test("no meio de uma célula sem aspas, são caracteres literais", () => {
      expect(lerCsv(codificar('a;b;c\n1;x"y;z'))[1]).toEqual(["1", 'x"y', "z"]);
    });

    test("depois de espaços, a célula é sem aspas: a aspa é literal e o separador separa", () => {
      expect(lerCsv(codificar('a;b;c\n1; "x;y";z'))[1]).toEqual([
        "1",
        ' "x',
        'y"',
        "z",
      ]);
    });

    test("texto depois do fechamento das aspas é anexado ao que veio dentro delas", () => {
      expect(lerCsv(codificar('a;b\n"x"y;2'))[1]).toEqual(["xy", "2"]);
    });

    test("aspas duplicadas dentro de aspas seguem valendo", () => {
      expect(lerCsv(codificar('a\n"ele disse ""oi""!"'))[1]).toEqual([
        'ele disse "oi"!',
      ]);
    });
  });
});
