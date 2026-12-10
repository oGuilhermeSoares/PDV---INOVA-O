import { describe, expect, test } from "vitest";

import { montarSecoes, type PastaDaLoja } from "@/lib/loja";

const pasta = (nome: string): PastaDaLoja => ({
  nome,
  arquivos: [{ id: nome || "raiz", nome: "a.jpg", atualizadoEm: "2026-10-01" }],
});

const titulos = (nomes: string[]) =>
  montarSecoes(nomes.map(pasta)).map((s) => s.titulo);

describe("montarSecoes: caso Jumalti", () => {
  test("raiz com o PDF, Estudos, Fotos antes e Fotos Depois, na ordem de 18/11", () => {
    const secoes = montarSecoes([
      {
        nome: "Fotos Depois",
        arquivos: [{ id: "4", nome: "d.jpeg", atualizadoEm: "2026-10-28" }],
      },
      {
        nome: "Fotos antes",
        arquivos: [{ id: "3", nome: "a.jpeg", atualizadoEm: "2026-08-10" }],
      },
      {
        nome: "Estudos",
        arquivos: [{ id: "2", nome: "BRICK.pdf", atualizadoEm: "2026-10-14" }],
      },
      {
        nome: "",
        arquivos: [
          {
            id: "1",
            nome: "Assessoria GC - Jumauti Ltda (1).pdf",
            atualizadoEm: "2026-10-28",
          },
        ],
      },
    ]);
    expect(secoes.map((s) => s.id)).toEqual([
      "relatorios",
      "estudo",
      "antes",
      "depois",
    ]);
    expect(secoes[0].arquivos[0].nome).toBe(
      "Assessoria GC - Jumauti Ltda (1).pdf",
    );
  });
});

describe("montarSecoes: variantes de nome", () => {
  test.each([
    ["Fotos Antes", "Fotos e vídeos: antes"],
    ["FOTOS ANTES", "Fotos e vídeos: antes"],
    ["fotos-antes", "Fotos e vídeos: antes"],
    ["Fotos_antes", "Fotos e vídeos: antes"],
    ["Fotos  antes", "Fotos e vídeos: antes"],
    ["Antes", "Fotos e vídeos: antes"],
    ["Fotos depois", "Fotos e vídeos: depois"],
    ["Depois", "Fotos e vídeos: depois"],
    ["Estudo", "Estudo de mercado"],
    ["Estudos", "Estudo de mercado"],
    ["Estudo de mercado", "Estudo de mercado"],
    ["Estudo de Mercado.", "Estudo de mercado"],
  ])("%j vira %j", (nome, titulo) => {
    expect(titulos([nome])).toEqual([titulo]);
  });

  test("variantes da mesma seção se juntam numa só", () => {
    const secoes = montarSecoes([pasta("Fotos antes"), pasta("fotos-antes")]);
    expect(secoes).toHaveLength(1);
    expect(secoes[0].arquivos).toHaveLength(2);
  });

  test.each(["Fotos antes 2", "Antes e depois", "Promoção de Outubro"])(
    "%j não casa: é seção própria no fim, com o nome original",
    (nome) => {
      const secoes = montarSecoes([pasta(nome), pasta("Estudos")]);
      expect(secoes.map((s) => s.titulo)).toEqual(["Estudo de mercado", nome]);
      expect(secoes[1].tipo).toBe("documentos");
    },
  );

  test("um nome só de pontuação não vira a raiz", () => {
    const secoes = montarSecoes([pasta("___"), pasta("")]);
    expect(secoes.map((s) => s.id)).toContain("relatorios");
    expect(secoes.find((s) => s.titulo === "___")).toBeDefined();
  });
});

describe("montarSecoes: Interno", () => {
  test.each(["Interno", "Interno.", "_Interno", "Ｉｎｔｅｒｎｏ", "INTERNO "])(
    "%j fica escondida",
    (nome) => {
      expect(titulos([nome])).toEqual([]);
    },
  );

  test.each(["Internos", "Interno 2"])("%j aparece", (nome) => {
    expect(titulos([nome])).toEqual([nome]);
  });
});
