"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  criarAcoesDosFormularios,
  type EstadoDoFormulario,
  type ResultadoDaAcao,
} from "@/lib/cadastro/formularios";
import { cadastro } from "@/lib/cadastro/servidor";

// As Server Actions do cadastro de associados (card #7). Só entregam o
// formulário a `criarAcoesDosFormularios`, onde ficam a sessão e as regras. O
// CSRF fica por conta da checagem de Origin que o Next já faz nas Server
// Actions. Servem ao `useActionState`: recebem o estado anterior e o formulário.

const acoes = criarAcoesDosFormularios(cadastro);

/**
 * Depois de gravar, atualiza as páginas do cadastro e, se for o caso, manda a
 * pessoa para a página do associado. `redirect` lança um sinal do Next: fica
 * fora de qualquer `try`.
 */
function concluir({ estado, gravado, redirecionar }: ResultadoDaAcao) {
  if (!gravado) return estado;
  revalidatePath("/admin/associados", "layout");
  if (redirecionar) redirect(redirecionar);
  return estado;
}

export async function criarAssociado(
  _anterior: EstadoDoFormulario,
  dados: FormData,
): Promise<EstadoDoFormulario> {
  return concluir(await acoes.criarAssociado(dados));
}

export async function salvarAssociado(
  _anterior: EstadoDoFormulario,
  dados: FormData,
): Promise<EstadoDoFormulario> {
  return concluir(await acoes.salvarAssociado(dados));
}

export async function adicionarLoja(
  _anterior: EstadoDoFormulario,
  dados: FormData,
): Promise<EstadoDoFormulario> {
  return concluir(await acoes.adicionarLoja(dados));
}

export async function salvarLoja(
  _anterior: EstadoDoFormulario,
  dados: FormData,
): Promise<EstadoDoFormulario> {
  return concluir(await acoes.salvarLoja(dados));
}

export async function removerLoja(
  _anterior: EstadoDoFormulario,
  dados: FormData,
): Promise<EstadoDoFormulario> {
  return concluir(await acoes.removerLoja(dados));
}

export async function desativarAssociado(
  _anterior: EstadoDoFormulario,
  dados: FormData,
): Promise<EstadoDoFormulario> {
  return concluir(await acoes.desativar(dados));
}

export async function reativarAssociado(
  _anterior: EstadoDoFormulario,
  dados: FormData,
): Promise<EstadoDoFormulario> {
  return concluir(await acoes.reativar(dados));
}
