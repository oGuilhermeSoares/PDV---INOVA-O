import "server-only";

import { env } from "@/lib/env";
import {
  DependenciasNaoConfiguradas,
  type ArmazenamentoDeEnvios,
  type AvisoDoLote,
  type ChecagemDeAcessoDoEnvio,
  type DependenciasDoEnvio,
  type LimitadorDeTaxa,
  type RepositorioDeArquivosEnviados,
} from "@/lib/envios/portas";

// Onde o envio se liga ao resto do portal. Hoje as fábricas lançam erro, e as
// rotas respondem 503. As versões em memória ficam em
// `src/testes/envios-em-memoria.ts` e servem só aos testes: nunca devem ser
// usadas aqui.

/** Cards #3 e #4: pasta da seção, sessão de envio e conferência, pelo Graph. */
export function criarArmazenamentoDeEnvios(): ArmazenamentoDeEnvios {
  throw new DependenciasNaoConfiguradas();
}

/** Cards #10 e #12: descobre a sessão e a loja do usuário. */
export function criarChecagemDeAcessoDoEnvio(): ChecagemDeAcessoDoEnvio {
  throw new DependenciasNaoConfiguradas();
}

/** Card #5: grava cada arquivo enviado (banco ou listas do SharePoint). */
export function criarRepositorioDeArquivosEnviados(): RepositorioDeArquivosEnviados {
  throw new DependenciasNaoConfiguradas();
}

/** Armazenamento compartilhado com o login do card #10 (hoje, nenhum). */
export function criarLimitadorDeTaxa(): LimitadorDeTaxa {
  throw new DependenciasNaoConfiguradas();
}

/** Card #21: o e-mail único do lote para a equipe. */
export function criarAvisoDoLote(): AvisoDoLote {
  throw new DependenciasNaoConfiguradas();
}

export function obterDependencias(): DependenciasDoEnvio {
  // Sem o segredo não há como assinar o token: o envio fica fora do ar.
  const segredo = env.ENVIO_SEGREDO;
  if (!segredo) throw new DependenciasNaoConfiguradas();

  return {
    segredo,
    origemDoPortal: env.APP_URL,
    checagem: criarChecagemDeAcessoDoEnvio(),
    armazenamento: criarArmazenamentoDeEnvios(),
    repositorio: criarRepositorioDeArquivosEnviados(),
    limitador: criarLimitadorDeTaxa(),
    aviso: criarAvisoDoLote(),
  };
}
