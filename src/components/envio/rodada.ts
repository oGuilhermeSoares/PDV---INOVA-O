import {
  MENSAGEM_DE_FALHA,
  type AcaoDaFila,
  type Destino,
  type EnviarArquivo,
} from "@/lib/envio";

/**
 * Quantos arquivos sobem ao mesmo tempo. Três enchem a conexão do celular sem
 * deixar um vídeo grande sozinho segurando a fila, e cada um mantém a própria
 * barra.
 */
export const ENVIOS_SIMULTANEOS = 3;

/** Fecha o lote no portal (o aviso à equipe). Vem junto com o `enviar`. */
export type FecharLote = (destino: Destino) => Promise<void>;

/**
 * A mensagem que a linha do arquivo mostra. O `enviar` lança `Error` com a
 * frase em pt-BR para o associado; erro do navegador (o `TypeError` do fetch,
 * `DOMException`) ou sem texto vira a mensagem padrão.
 */
export function mensagemDoErro(erro: unknown): string {
  if (
    erro instanceof Error &&
    erro.name === "Error" &&
    erro.message.trim() !== ""
  ) {
    return erro.message.trim();
  }
  return MENSAGEM_DE_FALHA;
}

export type ResultadoDaRodada = {
  enviados: number;
  falhas: number;
  parou: boolean;
};

/**
 * Uma rodada de envio: manda os `ids` em até `simultaneos` de cada vez, na
 * ordem da escolha, e conta tudo pelo `despachar` do reducer `filaDeEnvio`.
 * Um arquivo que falha não para os outros. Com o `sinal` abortado, ninguém
 * novo começa e os que estavam subindo voltam a "pronto".
 *
 * No fim, se algum foi, chama `fechar` uma vez. A falha do `fechar` não volta
 * para a tela: os arquivos já estão na pasta.
 */
export async function rodadaDeEnvio({
  ids,
  arquivoDe,
  enviar,
  fechar,
  destino,
  sinal,
  despachar,
  aoFalhar,
  simultaneos = ENVIOS_SIMULTANEOS,
}: {
  ids: string[];
  arquivoDe: (id: string) => File | undefined;
  enviar: EnviarArquivo;
  fechar?: FecharLote;
  destino: Destino;
  sinal: AbortSignal;
  despachar: (acao: AcaoDaFila) => void;
  aoFalhar: (id: string, mensagem: string) => void;
  simultaneos?: number;
}): Promise<ResultadoDaRodada> {
  let proximo = 0;
  let enviados = 0;
  let falhas = 0;

  async function enviarUm(id: string) {
    despachar({ tipo: "comecou", id });
    const arquivo = arquivoDe(id);
    if (!arquivo) {
      falhas++;
      aoFalhar(id, MENSAGEM_DE_FALHA);
      despachar({ tipo: "falhou", id });
      return;
    }
    try {
      await enviar(arquivo, destino, {
        sinal,
        aoProgredir: (fracao) => despachar({ tipo: "progrediu", id, fracao }),
      });
      enviados++;
      despachar({ tipo: "terminou", id });
    } catch (erro) {
      // Parado pela saída: o "parou" do fim devolve o arquivo à fila.
      if (sinal.aborted) return;
      falhas++;
      aoFalhar(id, mensagemDoErro(erro));
      despachar({ tipo: "falhou", id });
    }
  }

  async function trabalhador() {
    while (proximo < ids.length && !sinal.aborted) {
      await enviarUm(ids[proximo++]);
    }
  }

  const quantos = Math.max(1, Math.min(simultaneos, ids.length));
  await Promise.all(Array.from({ length: quantos }, trabalhador));

  const parou = sinal.aborted;
  if (parou) despachar({ tipo: "parou" });

  if (enviados > 0 && fechar) {
    try {
      await fechar(destino);
    } catch {
      // Melhor esforço: quem fecha registra o erro do lado dele.
    }
  }

  return { enviados, falhas, parou };
}
