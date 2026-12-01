import { describe, expect, test, vi } from "vitest";

// A primeira chamada importa o ambiente e as telas, o que demora numa máquina
// carregada.
vi.setConfig({ testTimeout: 30_000 });

// `server-only` falha fora do servidor do Next; nos testes, vira vazio.
vi.mock("server-only", () => ({}));

const { redirect, revalidatePath } = vi.hoisted(() => ({
  redirect: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("next/cache", () => ({ revalidatePath }));

import {
  adicionarLoja,
  criarAssociado,
  desativarAssociado,
  reativarAssociado,
  removerLoja,
  salvarAssociado,
  salvarLoja,
} from "@/app/admin/associados/acoes";
import { MENSAGENS } from "@/lib/cadastro/mensagens";

function formulario(campos: Record<string, string>) {
  const dados = new FormData();
  for (const [nome, valor] of Object.entries(campos)) dados.set(nome, valor);
  return dados;
}

const NOVO = formulario({
  nome: "Rede Jumauti",
  emails: "dono@jumauti.com.br",
  cnpj: "11.222.333/0001-81",
  razaoSocial: "Drogaria Jumauti Ltda",
});

const INDISPONIVEL = {
  aviso: { tom: "atencao", texto: MENSAGENS.naoDisponivel },
};

describe("ações do cadastro, enquanto os cards #5 e #6 não chegam", () => {
  test("todas respondem que o cadastro não está disponível, sem redirecionar", async () => {
    const dados = formulario({ associadoId: "a", lojaId: "l" });
    const estados = await Promise.all([
      criarAssociado({}, NOVO),
      salvarAssociado({}, dados),
      adicionarLoja({}, NOVO),
      salvarLoja({}, dados),
      removerLoja({}, dados),
      desativarAssociado({}, dados),
      reativarAssociado({}, dados),
    ]);
    for (const estado of estados) expect(estado).toMatchObject(INDISPONIVEL);
    expect(redirect).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  test("os dados digitados voltam para a tela", async () => {
    const estado = await criarAssociado({}, NOVO);
    expect(estado.valores).toMatchObject({ nome: "Rede Jumauti" });
  });
});
