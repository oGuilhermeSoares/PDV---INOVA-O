import "server-only";

import { z } from "zod";

import { concluirArquivo } from "@/lib/envios/concluir-arquivo";
import { fecharLote, LIMITE_DE_IDS_POR_LOTE } from "@/lib/envios/fechar-lote";
import { iniciarEnvio } from "@/lib/envios/iniciar-envio";
import {
  DependenciasNaoConfiguradas,
  type DependenciasDoEnvio,
} from "@/lib/envios/portas";

// A lógica das rotas POST /arquivos/lojas/[lojaId]/envios (iniciar), .../concluir
// e .../fechar, separada dos `route.ts` para os testes injetarem as
// dependências sem carregar o Graph. Os `route.ts` só ligam.

export const LIMITE_DO_CORPO_BYTES = 16 * 1024;

const CABECALHOS = { "Cache-Control": "private, no-store" };

type Contexto = { params: Promise<{ lojaId: string }> };
type Rota = (request: Request, contexto: Contexto) => Promise<Response>;

const lojaIdSchema = z.string().min(1).max(200);

const iniciarSchema = z.object({
  secao: z.string().max(40),
  nome: z.string().min(1).max(512),
  tamanho: z.number(),
  tipo: z.string().max(200).default(""),
});
const concluirSchema = z.object({
  token: z.string().min(1).max(2048),
  // Opcional: sem ele (resposta da última parte perdida), o servidor procura.
  // Só os caracteres que um id do Graph tem: nada de `:`, `/` ou espaço, que
  // virariam caminho numa URL.
  itemId: z
    .string()
    .regex(/^[A-Za-z0-9!._-]{1,256}$/)
    .optional(),
});
const fecharSchema = z.object({
  envioIds: z
    .array(z.string().min(1).max(100))
    .min(1)
    .max(LIMITE_DE_IDS_POR_LOTE),
});

function resposta(
  corpo: unknown,
  status = 200,
  extras: Record<string, string> = {},
): Response {
  return Response.json(corpo, {
    status,
    headers: { ...CABECALHOS, ...extras },
  });
}

const erro = (
  mensagem: string,
  status: number,
  extras?: Record<string, string>,
) => resposta({ erro: mensagem }, status, extras);

/**
 * Defesa de CSRF: o navegador marca de onde veio o POST. `Sec-Fetch-Site` vale
 * primeiro; sem ele, a `Origin` precisa ser a do portal. Sem nenhum dos dois, não
 * é um navegador falando da nossa página: recusa.
 */
export function origemConfiavel(
  request: Request,
  origemDoPortal: string,
): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site !== null) return site === "same-origin";
  const origem = request.headers.get("origin");
  if (origem === null) return false;
  try {
    return new URL(origem).origin === new URL(origemDoPortal).origin;
  } catch {
    return false;
  }
}

type CorpoLido =
  { ok: true; json: unknown } | { ok: false; resposta: Response };

/** Lê o corpo até o limite (sem confiar no Content-Length) e converte o JSON. */
async function lerJson(request: Request): Promise<CorpoLido> {
  const tipo = request.headers.get("content-type") ?? "";
  if (!tipo.toLowerCase().startsWith("application/json")) {
    return { ok: false, resposta: erro("Envie o pedido em JSON.", 415) };
  }
  const demais = {
    ok: false as const,
    resposta: erro("O pedido é grande demais.", 413),
  };
  const declarado = Number(request.headers.get("content-length"));
  if (Number.isFinite(declarado) && declarado > LIMITE_DO_CORPO_BYTES) {
    return demais;
  }

  const partes: Uint8Array[] = [];
  let total = 0;
  if (request.body) {
    const leitor = request.body.getReader();
    try {
      for (;;) {
        const { done, value } = await leitor.read();
        if (done) break;
        total += value.byteLength;
        if (total > LIMITE_DO_CORPO_BYTES) {
          await leitor.cancel().catch(() => {});
          return demais;
        }
        partes.push(value);
      }
    } finally {
      leitor.releaseLock();
    }
  }

  const texto = Buffer.concat(partes).toString("utf8");
  try {
    return { ok: true, json: JSON.parse(texto) };
  } catch {
    return { ok: false, resposta: erro("O pedido está malformado.", 400) };
  }
}

function nomeDoErro(e: unknown): string {
  return e instanceof Error ? e.name : typeof e;
}

type Tratador<T> = {
  schema: z.ZodType<T>;
  /** O que vai no log além do nome do erro: nunca URL, token nem mensagem. */
  contexto: (lojaId: string, dados: T) => Record<string, string>;
  executar: (
    deps: DependenciasDoEnvio,
    request: Request,
    lojaId: string,
    dados: T,
  ) => Promise<Response>;
};

