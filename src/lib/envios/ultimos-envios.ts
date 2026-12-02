import { formatarTamanho } from "@/lib/envio";
import type { ArquivoRecente, HistoricoDeEnvios } from "@/lib/envios/portas";
import { descreverQuantidadesDoAviso, resumirEnvio } from "@/lib/envios/resumo";
import { tituloDaSecao } from "@/lib/envios/secoes";
import { formatarDataEHora } from "@/lib/tempo";
import { formatarTempoRelativo } from "@/lib/tempo-relativo";

// A lista "Últimos envios" da tela do associado no admin (card #21). Função
// pura sobre os arquivos que o histórico devolve: quem chama já conferiu que a
// sessão é de admin (#6).
//
// Limitação: ainda não existe `loteId`. Um "envio" aqui são os arquivos da
// mesma loja e da mesma seção que chegaram com menos de `JANELA_DO_LOTE_MS` de
// diferença entre um e o próximo. Quando o #5/#22 gravar o `loteId`, o
// agrupamento passa a usá-lo e esta janela deixa de existir.

/** Uma linha da lista. */
export type ItemListaEnvio = {
  /** O id do arquivo mais recente do grupo. */
  id: string;
  /** ISO, para ordenar e para o `<time dateTime>` da tela. */
  enviadoEm: string;
  /** "26/11/2026 09:45". */
  quando: string;
  /** "há 2 horas", "ontem"... ou `null` depois de 30 dias. */
  quandoRelativo: string | null;
  lojaId: string;
  loja: string;
  /** "Fotos depois". */
  secao: string;
  /** "12 fotos e 1 vídeo". */
  quantidades: string;
  /** "119 MB". */
  tamanho: string;
  /** "pendente" se algum arquivo do grupo ainda não foi avisado. */
  aviso: "avisado" | "pendente";
};

export const LIMITE_PADRAO = 10;
export const LIMITE_MAXIMO = 50;
/** Entre dois arquivos seguidos da mesma loja e seção, até aqui é o mesmo envio. */
export const JANELA_DO_LOTE_MS = 10 * 60 * 1000;
/** Quantos arquivos se busca por envio pedido, para os grupos fecharem. */
const ARQUIVOS_POR_ENVIO = 20;
const TETO_DE_ARQUIVOS = 500;

export const LOJA_REMOVIDA = "Loja removida";

export function agruparEnvios(
  arquivos: readonly ArquivoRecente[],
  agora: Date,
  nomesDasLojas: Readonly<Record<string, string>>,
): ItemListaEnvio[] {
  // Data inválida não tem lugar na ordem: o arquivo fica de fora, sem erro.
  // O desempate por id deixa o resultado igual, qualquer que seja a entrada.
  const recentesPrimeiro = arquivos
    .filter((a) => Number.isFinite(a.enviadoEm?.getTime()))
    .sort(
      (a, b) =>
        b.enviadoEm.getTime() - a.enviadoEm.getTime() ||
        (a.envioId < b.envioId ? 1 : a.envioId > b.envioId ? -1 : 0),
    );

  const grupos: ArquivoRecente[][] = [];
  const abertos = new Map<string, ArquivoRecente[]>();
  for (const arquivo of recentesPrimeiro) {
    const { lojaId, secao, loteId } = arquivo;
    // Com `loteId`, o lote manda: vale o tempo que levar. Sem ele, os arquivos
    // da mesma loja e seção entram no grupo enquanto cada um chegar a até
    // `JANELA_DO_LOTE_MS` do anterior (a janela encadeia: uma rodada longa,
    // com arquivos chegando de poucos em poucos minutos, é um grupo só).
    const chave = loteId
      ? `lote\u0000${lojaId}\u0000${secao}\u0000${loteId}`
      : `${lojaId}\u0000${secao}`;
    const aberto = abertos.get(chave);
    const anterior = aberto?.[aberto.length - 1];
    if (
      aberto &&
      anterior &&
      (loteId ||
        anterior.enviadoEm.getTime() - arquivo.enviadoEm.getTime() <=
          JANELA_DO_LOTE_MS)
    ) {
      aberto.push(arquivo);
    } else {
      const novo = [arquivo];
      grupos.push(novo);
      abertos.set(chave, novo);
    }
  }

  return grupos.map((grupo) => {
    const maisRecente = grupo[0];
    const resumo = resumirEnvio(grupo);
    return {
      id: maisRecente.envioId,
      enviadoEm: maisRecente.enviadoEm.toISOString(),
      quando: formatarDataEHora(maisRecente.enviadoEm),
      quandoRelativo: formatarTempoRelativo(maisRecente.enviadoEm, agora),
      lojaId: maisRecente.lojaId,
      loja: Object.hasOwn(nomesDasLojas, maisRecente.lojaId)
        ? nomesDasLojas[maisRecente.lojaId]
        : LOJA_REMOVIDA,
      secao: tituloDaSecao(maisRecente.secao),
      quantidades: descreverQuantidadesDoAviso(resumo),
      tamanho: formatarTamanho(resumo.tamanhoTotalBytes),
      aviso: grupo.every((a) => a.avisado) ? "avisado" : "pendente",
    };
  });
}

/** O limite pedido, dentro de 1 a `LIMITE_MAXIMO` (NaN volta ao padrão). */
function normalizarLimite(pedido: number | undefined): number {
  const valor = Math.trunc(pedido ?? LIMITE_PADRAO);
  if (Number.isNaN(valor)) return LIMITE_PADRAO;
  return Math.min(Math.max(valor, 1), LIMITE_MAXIMO);
}

/**
 * Os últimos envios de um associado, prontos para a tela: do mais recente ao
 * mais antigo, com data, seção, quantidade e se a equipe foi avisada.
 *
 * Se o histórico devolveu o máximo pedido, pode haver mais arquivos além do
 * corte, e o grupo mais antigo pode estar pela metade: ele é descartado (a
 * menos que seja o único, para a lista não ficar vazia).
 */
export async function listarUltimosEnvios(
  historico: HistoricoDeEnvios,
  associadoId: string,
  opcoes: {
    limite?: number;
    agora?: Date;
    /** lojaId → nome, das lojas do associado. */
    nomesDasLojas: Readonly<Record<string, string>>;
  },
): Promise<ItemListaEnvio[]> {
  if (!associadoId.trim()) throw new Error("associadoId é obrigatório.");
  const limite = normalizarLimite(opcoes.limite);
  const pedidos = Math.min(limite * ARQUIVOS_POR_ENVIO, TETO_DE_ARQUIVOS);

  const arquivos = await historico.listarRecentes(associadoId, pedidos);
  const itens = agruparEnvios(
    arquivos,
    opcoes.agora ?? new Date(),
    opcoes.nomesDasLojas,
  );
  const podeTerCorte = arquivos.length >= pedidos;
  return (podeTerCorte && itens.length > 1 ? itens.slice(0, -1) : itens).slice(
    0,
    limite,
  );
}
