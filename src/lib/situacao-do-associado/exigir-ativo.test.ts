import { describe, expect, test } from "vitest";

import { exigirAssociadoAtivo } from "@/lib/situacao-do-associado/exigir-ativo";
import { criarSituacaoEmMemoria } from "@/testes/situacao-do-associado-em-memoria";

describe("exigirAssociadoAtivo", () => {
  test("ativo passa", async () => {
    expect(await exigirAssociadoAtivo(criarSituacaoEmMemoria(), "a")).toEqual({
      ativo: true,
    });
  });

  test("desativado é negado", async () => {
    expect(
      await exigirAssociadoAtivo(criarSituacaoEmMemoria(["a"]), "a"),
    ).toEqual({ ativo: false, motivo: "associado-desativado" });
  });

  test("falha fechada: id desconhecido (fora do cadastro) nega", async () => {
    const s = criarSituacaoEmMemoria([], ["a"]);
    expect(await exigirAssociadoAtivo(s, "fantasma")).toEqual({
      ativo: false,
      motivo: "associado-desativado",
    });
  });

  test("falha fechada: erro na leitura nega", async () => {
    const s = criarSituacaoEmMemoria();
    s.falhar = true;
    expect(await exigirAssociadoAtivo(s, "a")).toEqual({
      ativo: false,
      motivo: "erro-na-situacao",
    });
  });

  test.each([undefined, null, "true", 1])(
    "falha fechada: resposta que não é `true` (%s) nega",
    async (valor) => {
      const s = { estaAtivo: async () => valor as unknown as boolean };
      expect((await exigirAssociadoAtivo(s, "a")).ativo).toBe(false);
    },
  );
});
