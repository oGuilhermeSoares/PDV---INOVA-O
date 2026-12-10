import "server-only";

import {
  DependenciasNaoConfiguradas,
  type ArmazenamentoDeLeitura,
  type DependenciasDeAcesso,
  type LeitorDeSessao,
  type VinculoDePastas,
} from "@/lib/acesso-a-arquivos/portas";
import { criarSituacaoDoAssociado } from "@/lib/situacao-do-associado/dependencias";

// Onde o acesso aos arquivos se liga ao resto do portal. Hoje as fábricas
// lançam erro, e as rotas respondem 503. As versões em memória ficam em
// `src/testes/acesso-a-arquivos-em-memoria.ts` e servem só aos testes: nunca
// devem ser usadas aqui.

/** Cards #6 e #10: lê a sessão do associado ou do setor. */
export function criarLeitorDeSessao(): LeitorDeSessao {
  throw new DependenciasNaoConfiguradas();
}

/** Cards #5 e #8: as pastas do SharePoint ligadas a cada associado. */
export function criarVinculoDePastas(): VinculoDePastas {
  throw new DependenciasNaoConfiguradas();
}

/** Cards #3 e #4: leitura de itens, ancestrais e miniaturas pelo Graph. */
export function criarArmazenamentoDeLeitura(): ArmazenamentoDeLeitura {
  throw new DependenciasNaoConfiguradas();
}

export async function obterDependencias(): Promise<DependenciasDeAcesso> {
  // `@/lib/env` valida o ambiente ao ser importado. Importar só aqui, na hora
  // do pedido, deixa o `next build` rodar sem as variáveis. Ambiente inválido
  // também deixa o acesso fora do ar (503), nunca aberto.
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
    sessao: criarLeitorDeSessao(),
    situacao: criarSituacaoDoAssociado(),
    vinculo: criarVinculoDePastas(),
    armazenamento: criarArmazenamentoDeLeitura(),
    driveId,
    pastaLojasId,
  };
}
