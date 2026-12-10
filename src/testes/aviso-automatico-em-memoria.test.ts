import { describe, expect, test } from "vitest";

import { criarRepositorioEmMemoria } from "@/testes/aviso-automatico-em-memoria";
import { testarContratoDoRepositorio } from "@/testes/contrato-do-repositorio-de-avisos";

// O dublê tem de cumprir o mesmo contrato que o repositório real (#5/#22).
testarContratoDoRepositorio(async () => {
  const repositorio = criarRepositorioEmMemoria();
  return {
    repositorio,
    estadoDe: async (id) =>
      repositorio.lotes.find((l) => l.id === id)?.estado ?? null,
    lotesDe: async (associadoId) =>
      structuredClone(
        repositorio.lotes.filter((l) => l.associadoId === associadoId),
      ),
  };
});

describe("dublê em memória", () => {
  test("a suíte de contrato está ligada", () => {
    expect(criarRepositorioEmMemoria().lotes).toEqual([]);
  });
});
