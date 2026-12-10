import "server-only";

import {
  DependenciasNaoConfiguradas,
  type DependenciasDoCadastro,
  type LeitorDeSessaoDoAdmin,
  type RepositorioDoCadastro,
} from "@/lib/cadastro/portas";

// Onde o cadastro se liga ao resto do portal. Hoje as fábricas lançam erro, e
// as ações respondem 503. As versões em memória ficam em
// `src/testes/cadastro-em-memoria.ts` e servem só aos testes: nunca devem ser
// usadas aqui. Nenhuma variável de ambiente nova.

/** Card #6: a sessão do setor de PDV. */
export function criarLeitorDeSessaoDoAdmin(): LeitorDeSessaoDoAdmin {
  throw new DependenciasNaoConfiguradas();
}

/** Card #5: o repositório sobre o banco (Prisma, por `src/lib/db.ts`). */
export function criarRepositorioDoCadastro(): RepositorioDoCadastro {
  throw new DependenciasNaoConfiguradas();
}

export async function obterDependencias(): Promise<DependenciasDoCadastro> {
  // `@/lib/env` valida o ambiente ao ser importado. Importar só aqui, na hora
  // do pedido, deixa o `next build` rodar sem as variáveis. Ambiente inválido
  // também deixa o cadastro fora do ar (503), nunca aberto.
  try {
    await import("@/lib/env");
  } catch {
    throw new DependenciasNaoConfiguradas();
  }

  return {
    sessao: criarLeitorDeSessaoDoAdmin(),
    repositorio: criarRepositorioDoCadastro(),
  };
}
