import {
  analisar,
  FalhaAoListarPastas,
  type Analise,
} from "@/lib/importacao/analisar";
import { calcularImpressao } from "@/lib/importacao/impressao";
import type { ArquivoEnviado } from "@/lib/importacao/ler-planilha";
import {
  LIMITE_DE_CONFIRMACOES,
  LIMITE_DE_PREVIAS,
} from "@/lib/importacao/limites";
import {
  ConflitoNaGravacao,
  DependenciasNaoConfiguradas,
  type DependenciasDaImportacao,
  type LimiteDeTaxa,
  type ResumoDaGravacao,
} from "@/lib/importacao/portas";
import {
  PlanilhaRecusada,
  type LinhaDaPrevia,
  type Previa,
} from "@/lib/importacao/tipos";

// A importação de associados (card #15), sem estado no servidor:
//
// 1. `previsualizar` lê o arquivo, valida, casa as pastas e confere o cadastro.
//    Só consulta, nunca grava. A resposta traz a prévia e a impressão dela.
// 2. Cancelar é a tela descartar a prévia: nada mais é chamado.
// 3. `confirmar` recebe o mesmo arquivo e a impressão, refaz a análise e só
//    grava se a impressão for a mesma. Se a planilha, uma pasta ou o cadastro
//    mudou no meio do caminho, responde 409 com a prévia nova.
//
// As respostas são JSON simples, com um `status` que imita o HTTP: a Server
// Action não escolhe o status da resposta, e a tela decide o que mostrar.

/** Um evento de log: só nomes de eventos e contagens, nunca dados da planilha. */
export type EventoDeLog = Record<string, string | number>;
type Registrar = (evento: EventoDeLog) => void;

const registrarNoConsole: Registrar = (evento) => {
  console.warn(JSON.stringify({ origem: "importacao", ...evento }));
};

export const MENSAGENS = {
  semSessao: "Entre como equipe do PDV para importar associados.",
  naoDisponivel: "A importação de associados ainda não está disponível.",
  pastas:
    "Não foi possível consultar as pastas do SharePoint agora. Tente de novo em instantes.",
  mudou:
    "A planilha ou o cadastro mudou desde a prévia. Revise a prévia de novo antes de confirmar.",
  conflito:
    "Outro cadastro foi feito enquanto a importação rodava. Nada foi gravado. Revise a prévia de novo.",
  nadaParaGravar:
    "Nenhuma linha pode ser gravada. Corrija a planilha e envie de novo.",
  interno: "Não foi possível importar agora. Nada foi gravado.",
  espera: (ms: number) => {
    const minutos = Math.max(1, Math.ceil(ms / 60_000));
    return `Muitas importações seguidas. Tente de novo em ${minutos} ${minutos === 1 ? "minuto" : "minutos"}.`;
  },
} as const;

export type FalhaDaImportacao = {
  status: 400 | 401 | 429 | 500 | 502 | 503;
  erro: string;
  tentarDeNovoEmMs?: number;
};

export type RespostaDaPrevia =
  { status: 200; previa: Previa } | FalhaDaImportacao;

export type RespostaDaConfirmacao =
  | {
      status: 200;
      gravado: ResumoDaGravacao;
      /** Linhas que já estavam no cadastro e não foram gravadas de novo. */
      jaExistiam: number;
      /** As linhas com erro, que ficaram de fora. */
      ignoradas: LinhaDaPrevia[];
    }
  /** A planilha ou o cadastro mudou: nada foi gravado. `previa` é a nova. */
  | { status: 409; erro: string; previa?: Previa }
  | FalhaDaImportacao;

type Dependencias = DependenciasDaImportacao;
type Falha = FalhaDaImportacao;
type Sessao = { adminId: string };

const nomeDoErro = (e: unknown): string =>
  e instanceof Error ? e.name : typeof e;

function montarPrevia(analise: Analise, arquivo: ArquivoEnviado): Previa {
  const { linhas, resumo, associados, avisos } = analise;
  const semImpressao = { linhas, resumo, associados, avisos };
  return {
    impressao: calcularImpressao(arquivo.bytes, semImpressao),
    ...semImpressao,
  };
}

