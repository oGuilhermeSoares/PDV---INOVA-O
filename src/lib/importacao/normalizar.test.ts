import { describe, expect, test } from "vitest";

import {
  normalizarNomeDeAssociado,
  normalizarNomeDePasta,
} from "@/lib/importacao/normalizar";

describe("normalizarNomeDeAssociado", () => {
  test("tira acento, diferença de maiúsculas e espaços repetidos", () => {
    expect(normalizarNomeDeAssociado("  JOSÉ   da  Conceição ")).toBe(
      "jose da conceicao",
    );
  });

  test("tira a pontuação das pontas, mas não do meio", () => {
    expect(normalizarNomeDeAssociado("...Maria D'Ávila - ME;")).toBe(
      "maria d'avila - me",
    );
  });

  test("devolve vazio para texto sem letras nem números", () => {
    expect(normalizarNomeDeAssociado(" - ; ")).toBe("");
  });

  test("texto longo só de pontuação, e com uma letra no fim, é rápido e correto", () => {
    const pontuacao = "-".repeat(50_000);
    const comeco = performance.now();
    expect(normalizarNomeDeAssociado(pontuacao)).toBe("");
    expect(normalizarNomeDeAssociado(`${pontuacao}a${pontuacao}`)).toBe("a");
    expect(performance.now() - comeco).toBeLessThan(1000);
  });
});

describe("normalizarNomeDePasta", () => {
  test("tira acento e diferença de maiúsculas", () => {
    expect(normalizarNomeDePasta("FARMÁCIA São João")).toBe(
      "farmacia sao joao",
    );
  });

  test("trata espaço, hífen, sublinhado e ponto como um espaço só", () => {
    expect(normalizarNomeDePasta("Loja_A - Centro.2")).toBe("loja a centro 2");
    expect(normalizarNomeDePasta("Loja A – Centro")).toBe("loja a centro");
  });

  test("tira caracteres invisíveis e espaço sem quebra", () => {
    expect(normalizarNomeDePasta("Lo\u200Bja\u00A0A\uFEFF")).toBe("loja a");
  });

  test("compara formas decompostas e compostas do mesmo acento", () => {
    expect(normalizarNomeDePasta("Jose\u0301")).toBe(
      normalizarNomeDePasta("José"),
    );
  });
});
