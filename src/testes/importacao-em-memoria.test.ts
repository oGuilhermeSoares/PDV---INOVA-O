import { describe, expect, test } from "vitest";

import {
  ConflitoNaGravacao,
  type AssociadoDoPlano,
} from "@/lib/importacao/portas";
import { cnpjDeTeste } from "@/testes/cnpj-de-teste";
import { criarBancoEmMemoria } from "@/testes/importacao-em-memoria";

// O dublê tem de se comportar como o banco: a pasta é única, e ligá-la a outro
// CNPJ é um conflito, não algo a ignorar em silêncio.

const CNPJ_A = cnpjDeTeste(1);
const CNPJ_B = cnpjDeTeste(2);

function associado(
  existenteId: string | null,
  cnpj: string,
  pastaId: string,
): AssociadoDoPlano {
  return {
    nome: "Marcos Prado",
    nomeNormalizado: "marcos prado",
    existenteId,
    emails: [],
    lojas: [
      {
        cnpj,
        razaoSocial: "Loja",
        nomeFantasia: null,
        cidade: null,
        pastaId,
        pastaNome: "Pasta",
        nova: true,
      },
    ],
  };
}

describe("o dublê do cadastro", () => {
  test("devolve, para cada pasta ligada, o associado e o CNPJ da loja dona", async () => {
    const banco = criarBancoEmMemoria();
    const id = banco.cadastrarAssociado("Marcos Prado");
    banco.cadastrarLoja(CNPJ_A, id, "p-1");

    const cadastro = await banco.cadastro.buscar({
      cnpjs: [CNPJ_A],
      nomesNormalizados: ["marcos prado"],
      pastaIds: ["p-1", "p-2"],
    });

    expect(cadastro.pastas.get("p-1")).toEqual({
      associadoId: id,
      cnpj: CNPJ_A,
    });
    expect(cadastro.pastas.has("p-2")).toBe(false);
  });
});

describe("o dublê do gravador respeita a unicidade da pasta", () => {
  test("ligar uma pasta já ligada a outro CNPJ do mesmo associado lança ConflitoNaGravacao", async () => {
    const banco = criarBancoEmMemoria();
    const id = banco.cadastrarAssociado("Marcos Prado");
    banco.cadastrarLoja(CNPJ_A, id, "p-1");

    await expect(
      banco.gravador.gravar({ associados: [associado(id, CNPJ_B, "p-1")] }),
    ).rejects.toBeInstanceOf(ConflitoNaGravacao);

    // Tudo ou nada: a loja nova não ficou para trás.
    expect(banco.lojas.has(CNPJ_B)).toBe(false);
    expect(banco.vinculos.get("p-1")?.cnpj).toBe(CNPJ_A);
  });

  test("a mesma pasta com o mesmo CNPJ é ignorada, sem conflito", async () => {
    const banco = criarBancoEmMemoria();
    const id = banco.cadastrarAssociado("Marcos Prado");
    banco.cadastrarLoja(CNPJ_A, id, "p-1");

    const resumo = await banco.gravador.gravar({
      associados: [associado(id, CNPJ_A, "p-1")],
    });
    expect(resumo.vinculosCriados).toBe(0);
    expect(banco.vinculos.size).toBe(1);
  });

  test("a mesma pasta para dois CNPJs dentro do mesmo plano também é conflito", async () => {
    const banco = criarBancoEmMemoria();
    const duas: AssociadoDoPlano = {
      ...associado(null, CNPJ_A, "p-1"),
      lojas: [
        ...associado(null, CNPJ_A, "p-1").lojas,
        ...associado(null, CNPJ_B, "p-1").lojas,
      ],
    };
    await expect(
      banco.gravador.gravar({ associados: [duas] }),
    ).rejects.toBeInstanceOf(ConflitoNaGravacao);
    expect(banco.lojas.size).toBe(0);
    expect(banco.associados.size).toBe(0);
  });
});
