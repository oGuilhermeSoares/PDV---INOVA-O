import { describe, expect, test } from "vitest";

import { criarCasador } from "@/lib/importacao/casar-pastas";

const PASTAS = [
  { id: "p1", nome: "Farmácia São João - Centro" },
  { id: "p2", nome: "Drogaria Jumalti" },
  { id: "p3", nome: "Loja 12" },
  { id: "p4", nome: "loja_12" },
];

describe("criarCasador", () => {
  const casar = criarCasador(PASTAS);

  test("casa o nome exato", () => {
    expect(casar("Drogaria Jumalti")).toEqual({
      tipo: "casada",
      pasta: PASTAS[1],
    });
  });

  test("tolera acento, maiúsculas e separadores diferentes", () => {
    expect(casar("FARMACIA SAO JOAO – CENTRO")).toMatchObject({
      tipo: "casada",
      pasta: { id: "p1" },
    });
    expect(casar("drogaria_jumalti")).toMatchObject({
      tipo: "casada",
      pasta: { id: "p2" },
    });
  });

  test("não casa por parte do nome", () => {
    expect(casar("Drogaria")).toEqual({ tipo: "nao-encontrada" });
    expect(casar("Drogaria Jumalti Filial")).toEqual({
      tipo: "nao-encontrada",
    });
  });

  test("duas pastas com o mesmo nome normalizado são ambíguas", () => {
    expect(casar("Loja 12")).toEqual({ tipo: "ambigua", quantas: 2 });
  });

  test("nome em branco não casa com nada", () => {
    expect(casar("")).toEqual({ tipo: "nao-encontrada" });
    expect(casar(" - ")).toEqual({ tipo: "nao-encontrada" });
  });
});
