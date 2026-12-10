import "server-only";

import {
  DependenciasNaoConfiguradas,
  type CadastroExistente,
  type DependenciasDaImportacao,
  type GravadorDaImportacao,
  type LeitorDeSessaoDoAdmin,
  type LimitadorDeTaxa,
  type ListaDePastasDasLojas,
} from "@/lib/importacao/portas";

// Onde a importação se liga ao resto do portal. Hoje as fábricas lançam erro, e
// as ações respondem 503. As versões em memória ficam em
// `src/testes/importacao-em-memoria.ts` e servem só aos testes: nunca devem ser
// usadas aqui.

/** Card #6: a sessão do setor de PDV. */
export function criarLeitorDeSessaoDoAdmin(): LeitorDeSessaoDoAdmin {
  throw new DependenciasNaoConfiguradas();
}

/** Card #4: as subpastas diretas de `SHAREPOINT_PASTA_LOJAS_ID`, pelo Graph. */
export function criarListaDePastasDasLojas(): ListaDePastasDasLojas {
  throw new DependenciasNaoConfiguradas();
}

/** Cards #5, #7 e #8: o que já está cadastrado. */
export function criarCadastroExistente(): CadastroExistente {
  throw new DependenciasNaoConfiguradas();
}

/** Cards #5, #7 e #8: a gravação numa transação só. */
export function criarGravadorDaImportacao(): GravadorDaImportacao {
  throw new DependenciasNaoConfiguradas();
}

/** Card #10: o limite de taxa, compartilhado com a entrada do associado. */
export function criarLimitadorDeTaxa(): LimitadorDeTaxa {
  throw new DependenciasNaoConfiguradas();
}

export async function obterDependencias(): Promise<DependenciasDaImportacao> {
  // `@/lib/env` valida o ambiente ao ser importado. Importar só aqui, na hora
  // do pedido, deixa o `next build` rodar sem as variáveis. Ambiente inválido
  // também deixa a importação fora do ar (503), nunca aberta.
  let driveId: string | undefined;
  let pastaLojasId: string | undefined;
  try {
    const { env } = await import("@/lib/env");
    driveId = env.SHAREPOINT_DRIVE_ID;
    pastaLojasId = env.SHAREPOINT_PASTA_LOJAS_ID;
  } catch {
    throw new DependenciasNaoConfiguradas();
  }
  if (!driveId || !pastaLojasId) throw new DependenciasNaoConfiguradas();

  return {
    sessao: criarLeitorDeSessaoDoAdmin(),
    pastas: criarListaDePastasDasLojas(),
    cadastro: criarCadastroExistente(),
    gravador: criarGravadorDaImportacao(),
    limitador: criarLimitadorDeTaxa(),
  };
}
