// O que o navegador pede ao portal: começar o envio de um arquivo, conferir
// que ele chegou e fechar o lote. Nunca manda itemId, caminho nem driveId: o
// servidor decide a pasta, e o `token` que ele devolve é o que vale.

export type Secao = "antes" | "depois";

export type PedidoDeInicio = {
  secao: Secao;
  nome: string;
  tamanho: number;
  tipo: string;
};

export type SessaoDoPortal = {
  uploadUrl: string;
  token: string;
  nomeFinal: string;
  tamanhoDaParte: number;
};

export type ConclusaoDoPortal = { envioId: string; nome: string };
export type FechamentoDoPortal = { avisado: boolean; quantidade: number };

export class ErroDoPortal extends Error {
  constructor(
    mensagem: string,
    /** O HTTP da resposta; 0 se nem chegou ao portal. */
    readonly status: number,
    readonly tentarDeNovoEmMs?: number,
  ) {
    super(mensagem);
    this.name = "ErroDoPortal";
  }
}

/** Quanto o fechar espera pelo portal. */
export const PRAZO_DO_FECHAR_MS = 10_000;

const GENERICA = "Não foi possível enviar agora. Tente de novo.";

function minutos(ms: number): string {
  const n = Math.max(1, Math.ceil(ms / 60_000));
  return n === 1 ? "1 minuto" : `${n} minutos`;
}

function mensagemDoStatus(
  status: number,
  doServidor: string | undefined,
  tentarDeNovoEmMs: number | undefined,
): string {
  switch (status) {
    case 400:
    case 409:
    case 422:
      // Estas mensagens o servidor escreve para a pessoa.
      return doServidor ?? GENERICA;
    case 401:
      return "Sua sessão expirou. Entre no portal de novo.";
    case 403:
      return "O portal recusou o envio. Recarregue a página e tente de novo.";
    case 404:
      return "Loja não encontrada.";
    case 410:
      return "Este envio expirou. Envie o arquivo de novo.";
    case 413:
      return "O pedido é grande demais.";
    case 429:
      return tentarDeNovoEmMs
        ? `Muitos envios em pouco tempo. Tente de novo em ${minutos(tentarDeNovoEmMs)}.`
        : "Muitos envios em pouco tempo. Tente de novo mais tarde.";
    case 502:
      return "Não foi possível falar com o SharePoint agora. Tente de novo.";
    case 503:
      return "O envio de fotos e vídeos ainda não está disponível.";
    default:
      return GENERICA;
  }
}

const texto = (v: unknown): v is string => typeof v === "string" && v !== "";

function ehObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

/** Quanto o iniciar e o concluir esperam o portal responder. */
export const PRAZO_DO_PORTAL_MS = 30_000;

/** O sinal da pessoa e o prazo, juntos: o que vier primeiro aborta. */
function sinalComPrazo(sinal: AbortSignal | undefined, prazoMs: number) {
  const prazo = AbortSignal.timeout(prazoMs);
  if (!sinal) return prazo;
  if (typeof AbortSignal.any === "function") {
    return AbortSignal.any([sinal, prazo]);
  }
  // Sem AbortSignal.any: junta à mão. Quando um dos dois dispara (no máximo
  // no fim do prazo), tira os ouvintes, para um lote longo com o mesmo sinal
  // da pessoa não acumular um ouvinte por chamada.
  const junto = new AbortController();
  const ouvintes: Array<[AbortSignal, () => void]> = [];
  const limpar = () => {
    for (const [origem, ouvinte] of ouvintes) {
      origem.removeEventListener("abort", ouvinte);
    }
  };
  for (const origem of [sinal, prazo]) {
    if (origem.aborted) {
      junto.abort(origem.reason);
      break;
    }
    const ouvinte = () => junto.abort(origem.reason);
    ouvintes.push([origem, ouvinte]);
    origem.addEventListener("abort", ouvinte, { once: true });
  }
  if (junto.signal.aborted) limpar();
  else junto.signal.addEventListener("abort", limpar, { once: true });
  return junto.signal;
}

const TENTATIVAS_DO_CONCLUIR = 3;
const ESPERA_DO_CONCLUIR_MS = 1000;
const ESPERA_MAXIMA_DO_CONCLUIR_MS = 10_000;

