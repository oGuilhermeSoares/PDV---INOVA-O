import { describe, expect, test } from "vitest";

import {
  PASTA_DA_SECAO,
  ehSecaoDeEnvio,
  pastaDaSecaoCorresponde,
  tituloDaSecao,
} from "@/lib/envios/secoes";

describe("secoes", () => {
  test("a tabela única liga a seção à pasta", () => {
    expect(PASTA_DA_SECAO.antes).toBe("Fotos antes");
    expect(PASTA_DA_SECAO.depois).toBe("Fotos Depois");
  });

  test("só antes e depois são seções de envio", () => {
    expect(ehSecaoDeEnvio("antes")).toBe(true);
    expect(ehSecaoDeEnvio("depois")).toBe(true);
    expect(ehSecaoDeEnvio("estudo")).toBe(false);
    expect(ehSecaoDeEnvio("../")).toBe(false);
  });

  test("o nome da pasta é comparado sem acento nem caixa, como na tela da loja", () => {
    expect(pastaDaSecaoCorresponde("  FOTOS depois ", "depois")).toBe(true);
    expect(pastaDaSecaoCorresponde("Fotos Antes", "antes")).toBe(true);
    expect(pastaDaSecaoCorresponde("Fotos antes", "depois")).toBe(false);
    expect(pastaDaSecaoCorresponde("Interno", "antes")).toBe(false);
  });

  test("o título vai para o aviso da equipe", () => {
    expect(tituloDaSecao("depois")).toBe("Fotos depois");
  });
});
