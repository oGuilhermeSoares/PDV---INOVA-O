import "server-only";

import { after } from "next/server";

import {
  conferirAcessoAoItem,
  type ResultadoDoAcesso,
} from "@/lib/acesso-a-arquivos/conferir-acesso";
import { ehNavegacao, urlDeLogin } from "@/lib/acesso-a-arquivos/login";
import {
  lerMiniatura,
  tamanhoDaMiniatura,
} from "@/lib/acesso-a-arquivos/miniatura";
import {
  DependenciasNaoConfiguradas,
  type DependenciasDeAcesso,
} from "@/lib/acesso-a-arquivos/portas";
import { criarGravadorDeAcessos } from "@/lib/registro-de-acessos/dependencias";
import { nomeDoErro } from "@/lib/registro-de-acessos/nome-do-erro";
import type {
  AcaoSobreArquivo,
  GravadorDeAcessos,
} from "@/lib/registro-de-acessos/portas";
import { registrarArquivoAberto } from "@/lib/registro-de-acessos/registrar";
import { CAMINHO_DA_CONTA_DESATIVADA } from "@/lib/situacao-do-associado/exigir-ativo";

// A lógica das rotas GET /arquivos/[itemId]/{ver,baixar,miniatura}, separada
// dos `route.ts` para os testes injetarem as dependências sem carregar o Graph.
// Os `route.ts` só ligam.
//
// O link do Graph (`downloadUrl`) só aparece no cabeçalho `Location` do 302.
// Nunca vai para log, corpo de resposta nem mensagem de erro.

type Contexto = { params: Promise<{ itemId: string }> };
type Rota = (request: Request, contexto: Contexto) => Promise<Response>;

/** Um evento de log: só nomes e ids, nunca URL, token nem mensagem de erro. */
export type EventoDeLog = Record<string, string>;
type Registrar = (evento: EventoDeLog) => void;

const registrarNoConsole: Registrar = (evento) => {
  console.warn(JSON.stringify({ origem: "acesso-a-arquivos", ...evento }));
};

const CABECALHOS_BASE = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

function resposta(
  corpo: unknown,
  status: number,
  extras: Record<string, string> = {},
): Response {
  return Response.json(corpo, {
    status,
    headers: { ...CABECALHOS_BASE, ...extras },
  });
}

/**
 * "Não é seu" e "não existe" respondem exatamente igual (status, corpo e
 * cabeçalhos): quem pede não descobre que o item existe.
 */
const naoEncontrado = () => resposta({ erro: "Arquivo não encontrado." }, 404);
/** Card #26: o associado suspenso. Fora de uma navegação (img, fetch), 403. */
const contaDesativada = () =>
  resposta({ erro: "Acesso suspenso. Fale com a equipe de PDV." }, 403);
/**
 * Card #26: a situação do associado não pôde ser lida. Nega (falha fechada),
 * sem detalhe, e a resposta nunca fica em cache.
 */
const erroNaSituacao = () =>
  resposta(
    { erro: "Não foi possível acessar o arquivo agora. Tente de novo." },
    503,
  );
const semSessao = () =>
  resposta({ erro: "Entre no portal para continuar." }, 401);
const falhaDoGraph = () =>
  resposta(
    { erro: "Não foi possível acessar o arquivo agora. Tente de novo." },
    502,
  );
const naoConfigurado = () =>
  resposta({ erro: "O acesso aos arquivos ainda não está disponível." }, 503);

/**
 * O 302 é montado à mão: `NextResponse.redirect` responde 307. O link do Graph
 * vale cerca de 1 h e não pode ser revogado, então a resposta não fica em cache
 * e não vaza o endereço da página como referência.
 */
function redirecionar(destino: string): Response {
  return new Response(null, {
    status: 302,
    headers: {
      Location: destino,
      ...CABECALHOS_BASE,
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex",
    },
  });
}

