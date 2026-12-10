import "server-only";

import { DependenciasNaoConfiguradas } from "@/lib/acesso-a-arquivos/portas";
import type {
  GravadorDeAcessos,
  LeitorDeAcessos,
  LimpadorDeAcessos,
} from "@/lib/registro-de-acessos/portas";

// Onde o registro de acessos se liga ao banco (card #5). Hoje as fábricas
// lançam erro: o arquivo continua sendo entregue sem registrar, a tela do
// admin mostra "indisponível" e a rota de limpeza responde 503. As versões em
// memória ficam em `src/testes/registro-de-acessos-em-memoria.ts`, só para
// testes.

export const MESES_PADRAO_DE_REGISTRO = 12;

export function criarGravadorDeAcessos(): GravadorDeAcessos {
  throw new DependenciasNaoConfiguradas();
}

export function criarLeitorDeAcessos(): LeitorDeAcessos {
  throw new DependenciasNaoConfiguradas();
}

export function criarLimpadorDeAcessos(): LimpadorDeAcessos {
  throw new DependenciasNaoConfiguradas();
}

/**
 * `CRON_SECRET` e `REGISTRO_ACESSOS_MESES`. `@/lib/env` valida o ambiente ao
 * ser importado: importar só aqui deixa o `next build` rodar sem as variáveis.
 * Ambiente inválido deixa a limpeza fora do ar (503), nunca aberta.
 */
export async function lerConfiguracaoDoRegistro(): Promise<{
  cronSecret: string | undefined;
  meses: number;
}> {
  try {
    const { env } = await import("@/lib/env");
    return {
      cronSecret: env.CRON_SECRET,
      meses: env.REGISTRO_ACESSOS_MESES ?? MESES_PADRAO_DE_REGISTRO,
    };
  } catch {
    throw new DependenciasNaoConfiguradas();
  }
}
