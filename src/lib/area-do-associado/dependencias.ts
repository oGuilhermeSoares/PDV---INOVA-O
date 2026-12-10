import "server-only";

import { criarLeitorDeSessao } from "@/lib/acesso-a-arquivos/dependencias";
import { DependenciasNaoConfiguradas } from "@/lib/acesso-a-arquivos/portas";
import type {
  DependenciasDaArea,
  LeitorDeConteudo,
  LojasDoAssociado,
} from "@/lib/area-do-associado/portas";

// Onde a área do associado se liga ao resto do portal. Hoje as fábricas lançam
// erro, e as páginas mostram "ainda não disponível". As versões em memória
// ficam em `src/testes/area-do-associado-em-memoria.ts` e servem só aos
// testes: nunca devem ser usadas aqui.

/** Cards #5 e #8: as lojas (id, nome e pasta) de cada associado. */
export function criarLojasDoAssociado(): LojasDoAssociado {
  throw new DependenciasNaoConfiguradas();
}

/** Card #4: lê as pastas de uma loja pelo Graph. */
export function criarLeitorDeConteudo(): LeitorDeConteudo {
  throw new DependenciasNaoConfiguradas();
}

export async function obterDependenciasDaArea(): Promise<DependenciasDaArea> {
  // A sessão é a mesma do acesso aos arquivos (cards #6 e #10).
  return {
    sessao: criarLeitorDeSessao(),
    lojas: criarLojasDoAssociado(),
    conteudo: criarLeitorDeConteudo(),
  };
}