/** O Graph só entrega links `https`; qualquer outra coisa não é repassada. */
function linkDoGraphValido(url: string | undefined): url is string {
  if (!url) return false;
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

type Permitido = Extract<ResultadoDoAcesso, { tipo: "permitido" }>;

/** Quanto a tarefa de registro espera o gravador antes de desistir. */
export const TEMPO_DO_REGISTRO_MS = 3000;

class TempoEsgotado extends Error {
  constructor() {
    super("O registro de acesso demorou demais.");
    this.name = "TempoEsgotado";
  }
}

export type OpcoesDoRegistro = {
  /** O gravador do registro de acessos (card #16). Padrão: o de `dependencias.ts`. */
  gravador?: () => GravadorDeAcessos | Promise<GravadorDeAcessos>;
  /**
   * Roda a tarefa depois da resposta. Padrão: `after` do Next, que mantém a
   * função viva até a tarefa terminar sem segurar a resposta.
   */
  agendar?: (tarefa: () => Promise<void>) => void;
};

export function criarRotasDeArquivo(
  obterDependencias: () => DependenciasDeAcesso | Promise<DependenciasDeAcesso>,
  registrar: Registrar = registrarNoConsole,
  opcoes: OpcoesDoRegistro = {},
) {
  const obterGravador = opcoes.gravador ?? criarGravadorDeAcessos;
  const agendar = opcoes.agendar ?? after;

  /**
   * Registra que o associado abriu ou baixou o arquivo (card #16). Só chega
   * aqui no ramo permitido, e só conta o associado (o admin não entra no
   * histórico). Não olha o `Range`: o 302 vai ao Graph, e quem pede `bytes=1-`
   * baixa tudo do mesmo jeito; repetições caem na janela de 10 minutos do
   * servidor. Nunca atrasa nem derruba a entrega: roda depois da resposta, com
   * tempo limite, e qualquer falha (inclusive gravador não ligado) é só um log
   * com o nome do erro.
   */
  function registrarAcesso(item: Permitido, acao: AcaoSobreArquivo): void {
    if (item.sessao.tipo !== "associado") return;
    const { associadoId } = item.sessao;
    const tarefa = async () => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const gravador = await obterGravador();
        const limite = new Promise<never>((_, rejeitar) => {
          timer = setTimeout(
            () => rejeitar(new TempoEsgotado()),
            TEMPO_DO_REGISTRO_MS,
          );
        });
        await Promise.race([
          registrarArquivoAberto(
            gravador,
            { associadoId, itemId: item.itemId, nome: item.nome, acao },
            {},
            (linha) => console.warn(linha),
          ),
          limite,
        ]);
      } catch (e) {
        // Gravador ainda não ligado (#5): entrega sem registrar, em silêncio.
        if (e instanceof DependenciasNaoConfiguradas) return;
        registrar({
          evento: "registro-de-acesso-falhou",
          tipo: "arquivo",
          erro: nomeDoErro(e),
        });
      } finally {
        clearTimeout(timer);
      }
    };
    try {
      agendar(tarefa);
    } catch {
      // Sem escopo de requisição (por exemplo, fora do servidor do Next): roda
      // do mesmo jeito, sem esperar. A tarefa nunca rejeita.
      void tarefa();
    }
  }

  /** Confere o acesso e, se permitido, chama `autorizado`. */
  function criarRota(
    acao: "ver" | "baixar" | "miniatura",
    autorizado: (
      deps: DependenciasDeAcesso,
      request: Request,
      item: Permitido,
    ) => Promise<Response>,
  ): Rota {
    return async (request, contexto) => {
      try {
        const { itemId } = await contexto.params;
        const deps = await obterDependencias();
        const acesso = await conferirAcessoAoItem(deps, request, itemId);

        switch (acesso.tipo) {
          case "sem-sessao":
            // A miniatura é sempre subrecurso (`img`): 401, nunca a tela de login.
            if (acao !== "miniatura" && ehNavegacao(request)) {
              return redirecionar(urlDeLogin(acesso.itemId, acao));
            }
            return semSessao();
          case "negado":
            registrar({
              evento: "acesso-negado",
              acao,
              motivo: acesso.motivo,
              ...(acesso.itemId ? { itemId: acesso.itemId } : {}),
              ...(acesso.sessao ? { sessao: acesso.sessao } : {}),
            });
            if (acesso.motivo === "associado-desativado") {
              return ehNavegacao(request)
                ? redirecionar(CAMINHO_DA_CONTA_DESATIVADA)
                : contaDesativada();
            }
            if (acesso.motivo === "erro-na-situacao") return erroNaSituacao();
            return naoEncontrado();
          case "permitido":
            return await autorizado(deps, request, acesso);
        }
      } catch (e) {
        if (e instanceof DependenciasNaoConfiguradas) return naoConfigurado();
        // Falha do Graph (ou imprevisto): fechada, e só o nome do erro no log.
        registrar({ evento: "erro", acao, erro: nomeDoErro(e) });
        return falhaDoGraph();
      }
    };
  }

  // TODO(#12): `ver` e `baixar` fazem o mesmo 302. O downloadUrl do Graph serve
  // como attachment; falta confirmar no tenant se o PDF abre no navegador ou
  // baixa. Se baixar, o plano B é um proxy de bytes inline só para PDF.
  const levarAoArquivo =
    (acao: AcaoSobreArquivo): Parameters<typeof criarRota>[1] =>
    async (_deps, request, item) => {
      if (!linkDoGraphValido(item.downloadUrl)) {
        registrar({
          evento: "erro",
          itemId: item.itemId,
          erro: "LinkDoGraphAusente",
        });
        return falhaDoGraph();
      }
      // Só depois de validar o link: link inválido não é um acesso.
      registrarAcesso(item, acao);
      return redirecionar(item.downloadUrl);
    };

  const ver = criarRota("ver", levarAoArquivo("abriu"));
  const baixar = criarRota("baixar", levarAoArquivo("baixou"));

  const miniatura: Rota = (request, contexto) => {
    // Um tamanho que não existe é erro de quem pediu, com ou sem permissão.
    const tamanho = tamanhoDaMiniatura(
      new URL(request.url).searchParams.get("tamanho"),
    );
    if (!tamanho) {
      return Promise.resolve(
        resposta({ erro: "Tamanho de miniatura inválido." }, 400),
      );
    }
    return criarRota("miniatura", async (deps, request, item) => {
      const lida = await lerMiniatura(
        deps.armazenamento,
        item.driveId,
        item.itemId,
        tamanho,
      );
      switch (lida.tipo) {
        case "sem-miniatura":
          return naoEncontrado();
        case "recusada":
          registrar({
            evento: "erro",
            acao: "miniatura",
            itemId: item.itemId,
            erro: "MiniaturaRecusada",
          });
          return falhaDoGraph();
        case "ok":
          // Só a miniatura grande conta como "abriu" (é a que o visualizador
          // usa para HEIC); pequena e média são só a vitrine da loja.
          if (tamanho === "large") registrarAcesso(item, "abriu");
          return new Response(lida.bytes as BodyInit, {
            status: 200,
            headers: {
              "Content-Type": lida.contentType,
              "Content-Length": String(lida.bytes.byteLength),
              // Revalida a cada uso: o servidor nega o suspenso na hora, e o
              // navegador não segura a miniatura de quem foi suspenso.
              "Cache-Control": "private, no-cache",
              Vary: "Cookie",
              "Content-Disposition": "inline",
              "Content-Security-Policy": "default-src 'none'; sandbox",
              "X-Content-Type-Options": "nosniff",
            },
          });
      }
    })(request, contexto);
  };

  return { ver, baixar, miniatura };
}
