import { describe, expect, test } from "vitest";

import { prepararSecoes } from "@/lib/area-do-associado/preparar-pastas";
import type { ArquivoDaLoja, PastaDaLoja } from "@/lib/loja";

const arq = (
  nome: string,
  atualizadoEm = "2026-10-01T10:00:00Z",
): ArquivoDaLoja => ({ id: `id-${nome}`, nome, atualizadoEm });

describe("prepararSecoes", () => {
  test("ignora lixo do sistema, temporários e nomes iniciados por ponto", () => {
    const pastas: PastaDaLoja[] = [
      {
        nome: "",
        arquivos: [
          arq("Relatório.pdf"),
          arq("~$Relatório.docx"),
          arq("Thumbs.db"),
          arq("thumbs.db"),
          arq(".DS_Store"),
          arq("desktop.ini"),
          arq(".oculto.pdf"),
        ],
      },
    ];
    const [secao] = prepararSecoes(pastas);
    expect(secao.arquivos.map((a) => a.nome)).toEqual(["Relatório.pdf"]);
  });

  test("pasta de nome iniciado por ponto não vira seção", () => {
    const secoes = prepararSecoes([{ nome: ".git", arquivos: [arq("a.pdf")] }]);
    expect(secoes.map((s) => s.id)).toEqual([
      "relatorios",
      "estudo",
      "antes",
      "depois",
    ]);
    expect(secoes.flatMap((s) => s.arquivos)).toEqual([]);
  });

  test("fotos ficam em ordem numérica por nome", () => {
    const secao = prepararSecoes([
      {
        nome: "Fotos antes",
        arquivos: [arq("Foto 10.jpg"), arq("Foto 2.jpg"), arq("Foto 1.jpg")],
      },
    ]).find((s) => s.id === "antes")!;
    expect(secao.arquivos.map((a) => a.nome)).toEqual([
      "Foto 1.jpg",
      "Foto 2.jpg",
      "Foto 10.jpg",
    ]);
  });

  test("documentos ficam do mais recente para o mais antigo", () => {
    const secao = prepararSecoes([
      {
        nome: "Estudos",
        arquivos: [
          arq("velho.pdf", "2026-01-01T00:00:00Z"),
          arq("novo.pdf", "2026-10-01T00:00:00Z"),
          arq("meio.pdf", "2026-05-01T00:00:00Z"),
        ],
      },
    ]).find((s) => s.id === "estudo")!;
    expect(secao.arquivos.map((a) => a.nome)).toEqual([
      "novo.pdf",
      "meio.pdf",
      "velho.pdf",
    ]);
  });

  test("nomes diferentes que viram o mesmo id de seção ficam com ids únicos", () => {
    const secoes = prepararSecoes([
      { nome: "日本", arquivos: [arq("a.pdf")] },
      { nome: "中文", arquivos: [arq("b.pdf")] },
    ]);
    expect(secoes).toHaveLength(6);
    expect(new Set(secoes.map((s) => s.id)).size).toBe(6);
  });

  test("a url, quando pedida, é a rota protegida pelo id do arquivo", () => {
    const [secao] = prepararSecoes(
      [{ nome: "", arquivos: [arq("a.pdf")] }],
      (id) => `/arquivos/${id}/ver`,
    );
    expect(secao.arquivos[0].url).toBe("/arquivos/id-a.pdf/ver");
  });
});

const arqComId = (
  id: string,
  nome: string,
  atualizadoEm = "2026-10-01T10:00:00Z",
) => ({ id, nome, atualizadoEm }) satisfies ArquivoDaLoja;

