import "server-only";

import type { RegraDoLote } from "@/lib/aviso-automatico/lote";
import {
  DependenciasNaoConfiguradas,
  type DetectorDeMudancas,
  type EnviadorDeAvisos,
  type LeitorDeAssociados,
  type LeitorDeSessaoDoAdmin,
  type PastasDasLojas,
  type PreferenciasDeAviso,
  type RegistroDeAvisosEnviados,
  type RepositorioDeAvisos,
  type Visibilidade,
} from "@/lib/aviso-automatico/portas";
import type {
  ConfiguracaoDoAviso,
  PecasDaVerificacao,
} from "@/lib/aviso-automatico/rota-de-verificacao";

// Onde o aviso automático se liga ao resto do portal. Hoje as fábricas lançam
// `DependenciasNaoConfiguradas`: a rota de cron responde 503 e o interruptor
// mostra "indisponível". Cada uma sai deste estado no card indicado. As
// versões em memória ficam em `src/testes/aviso-automatico-em-memoria.ts`, só
// para testes.

export const SILENCIO_PADRAO_EM_MINUTOS = 60;
export const ESPERA_MAXIMA_PADRAO_EM_MINUTOS = 480;

/** Delta do Graph por drive (#4). */
export function criarDetectorDeMudancas(): DetectorDeMudancas {
  throw new DependenciasNaoConfiguradas();
}

/** Cursores, lotes e arquivos do lote, em listas do SharePoint (#5/#22). */
export function criarRepositorioDeAvisos(): RepositorioDeAvisos {
  throw new DependenciasNaoConfiguradas();
}

/** Preferência por associado (#5/#22; a tela é do #7). */
export function criarPreferenciasDeAviso(): PreferenciasDeAviso {
  throw new DependenciasNaoConfiguradas();
}

/** Associados, e-mails e lojas (#7). */
export function criarLeitorDeAssociados(): LeitorDeAssociados {
  throw new DependenciasNaoConfiguradas();
}

/** A pasta de cada loja no SharePoint (#5/#22). */
export function criarPastasDasLojas(): PastasDasLojas {
  throw new DependenciasNaoConfiguradas();
}

/** `conferirAcessoAoItem` do #12, com sessão fixa do associado, e a cadeia de pastas (#4). */
export function criarVisibilidade(): Visibilidade {
  throw new DependenciasNaoConfiguradas();
}

/** Os modelos de e-mail do associado e da equipe sobre `src/lib/email` (#9/#21, PR B). */
export function criarEnviadorDeAvisos(): EnviadorDeAvisos {
  throw new DependenciasNaoConfiguradas();
}

/** `AvisoEnviado` com `origem: automatico` e chave `lote:{id}` (#14). */
export function criarRegistroDeAvisosEnviados(): RegistroDeAvisosEnviados {
  throw new DependenciasNaoConfiguradas();
}

/** A sessão do admin (#6). */
export function criarLeitorDeSessaoDoAdmin(): LeitorDeSessaoDoAdmin {
  throw new DependenciasNaoConfiguradas();
}

/** Todas as peças da verificação; lança na primeira que ainda não existe. */
export function criarPecasDaVerificacao(): PecasDaVerificacao {
  return {
    detector: criarDetectorDeMudancas(),
    repositorio: criarRepositorioDeAvisos(),
    preferencias: criarPreferenciasDeAviso(),
    leitor: criarLeitorDeAssociados(),
    pastas: criarPastasDasLojas(),
    visibilidade: criarVisibilidade(),
    enviador: criarEnviadorDeAvisos(),
    registro: criarRegistroDeAvisosEnviados(),
  };
}

/**
 * `CRON_SECRET` e as três variáveis do aviso. `@/lib/env` valida o ambiente ao
 * ser importado: importar só aqui deixa o `next build` rodar sem as variáveis.
 * Ambiente inválido, ou espera máxima menor que o silêncio, deixa a rota fora
 * do ar (503), nunca aberta nem com regra torta.
 */
export async function lerConfiguracaoDoAviso(): Promise<ConfiguracaoDoAviso> {
  try {
    const { env } = await import("@/lib/env");
    const silencio =
      env.AVISO_AUTOMATICO_SILENCIO_MINUTOS ?? SILENCIO_PADRAO_EM_MINUTOS;
    const espera =
      env.AVISO_AUTOMATICO_ESPERA_MAXIMA_MINUTOS ??
      ESPERA_MAXIMA_PADRAO_EM_MINUTOS;
    if (espera < silencio) throw new DependenciasNaoConfiguradas();
    const regra: RegraDoLote = {
      silencioMs: silencio * 60_000,
      esperaMaximaMs: espera * 60_000,
    };
    return {
      cronSecret: env.CRON_SECRET,
      destino: env.AVISO_AUTOMATICO_DESTINO ?? "equipe",
      regra,
    };
  } catch {
    throw new DependenciasNaoConfiguradas();
  }
}
