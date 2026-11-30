import "server-only";

import type {
  ArmazenamentoDeLeitura,
  TamanhoDoGraph,
} from "@/lib/acesso-a-arquivos/portas";

// Miniaturas de fotos e vídeos. O portal repassa os bytes (com a checagem de
// permissão antes), porque o link da miniatura no Graph também é opaco.

export const TAMANHOS_DE_MINIATURA = ["pequena", "media", "grande"] as const;
export type TamanhoDeMiniatura = (typeof TAMANHOS_DE_MINIATURA)[number];

const NOMES_NO_GRAPH: Record<TamanhoDeMiniatura, TamanhoDoGraph> = {
  pequena: "small",
  media: "medium",
  grande: "large",
};

export const TIPOS_DE_MINIATURA = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
] as const;

export const LIMITE_DA_MINIATURA_BYTES = 2 * 1024 * 1024;
export const TEMPO_DA_MINIATURA_MS = 8000;

/** Sem `tamanho` na URL vale "media"; um valor desconhecido vira `null`. */
export function tamanhoDaMiniatura(
  valor: string | null,
): TamanhoDoGraph | null {
  if (valor === null) return NOMES_NO_GRAPH.media;
  return (TAMANHOS_DE_MINIATURA as readonly string[]).includes(valor)
    ? NOMES_NO_GRAPH[valor as TamanhoDeMiniatura]
    : null;
}

export type MiniaturaLida =
  | { tipo: "ok"; contentType: string; bytes: Uint8Array }
  /** O item não tem miniatura. */
  | { tipo: "sem-miniatura" }
  /** Tipo fora da lista, maior que o limite ou lenta demais: não repassa. */
  | { tipo: "recusada" };

/**
 * Lê a miniatura com tipo, tamanho e tempo limitados. Conta os bytes lidos, sem
 * confiar em Content-Length. Erros do armazenamento passam adiante.
 *
 * O prazo vale mesmo se o armazenamento ignorar o `AbortSignal`: cada espera
 * corre contra ele. Em qualquer saída, o corpo do Graph é fechado.
 */
export async function lerMiniatura(
  armazenamento: ArmazenamentoDeLeitura,
  driveId: string,
  itemId: string,
  tamanho: TamanhoDoGraph,
): Promise<MiniaturaLida> {
  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), TEMPO_DA_MINIATURA_MS);
  const esgotou = new Promise<"esgotou">((resolver) =>
    controle.signal.addEventListener("abort", () => resolver("esgotou"), {
      once: true,
    }),
  );
  let corpo: ReadableStream<Uint8Array> | undefined;
  let leitor: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    const pedido = armazenamento.baixarMiniatura(
      driveId,
      itemId,
      tamanho,
      controle.signal,
    );
    const miniatura = await Promise.race([pedido, esgotou]);
    if (miniatura === "esgotou") {
      // O Graph pode responder depois do prazo: fecha o corpo que chegar.
      pedido.then(
        (m) => m?.corpo.cancel().catch(() => {}),
        () => {},
      );
      return { tipo: "recusada" };
    }
    if (!miniatura) return { tipo: "sem-miniatura" };
    corpo = miniatura.corpo;

    const contentType = (miniatura.contentType.split(";")[0] ?? "")
      .trim()
      .toLowerCase();
    if (!(TIPOS_DE_MINIATURA as readonly string[]).includes(contentType)) {
      return { tipo: "recusada" };
    }

    leitor = corpo.getReader();
    const partes: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const leitura = leitor.read();
      leitura.catch(() => {});
      const lido = await Promise.race([leitura, esgotou]);
      if (lido === "esgotou") return { tipo: "recusada" };
      if (lido.done) break;
      total += lido.value.byteLength;
      if (total > LIMITE_DA_MINIATURA_BYTES) return { tipo: "recusada" };
      partes.push(lido.value);
    }
    return {
      tipo: "ok",
      contentType,
      bytes: new Uint8Array(Buffer.concat(partes)),
    };
  } catch (erro) {
    // Estourou o tempo: recusa em vez de pendurar a resposta.
    if (controle.signal.aborted) return { tipo: "recusada" };
    throw erro;
  } finally {
    clearTimeout(timer);
    // Libera a conexão com o Graph. Sem `await`: um corpo que não fecha não
    // pode segurar a resposta. Num corpo já lido até o fim, não faz nada.
    if (leitor) void leitor.cancel().catch(() => {});
    else if (corpo) void corpo.cancel().catch(() => {});
    // Avisa o armazenamento para parar o que ainda estiver em andamento.
    controle.abort();
  }
}