function esperarPadrao(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Rede, 5xx e 429 passam; o resto (401, 4xx) é resposta definitiva. */
function ehPassageiro(erro: unknown): erro is ErroDoPortal {
  return (
    erro instanceof ErroDoPortal &&
    (erro.status === 0 || erro.status === 429 || erro.status >= 500)
  );
}

export function criarClienteDoPortal(
  fetchImpl: typeof fetch = fetch,
  esperar: (ms: number) => Promise<void> = esperarPadrao,
  prazoMs: number = PRAZO_DO_PORTAL_MS,
) {
  async function postar(
    lojaId: string,
    sufixo: string,
    corpo: unknown,
    sinal?: AbortSignal,
    extras: RequestInit = {},
  ): Promise<unknown> {
    let resposta: Response;
    try {
      resposta = await fetchImpl(
        `/arquivos/lojas/${encodeURIComponent(lojaId)}/envios${sufixo}`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(corpo),
          // O fechar traz o seu próprio sinal (e o prazo dele) em `extras`.
          signal: sinalComPrazo(sinal, prazoMs),
          ...extras,
        },
      );
    } catch (erro) {
      // Cancelar é da pessoa e sobe como está. O prazo estourado (TimeoutError)
      // e a queda de rede contam como falha passageira (status 0).
      if (sinal?.aborted) {
        throw sinal.reason instanceof DOMException &&
          sinal.reason.name === "AbortError"
          ? sinal.reason
          : new DOMException("O envio foi cancelado.", "AbortError");
      }
      if (erro instanceof DOMException && erro.name === "AbortError") {
        throw erro;
      }
      throw new ErroDoPortal(
        erro instanceof DOMException && erro.name === "TimeoutError"
          ? "O portal demorou para responder. Tente de novo."
          : "Sem conexão com a internet. Confira a internet e tente de novo.",
        0,
      );
    }

    const json: unknown = await resposta.json().catch(() => null);
    if (!resposta.ok) {
      const dados = ehObjeto(json) ? json : {};
      const espera =
        typeof dados.tentarDeNovoEmMs === "number"
          ? dados.tentarDeNovoEmMs
          : undefined;
      throw new ErroDoPortal(
        mensagemDoStatus(
          resposta.status,
          texto(dados.erro) ? dados.erro : undefined,
          espera,
        ),
        resposta.status,
        espera,
      );
    }
    return json;
  }

  const inesperada = () => new ErroDoPortal(GENERICA, 200);

  return {
    async iniciar(
      lojaId: string,
      pedido: PedidoDeInicio,
      sinal?: AbortSignal,
    ): Promise<SessaoDoPortal> {
      const r = await postar(lojaId, "", pedido, sinal);
      if (
        !ehObjeto(r) ||
        !texto(r.uploadUrl) ||
        !texto(r.token) ||
        !texto(r.nomeFinal) ||
        typeof r.tamanhoDaParte !== "number"
      ) {
        throw inesperada();
      }
      return {
        uploadUrl: r.uploadUrl,
        token: r.token,
        nomeFinal: r.nomeFinal,
        tamanhoDaParte: r.tamanhoDaParte,
      };
    },

    async concluir(
      lojaId: string,
      dados: { token: string; itemId?: string },
      sinal?: AbortSignal,
    ): Promise<ConclusaoDoPortal> {
      // É idempotente no servidor, então repetir é seguro: um soluço de rede
      // não deve derrubar um arquivo que já chegou ao SharePoint.
      let r: unknown;
      for (let tentativa = 1; ; tentativa++) {
        try {
          r = await postar(lojaId, "/concluir", dados, sinal);
          break;
        } catch (erro) {
          if (!ehPassageiro(erro) || tentativa >= TENTATIVAS_DO_CONCLUIR) {
            throw erro;
          }
          await esperar(
            Math.min(
              erro.tentarDeNovoEmMs ??
                ESPERA_DO_CONCLUIR_MS * 2 ** (tentativa - 1),
              ESPERA_MAXIMA_DO_CONCLUIR_MS,
            ),
          );
        }
      }
      if (!ehObjeto(r) || !texto(r.envioId) || !texto(r.nome)) {
        throw inesperada();
      }
      return { envioId: r.envioId, nome: r.nome };
    },

    async fechar(
      lojaId: string,
      envioIds: string[],
    ): Promise<FechamentoDoPortal> {
      // A tela chama o fechar também ao sair: `keepalive` deixa o pedido
      // terminar com a página fechando, e o prazo não trava o botão.
      const r = await postar(lojaId, "/fechar", { envioIds }, undefined, {
        keepalive: true,
        signal: AbortSignal.timeout(PRAZO_DO_FECHAR_MS),
      });
      if (
        !ehObjeto(r) ||
        typeof r.avisado !== "boolean" ||
        typeof r.quantidade !== "number"
      ) {
        throw inesperada();
      }
      return { avisado: r.avisado, quantidade: r.quantidade };
    },
  };
}

export type ClienteDoPortal = ReturnType<typeof criarClienteDoPortal>;