describe("prepararSecoes: seções sempre presentes", () => {
  test("só a raiz com o PDF: as quatro seções aparecem, as outras com texto de vazia", () => {
    const secoes = prepararSecoes([
      { nome: "", arquivos: [arq("Assessoria GC - Jumauti Ltda (1).pdf")] },
    ]);
    expect(secoes.map((s) => s.id)).toEqual([
      "relatorios",
      "estudo",
      "antes",
      "depois",
    ]);
    expect(secoes[0].arquivos).toHaveLength(1);
    for (const s of secoes.slice(1)) {
      expect(s.arquivos).toEqual([]);
      expect(s.vazia).not.toBe("");
    }
  });

  test("lista de pastas vazia ainda dá as quatro seções", () => {
    expect(prepararSecoes([]).map((s) => s.id)).toEqual([
      "relatorios",
      "estudo",
      "antes",
      "depois",
    ]);
  });

  test("uma pasta chamada Relatórios cai na seção relatorios, sem duplicar", () => {
    const secoes = prepararSecoes([
      { nome: "", arquivos: [arq("a.pdf")] },
      { nome: "Relatórios", arquivos: [arq("b.pdf")] },
    ]);
    expect(secoes.filter((s) => s.id === "relatorios")).toHaveLength(1);
    expect(secoes).toHaveLength(4);
    expect(secoes[0].arquivos.map((a) => a.nome).sort()).toEqual([
      "a.pdf",
      "b.pdf",
    ]);
  });

  test("a pasta extra vem depois das quatro", () => {
    const ids = prepararSecoes([{ nome: "Promoção", arquivos: [] }]).map(
      (s) => s.id,
    );
    expect(ids.slice(0, 4)).toEqual([
      "relatorios",
      "estudo",
      "antes",
      "depois",
    ]);
    expect(ids).toHaveLength(5);
  });
});

describe("prepararSecoes: fusão, ordem e lixo", () => {
  test("Antes + Fotos antes: o mesmo id de arquivo aparece uma vez só", () => {
    const secoes = prepararSecoes([
      {
        nome: "Antes",
        arquivos: [arqComId("1", "a.jpg"), arqComId("2", "b.jpg")],
      },
      {
        nome: "Fotos antes",
        arquivos: [arqComId("2", "b.jpg"), arqComId("3", "c.jpg")],
      },
    ]);
    const antes = secoes.find((s) => s.id === "antes")!;
    expect(antes.arquivos.map((a) => a.id)).toEqual(["1", "2", "3"]);
  });

  test("Estudo + Estudos viram uma seção só", () => {
    const secoes = prepararSecoes([
      { nome: "Estudo", arquivos: [arq("a.pdf")] },
      { nome: "Estudos", arquivos: [arq("b.pdf")] },
    ]);
    expect(secoes.filter((s) => s.id === "estudo")).toHaveLength(1);
    expect(secoes.find((s) => s.id === "estudo")!.arquivos).toHaveLength(2);
  });

  test("data inválida não lança e cai para o fim, em ordem de nome", () => {
    const [relatorios] = prepararSecoes([
      {
        nome: "",
        arquivos: [
          arqComId("1", "b.pdf", "isso não é data"),
          arqComId("2", "a.pdf", "isso não é data"),
          arqComId("3", "novo.pdf", "2026-10-01T00:00:00Z"),
        ],
      },
    ]);
    expect(relatorios.arquivos.map((a) => a.nome)).toEqual([
      "novo.pdf",
      "a.pdf",
      "b.pdf",
    ]);
  });

  test("IMG_1, IMG_2, IMG_10 em ordem natural", () => {
    const antes = prepararSecoes([
      {
        nome: "Fotos antes",
        arquivos: [arq("IMG_10.jpg"), arq("IMG_1.jpg"), arq("IMG_2.jpg")],
      },
    ]).find((s) => s.id === "antes")!;
    expect(antes.arquivos.map((a) => a.nome)).toEqual([
      "IMG_1.jpg",
      "IMG_2.jpg",
      "IMG_10.jpg",
    ]);
  });

  test("lixo some, mas 'a~$b.pdf' fica", () => {
    const [relatorios] = prepararSecoes([
      {
        nome: "",
        arquivos: [
          arq("~$x.docx"),
          arq("THUMBS.DB"),
          arq(".oculto.pdf"),
          arq("a~$b.pdf"),
        ],
      },
    ]);
    expect(relatorios.arquivos.map((a) => a.nome)).toEqual(["a~$b.pdf"]);
  });

  test.each(["constructor", "__proto__", "toString", "!!!", "日本語"])(
    "pasta %j vira seção própria, com o título original e id único",
    (nome) => {
      const secoes = prepararSecoes([{ nome, arquivos: [arq("a.pdf")] }]);
      expect(secoes).toHaveLength(5);
      expect(secoes[4].titulo).toBe(nome);
      expect(new Set(secoes.map((s) => s.id)).size).toBe(5);
    },
  );
});
