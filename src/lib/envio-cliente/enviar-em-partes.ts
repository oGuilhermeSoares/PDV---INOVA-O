import { MULTIPLO_DA_PARTE, TAMANHO_DA_PARTE } from "@/lib/envios/limites";
import { uploadUrlValida } from "@/lib/envios/url-de-envio";

// Manda o arquivo direto do navegador para o SharePoint, em partes, pela
// `uploadUrl` que o portal criou. Nenhum byte do arquivo passa pelo servidor do
// portal, e a `uploadUrl` já leva a autorização: por isso nunca vai no
// cabeçalho `Authorization` e nunca é gravada, logada nem posta em URL de página.

export { MULTIPLO_DA_PARTE, TAMANHO_DA_PARTE };

/** Tentativas por parte, contando a primeira. */
export const MAXIMO_DE_TENTATIVAS = 3;

const ESPERA_BASE_MS = 1000;
const ESPERA_MAXIMA_MS = 10_000;
const RETRY_AFTER_MAXIMO_MS = 60_000;

/** Velocidade mínima que se espera da conexão: abaixo disso, a parte é dada como perdida. */
const BYTES_POR_SEGUNDO_MINIMOS = 50_000;
const PRAZO_MINIMO_DA_PARTE_MS = 60_000;
export const PRAZO_DA_CONSULTA_MS = 15_000;
export const PRAZO_DO_CANCELAMENTO_MS = 5_000;

/** Quanto esperar por uma parte: proporcional ao tamanho, com um mínimo. */
export function prazoDaParte(bytes: number): number {
  return Math.max(
    PRAZO_MINIMO_DA_PARTE_MS,
    Math.ceil((bytes / BYTES_POR_SEGUNDO_MINIMOS) * 1000),
  );
}

/** A queda de rede: sem resposta nenhuma do servidor. */
export class ErroDeRede extends Error {
  constructor() {
    super("A conexão caiu.");
    this.name = "ErroDeRede";
  }
}

/** A sessão de envio acabou ou nunca existiu: é preciso recomeçar com um novo "iniciar". */
export class SessaoExpirada extends Error {
  constructor() {
    super("A sessão de envio expirou.");
    this.name = "SessaoExpirada";
  }
}

export class ErroDeEnvio extends Error {
  constructor(
    mensagem: string,
    readonly status?: number,
  ) {
    super(mensagem);
    this.name = "ErroDeEnvio";
  }
}

export type PedidoHttp = {
  metodo: "PUT" | "GET" | "DELETE";
  url: string;
  cabecalhos?: Record<string, string>;
  corpo?: Blob;
  /** Passou disso sem resposta, conta como queda de rede. */
  prazoMs?: number;
  /** Bytes do corpo já enviados nesta tentativa. */
  aoProgredirEnvio?: (bytes: number) => void;
  sinal: AbortSignal;
};

export type RespostaHttp = {
  status: number;
  corpo: string;
  cabecalho: (nome: string) => string | null;
};

/**
 * Faz um pedido HTTP. Rejeita com `ErroDeRede` se a conexão cai, e com um
 * `AbortError` se o `sinal` aborta. Os testes trocam por um servidor falso.
 */
export type Transporte = (pedido: PedidoHttp) => Promise<RespostaHttp>;

/** O transporte de verdade: XMLHttpRequest, que é quem informa o progresso do envio. */
export const transporteXhr: Transporte = (pedido) =>
  new Promise<RespostaHttp>((resolve, reject) => {
    const abortado = () =>
      new DOMException("O envio foi cancelado.", "AbortError");
    if (pedido.sinal.aborted) return reject(abortado());

    const xhr = new XMLHttpRequest();
    const aoAbortar = () => xhr.abort();
    const terminar = () => pedido.sinal.removeEventListener("abort", aoAbortar);

    xhr.open(pedido.metodo, pedido.url);
    if (pedido.prazoMs) xhr.timeout = pedido.prazoMs;
    for (const [nome, valor] of Object.entries(pedido.cabecalhos ?? {})) {
      xhr.setRequestHeader(nome, valor);
    }
    xhr.upload.addEventListener("progress", (evento) => {
      pedido.aoProgredirEnvio?.((evento as ProgressEvent).loaded);
    });
    xhr.addEventListener("load", () => {
      terminar();
      resolve({
        status: xhr.status,
        corpo: xhr.responseText,
        cabecalho: (nome) => xhr.getResponseHeader(nome),
      });
    });
    xhr.addEventListener("error", () => {
      terminar();
      reject(new ErroDeRede());
    });
    xhr.addEventListener("timeout", () => {
      terminar();
      reject(new ErroDeRede());
    });
    xhr.addEventListener("abort", () => {
      terminar();
      reject(abortado());
    });
    pedido.sinal.addEventListener("abort", aoAbortar, { once: true });
    xhr.send(pedido.corpo ?? null);
  });

