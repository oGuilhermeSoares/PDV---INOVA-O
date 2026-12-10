import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "vitest";

import { analisar } from "@/lib/importacao/analisar";
import { lerPlanilha } from "@/lib/importacao/ler-planilha";
import { verificarZip } from "@/lib/importacao/verificar-zip";
import { criarBancoEmMemoria } from "@/testes/importacao-em-memoria";

// Planilha gerada de verdade pelo Microsoft Excel (automação COM), com dados
// fictícios: aba "Associados" (CNPJ de texto, CNPJ digitado como número, com e
// sem zero à esquerda) e uma segunda aba "Observações". Prova que a checagem do
// zip aceita o que o Excel grava, não só o que os nossos helpers geram.

const bytes = new Uint8Array(
  readFileSync(
    join(process.cwd(), "src/testes/fixtures/importacao-excel.xlsx"),
  ),
);
const arquivo = { nome: "importacao-excel.xlsx", bytes };

describe("planilha gerada pelo Excel", () => {
  test("passa pela verificação do zip", () => {
    expect(() => verificarZip(bytes)).not.toThrow();
  });

  test("lerPlanilha devolve o cabeçalho e as linhas, com o CNPJ numérico", async () => {
    const { matriz, avisos } = await lerPlanilha(arquivo);
    expect(matriz).toHaveLength(5);
    expect(matriz[0][0]).toBe("Nome do associado");
    expect(matriz[1][1]).toBe("11.222.333/0001-81");
    expect(matriz[2][1]).toEqual({ numero: "44555666000181" });
    expect(matriz[3][1]).toEqual({ numero: "1234567000195" });
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain("2 abas");
    expect(avisos[0]).toContain("Associados");
  });

  test("analisar aceita as 4 lojas e completa o CNPJ que o Excel cortou", async () => {
    const banco = criarBancoEmMemoria();
    const pastas = {
      listar: async () =>
        ["Exemplo Centro", "Exemplo Norte", "Modelo", "Farmácia Teste"].map(
          (nome, i) => ({ id: `pasta-${i}`, nome }),
        ),
    };
    const analise = await analisar(arquivo, {
      pastas,
      cadastro: banco.cadastro,
    });
    expect(analise.resumo).toMatchObject({
      total: 4,
      validas: 4,
      comErro: 0,
      associados: 3,
      lojasNovas: 4,
    });
    expect(analise.linhas.map((l) => l.dados.cnpj)).toEqual([
      "11222333000181",
      "44555666000181",
      "01234567000195",
      "77888999000181",
    ]);
    expect(analise.linhas[0].dados.emails).toEqual([
      "contato@example.com",
      "financeiro@example.com",
    ]);
    expect(analise.avisos).toHaveLength(1);
  });
});
