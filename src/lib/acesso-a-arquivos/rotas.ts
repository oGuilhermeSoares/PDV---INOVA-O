import "server-only";

import { conferirAcessoAoItem } from "@/lib/acesso-a-arquivos/conferir-acesso";
import { ehNavegacao, urlDeLogin } from "@/lib/acesso-a-arquivos/login";
import {
  lerMiniatura,
  tamanhoDaMiniatura,
} from "@/lib/acesso-a-arquivos/miniatura";
import {
  DependenciasNaoConfiguradas,
  type DependenciasDeAcesso,
} from "@/lib/acesso-a-arquivos/portas";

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

const nomeDoErro = (e: unknown): string =>
  e instanceof Error ? e.name : typeof e;

export function criarRotasDeArquivo(
  obterDependencias: () => DependenciasDeAcesso | Promise<DependenciasDeAcesso>,
  registrar: Registrar = registrarNoConsole,
) {
  /** Confere o acesso e, se permitido, chama `autorizado`. */
  function criarRota(
    acao: "ver" | "baixar" | "miniatura",
    autorizado: (
      deps: DependenciasDeAcesso,
      request: Request,
      item: {
        itemId: string;
        driveId: string;
        downloadUrl: string | undefined;
      },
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
  const levarAoArquivo: Parameters<typeof criarRota>[1] = async (
    _deps,
    _request,
    item,
  ) => {
    if (!linkDoGraphValido(item.downloadUrl)) {
      registrar({
        evento: "erro",
        itemId: item.itemId,
        erro: "LinkDoGraphAusente",
      });
      return falhaDoGraph();
    }
    return redirecionar(item.downloadUrl);
  };

  const ver = criarRota("ver", levarAoArquivo);
  const baixar = criarRota("baixar", levarAoArquivo);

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
    return criarRota("miniatura", async (deps, _request, item) => {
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
          return new Response(lida.bytes as BodyInit, {
            status: 200,
            headers: {
              "Content-Type": lida.contentType,
              "Content-Length": String(lida.bytes.byteLength),
              "Cache-Control": "private, max-age=600",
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