function criarRota<T>(
  obterDependencias: () => DependenciasDoEnvio,
  nome: string,
  tratador: Tratador<T>,
): Rota {
  return async function POST(request, { params }) {
    let deps: DependenciasDoEnvio;
    try {
      deps = obterDependencias();
    } catch (e) {
      if (e instanceof DependenciasNaoConfiguradas) {
        return erro(
          "O envio de fotos e vídeos ainda não está disponível.",
          503,
        );
      }
      throw e;
    }

    if (!origemConfiavel(request, deps.origemDoPortal)) {
      return erro("Pedido recusado: origem não reconhecida.", 403);
    }

    const loja = lojaIdSchema.safeParse((await params).lojaId);
    if (!loja.success) return erro("Loja não encontrada.", 404);

    const corpo = await lerJson(request);
    if (!corpo.ok) return corpo.resposta;
    const dados = tratador.schema.safeParse(corpo.json);
    if (!dados.success) return erro("Os dados do pedido são inválidos.", 400);

    try {
      return await tratador.executar(deps, request, loja.data, dados.data);
    } catch (e) {
      // Só o nome do erro: a mensagem do Graph pode trazer URL ou token.
      console.error(
        `[envio] falha em ${nome}:`,
        nomeDoErro(e),
        tratador.contexto(loja.data, dados.data),
      );
      return erro(
        "Não foi possível falar com o SharePoint agora. Tente de novo.",
        502,
      );
    }
  };
}

/** 429 com `Retry-After`, igual nas três rotas. */
function respostaDeLimite(tentarDeNovoEmMs: number): Response {
  return resposta(
    {
      erro: "Muitos envios em pouco tempo. Tente de novo mais tarde.",
      tentarDeNovoEmMs,
    },
    429,
    { "Retry-After": String(Math.ceil(tentarDeNovoEmMs / 1000)) },
  );
}

const SEM_SESSAO = () => erro("Entre no portal para enviar arquivos.", 401);
const LOJA_NAO_ENCONTRADA = () => erro("Loja não encontrada.", 404);

export function criarRotasDeEnvio(
  obterDependencias: () => DependenciasDoEnvio,
) {
  const iniciar = criarRota(obterDependencias, "iniciar", {
    schema: iniciarSchema,
    contexto: (lojaId, d) => ({ lojaId, secao: d.secao.slice(0, 40) }),
    async executar(deps, request, lojaId, dados) {
      const r = await iniciarEnvio(deps, request, lojaId, dados);
      switch (r.tipo) {
        case "sem-sessao":
          return SEM_SESSAO();
        case "nao-encontrado":
          return LOJA_NAO_ENCONTRADA();
        case "invalido":
          return erro(r.mensagem, 400);
        case "sem-pasta":
          return erro(
            "A pasta desta seção ainda não existe na sua loja. Avise a equipe de PDV.",
            409,
          );
        case "limite":
          return respostaDeLimite(r.tentarDeNovoEmMs);
        case "ok":
          return resposta({
            uploadUrl: r.uploadUrl,
            token: r.token,
            nomeFinal: r.nomeFinal,
            tamanhoDaParte: r.tamanhoDaParte,
          });
      }
    },
  });

  const concluir = criarRota(obterDependencias, "concluir", {
    schema: concluirSchema,
    contexto: (lojaId) => ({ lojaId }),
    async executar(deps, request, lojaId, dados) {
      const r = await concluirArquivo(deps, request, lojaId, dados);
      switch (r.tipo) {
        case "sem-sessao":
          return SEM_SESSAO();
        case "nao-encontrado":
          return LOJA_NAO_ENCONTRADA();
        case "limite":
          return respostaDeLimite(r.tentarDeNovoEmMs);
        case "token-invalido":
          return erro("Este envio não é válido. Envie o arquivo de novo.", 400);
        case "token-expirado":
          return erro("Este envio expirou. Envie o arquivo de novo.", 410);
        case "item-nao-encontrado":
          return erro("O arquivo não chegou ao destino. Envie de novo.", 409);
        case "item-usado":
          return erro(
            "Este arquivo já pertence a outro envio. Envie o arquivo de novo.",
            409,
          );
        case "nao-confirmado":
          return erro(r.mensagem, 409);
        case "arquivo-recusado":
          return erro(r.mensagem, 422);
        case "ok":
          return resposta({ envioId: r.envioId, nome: r.nome });
      }
    },
  });

  const fechar = criarRota(obterDependencias, "fechar", {
    schema: fecharSchema,
    contexto: (lojaId) => ({ lojaId }),
    async executar(deps, request, lojaId, dados) {
      const r = await fecharLote(deps, request, lojaId, dados);
      switch (r.tipo) {
        case "sem-sessao":
          return SEM_SESSAO();
        case "nao-encontrado":
          return LOJA_NAO_ENCONTRADA();
        case "limite":
          return respostaDeLimite(r.tentarDeNovoEmMs);
        case "invalido":
          return erro(r.mensagem, 400);
        case "ok":
          return resposta({ avisado: r.avisado, quantidade: r.quantidade });
      }
    },
  });

  return { iniciar, concluir, fechar };
}