export function criarImportacao(
  obterDependencias: () => Dependencias | Promise<Dependencias>,
  registrar: Registrar = registrarNoConsole,
) {
  /** Sessão de admin e limite de taxa. Devolve a falha, ou o que seguir usando. */
  async function entrar(
    tipo: "previa" | "confirmacao",
    limite: LimiteDeTaxa,
  ): Promise<{ deps: Dependencias; sessao: Sessao } | Falha> {
    const deps = await obterDependencias();
    const sessao = await deps.sessao.ler();
    if (!sessao) return { status: 401, erro: MENSAGENS.semSessao };

    const consumo = await deps.limitador.consumir(
      `importacao:${tipo}:${sessao.adminId}`,
      limite,
    );
    if (!consumo.ok) {
      registrar({ evento: "limite", tipo });
      return {
        status: 429,
        erro: MENSAGENS.espera(consumo.tentarDeNovoEmMs ?? 60_000),
        tentarDeNovoEmMs: consumo.tentarDeNovoEmMs,
      };
    }
    return { deps, sessao };
  }

  /** Transforma o que deu errado na resposta, sem nada da planilha no log. */
  function falhaDe(erro: unknown): Falha {
    if (erro instanceof DependenciasNaoConfiguradas) {
      return { status: 503, erro: MENSAGENS.naoDisponivel };
    }
    if (erro instanceof PlanilhaRecusada) {
      registrar({ evento: "planilha-recusada", motivo: erro.codigo });
      return { status: 400, erro: erro.message };
    }
    registrar({ evento: "erro", erro: nomeDoErro(erro) });
    if (erro instanceof FalhaAoListarPastas) {
      return { status: 502, erro: MENSAGENS.pastas };
    }
    return { status: 500, erro: MENSAGENS.interno };
  }

  async function previsualizar(
    arquivo: ArquivoEnviado,
  ): Promise<RespostaDaPrevia> {
    try {
      const aberta = await entrar("previa", LIMITE_DE_PREVIAS);
      if ("status" in aberta) return aberta;

      const analise = await analisar(arquivo, aberta.deps);
      registrar({
        evento: "previa",
        linhas: analise.resumo.total,
        validas: analise.resumo.validas,
        comErro: analise.resumo.comErro,
      });
      return { status: 200, previa: montarPrevia(analise, arquivo) };
    } catch (erro) {
      return falhaDe(erro);
    }
  }

  async function confirmar(
    arquivo: ArquivoEnviado,
    impressao: string,
  ): Promise<RespostaDaConfirmacao> {
    try {
      const aberta = await entrar("confirmacao", LIMITE_DE_CONFIRMACOES);
      if ("status" in aberta) return aberta;
      const { deps } = aberta;

      const analise = await analisar(arquivo, deps);
      const previa = montarPrevia(analise, arquivo);
      if (impressao === "" || previa.impressao !== impressao) {
        registrar({ evento: "mudou-desde-a-previa" });
        return { status: 409, erro: MENSAGENS.mudou, previa };
      }

      const aGravar = analise.linhas.filter((l) => l.situacao !== "erro");
      if (aGravar.length === 0) {
        return { status: 400, erro: MENSAGENS.nadaParaGravar };
      }

      let gravado: ResumoDaGravacao;
      try {
        gravado = await deps.gravador.gravar(analise.plano);
      } catch (erro) {
        if (!(erro instanceof ConflitoNaGravacao)) throw erro;
        registrar({ evento: "conflito" });
        return {
          status: 409,
          erro: MENSAGENS.conflito,
          previa: await novaPrevia(arquivo, deps),
        };
      }

      registrar({ evento: "gravada", ...gravado });
      return {
        status: 200,
        gravado,
        jaExistiam: analise.resumo.jaExistem,
        ignoradas: analise.linhas.filter((l) => l.situacao === "erro"),
      };
    } catch (erro) {
      return falhaDe(erro);
    }
  }

  /** A prévia de depois do conflito; se nem ela sair, a resposta vai sem. */
  async function novaPrevia(
    arquivo: ArquivoEnviado,
    deps: Dependencias,
  ): Promise<Previa | undefined> {
    try {
      return montarPrevia(await analisar(arquivo, deps), arquivo);
    } catch {
      return undefined;
    }
  }

  return { previsualizar, confirmar };
}