function esperarPadrao(ms: number, sinal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (sinal.aborted) return reject(sinal.reason);
    const timer = setTimeout(() => {
      sinal.removeEventListener("abort", aoAbortar);
      resolve();
    }, ms);
    function aoAbortar() {
      clearTimeout(timer);
      reject(sinal.reason);
    }
    sinal.addEventListener("abort", aoAbortar, { once: true });
  });
}

export type OpcoesDeEnvioEmPartes = {
  uploadUrl: string;
  arquivo: Blob;
  /** Múltiplo de 320 KiB; fora disso vale o padrão. */
  tamanhoDaParte?: number;
  /** De 0 a 1, nunca diminui. */
  aoProgredir: (fracao: number) => void;
  sinal: AbortSignal;
  transporte?: Transporte;
  /** Espera entre as tentativas; os testes trocam por uma versão instantânea. */
  esperar?: (ms: number, sinal: AbortSignal) => Promise<void>;
};

function erroDeCancelamento(): DOMException {
  return new DOMException("O envio foi cancelado.", "AbortError");
}

function lerJson(texto: string): unknown {
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

/** O primeiro byte que o servidor ainda espera, de `nextExpectedRanges`. */
function proximoByteEsperado(corpo: string, total: number): number | null {
  const json = lerJson(corpo) as { nextExpectedRanges?: unknown } | null;
  const faixas = json?.nextExpectedRanges;
  if (!Array.isArray(faixas) || typeof faixas[0] !== "string") return null;
  const inicio = /^(\d+)-/.exec(faixas[0]);
  if (!inicio) return null;
  const n = Number(inicio[1]);
  return Number.isSafeInteger(n) && n >= 0 && n <= total ? n : null;
}

function esperaDoRetryAfter(valor: string | null): number | null {
  if (valor === null) return null;
  const segundos = Number(valor);
  if (!Number.isFinite(segundos) || segundos < 0) return null;
  return Math.min(segundos * 1000, RETRY_AFTER_MAXIMO_MS);
}

/** 5xx, 429 e 416 (parte fora de lugar) pedem nova tentativa; o resto é definitivo. */
function ehTransitorio(status: number): boolean {
  return status >= 500 || status === 429 || status === 416;
}

/**
 * Envia o arquivo inteiro e devolve o id do item criado no SharePoint.
 * Rejeita com `SessaoExpirada` (recomece com um novo "iniciar"), `ErroDeEnvio`
 * (acabaram as tentativas ou o servidor recusou) ou `AbortError` (cancelado).
 */
export async function enviarEmPartes(
  opcoes: OpcoesDeEnvioEmPartes,
): Promise<{ itemId: string | null }> {
  const { uploadUrl, arquivo, sinal } = opcoes;
  const transporte = opcoes.transporte ?? transporteXhr;
  const esperar = opcoes.esperar ?? esperarPadrao;
  const total = arquivo.size;
  const parte =
    opcoes.tamanhoDaParte &&
    opcoes.tamanhoDaParte > 0 &&
    opcoes.tamanhoDaParte % MULTIPLO_DA_PARTE === 0
      ? opcoes.tamanhoDaParte
      : TAMANHO_DA_PARTE;

  let maior = 0;
  const reportar = (bytes: number) => {
    if (total <= 0) return;
    const fracao = Math.min(1, Math.max(0, bytes / total));
    if (fracao > maior) {
      maior = fracao;
      opcoes.aoProgredir(fracao);
    }
  };

  async function cancelar(): Promise<void> {
    // Melhor esforço: libera a sessão no SharePoint. Se falhar, ela expira sozinha.
    try {
      await transporte({
        metodo: "DELETE",
        url: uploadUrl,
        prazoMs: PRAZO_DO_CANCELAMENTO_MS,
        sinal: new AbortController().signal,
      });
    } catch {
      // ignorado de propósito
    }
  }

  async function enviarPartes(): Promise<{ itemId: string | null }> {
    let confirmado = 0;
    let tentativas = 0;

    while (confirmado < total) {
      if (sinal.aborted) throw erroDeCancelamento();
      const fim = Math.min(confirmado + parte, total);
      const inicio = confirmado;
      let espera: number | null = null;

      try {
        const r = await transporte({
          metodo: "PUT",
          url: uploadUrl,
          cabecalhos: {
            "Content-Range": `bytes ${inicio}-${fim - 1}/${total}`,
          },
          corpo: arquivo.slice(inicio, fim),
          prazoMs: prazoDaParte(fim - inicio),
          aoProgredirEnvio: (bytes) => reportar(inicio + bytes),
          sinal,
        });

        if (r.status === 200 || r.status === 201) {
          const item = lerJson(r.corpo) as { id?: unknown } | null;
          if (typeof item?.id !== "string" || item.id === "") {
            throw new ErroDeEnvio(
              "O SharePoint não confirmou o arquivo.",
              r.status,
            );
          }
          reportar(total);
          return { itemId: item.id };
        }
        if (r.status === 202) {
          confirmado = fim;
          tentativas = 0;
          reportar(confirmado);
          continue;
        }
        if (r.status === 404 || r.status === 410) throw new SessaoExpirada();
        if (!ehTransitorio(r.status)) {
          throw new ErroDeEnvio("O SharePoint recusou o arquivo.", r.status);
        }
        espera = esperaDoRetryAfter(r.cabecalho("Retry-After"));
      } catch (erro) {
        // Só a queda de rede segue para nova tentativa; o resto sobe.
        if (!(erro instanceof ErroDeRede)) throw erro;
      }

      // Falha passageira: espera, descobre até onde o servidor recebeu e segue.
      tentativas++;
      if (tentativas >= MAXIMO_DE_TENTATIVAS) {
        throw new ErroDeEnvio("A conexão caiu e o envio não terminou.");
      }
      await esperar(
        espera ??
          Math.min(ESPERA_BASE_MS * 2 ** (tentativas - 1), ESPERA_MAXIMA_MS),
        sinal,
      );
      const onde = await descobrirOndeParou(confirmado, fim === total);
      // Todos os bytes foram aceitos e a sessão já se encerrou: o item existe,
      // só a resposta se perdeu. O portal o procura pelo nome e pelo tamanho.
      if (onde === "concluida") return { itemId: null };
      confirmado = onde;
      if (confirmado > inicio) tentativas = 0;
    }
    throw new ErroDeEnvio("O SharePoint não confirmou o arquivo.");
  }

  /** `GET uploadUrl`: de onde continuar. Se falhar, reenvia a mesma parte. */
  async function descobrirOndeParou(
    atual: number,
    eraAUltima: boolean,
  ): Promise<number | "concluida"> {
    try {
      const r = await transporte({
        metodo: "GET",
        url: uploadUrl,
        prazoMs: PRAZO_DA_CONSULTA_MS,
        sinal,
      });
      if (r.status === 404 || r.status === 410) {
        if (eraAUltima) return "concluida";
        throw new SessaoExpirada();
      }
      if (r.status !== 200) return atual;
      return proximoByteEsperado(r.corpo, total) ?? atual;
    } catch (erro) {
      if (erro instanceof SessaoExpirada) throw erro;
      if (sinal.aborted) throw erroDeCancelamento();
      return atual;
    }
  }

  try {
    if (sinal.aborted) throw erroDeCancelamento();
    if (!uploadUrlValida(uploadUrl)) {
      throw new ErroDeEnvio("O endereço de envio não é válido.");
    }
    if (total <= 0) throw new ErroDeEnvio("O arquivo está vazio.");
    return await enviarPartes();
  } catch (erro) {
    if (sinal.aborted) {
      // Sem esperar: a tela não pode ficar presa a uma rede que já caiu.
      void cancelar();
      throw erroDeCancelamento();
    }
    throw erro;
  }
}
