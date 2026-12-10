import { describe, expect, test } from "vitest";

import { mapearCabecalho } from "@/lib/importacao/cabecalho";
import { PlanilhaRecusada } from "@/lib/importacao/tipos";

const COMPLETO = [
  "Nome do associado",
  "CNPJ",
  "Razão social",
  "Nome fantasia",
  "Cidade",
  "E-mails",
  "Pasta no SharePoint",
];

describe("mapearCabecalho", () => {
  test("reconhece o cabeçalho do modelo", () => {
    const { colunas, ignoradas } = mapearCabecalho(COMPLETO);
    expect(colunas).toEqual({
      associado: 0,
      cnpj: 1,
      razaoSocial: 2,
      nomeFantasia: 3,
      cidade: 4,
      emails: 5,
      pasta: 6,
    });
    expect(ignoradas).toEqual([]);
  });

  test("aceita outra ordem, sem acento, em maiúsculas e com sinônimos", () => {
    const { colunas } = mapearCabecalho([
      "PASTA",
      "email",
      "razao  social",
      "Associado",
      "cnpj da loja",
    ]);
    expect(colunas).toMatchObject({
      pasta: 0,
      emails: 1,
      razaoSocial: 2,
      associado: 3,
      cnpj: 4,
      nomeFantasia: null,
      cidade: null,
    });
  });

  test("ignora a coluna desconhecida e a repetida, e devolve o nome delas", () => {
    const { colunas, ignoradas } = mapearCabecalho([
      ...COMPLETO,
      "Telefone",
      "CNPJ",
    ]);
    expect(colunas.cnpj).toBe(1);
    expect(ignoradas).toEqual(["Telefone", "CNPJ"]);
  });

  test("nome fantasia e cidade são opcionais", () => {
    const { colunas } = mapearCabecalho([
      "Nome do associado",
      "CNPJ",
      "Razão social",
      "E-mails",
      "Pasta no SharePoint",
    ]);
    expect(colunas.nomeFantasia).toBeNull();
    expect(colunas.cidade).toBeNull();
  });

  test("recusa a planilha e lista as colunas obrigatórias que faltam", () => {
    const chamar = () => mapearCabecalho(["Nome do associado", "CNPJ"]);
    expect(chamar).toThrow(PlanilhaRecusada);
    try {
      chamar();
    } catch (erro) {
      const recusa = erro as PlanilhaRecusada;
      expect(recusa.codigo).toBe("colunas-faltando");
      expect(recusa.message).toContain("Razão social");
      expect(recusa.message).toContain("E-mails");
      expect(recusa.message).toContain("Pasta no SharePoint");
      expect(recusa.message).not.toContain("Nome do associado");
    }
  });

  test("recusa o cabeçalho que não é texto", () => {
    const chamar = () => mapearCabecalho([{ numero: "123" }, "CNPJ"]);
    expect(chamar).toThrow(PlanilhaRecusada);
  });
});
