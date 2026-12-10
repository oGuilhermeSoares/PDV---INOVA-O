// As portas do acesso protegido aos arquivos (card #12). A regra de acesso não
// conhece o Graph, o banco nem o login: tudo vem por estas portas, que os cards
// #4 (Graph), #5/#8 (pastas ligadas) e #6/#10 (sessão) implementam. Hoje as
// fábricas de `dependencias.ts` lançam `DependenciasNaoConfiguradas`, e as
// rotas respondem 503.

import type { SituacaoDoAssociado } from "@/lib/situacao-do-associado/portas";

// Reexportada do módulo neutro, para não quebrar quem importa daqui.
export { DependenciasNaoConfiguradas } from "@/lib/dependencias-nao-configuradas";

/** Quem pede o arquivo. O admin é o setor de PDV. */
export type Sessao =
  { tipo: "associado"; associadoId: string } | { tipo: "admin" };

/** Cards #6 e #10. `null`: sem sessão válida. */
export type LeitorDeSessao = {
  ler(request: Request): Promise<Sessao | null>;
};

/** Uma pasta do SharePoint ligada a um associado (a loja dele). */
export type PastaLigada = { itemId: string; driveId: string };

/** Cards #5 e #8: as pastas que o associado pode ver. */
export type VinculoDePastas = {
  pastasDoAssociado(associadoId: string): Promise<PastaLigada[]>;
};

export type ItemDoArmazenamento = {
  id: string;
  driveId: string;
  nome: string;
  ehPasta: boolean;
  apagado: boolean;
  /** O id da pasta que contém o item; `null` na raiz do drive. */
  paiId: string | null;
  /**
   * O link temporário do Graph (`@microsoft.graph.downloadUrl`, vale cerca de
   * 1 h). É segredo: nunca vai para log, corpo, mensagem de erro nem props.
   */
  downloadUrl?: string;
};

export type AncestralDoItem = {
  id: string;
  driveId: string;
  nome: string;
};

export type TamanhoDoGraph = "small" | "medium" | "large";

export type MiniaturaDoGraph = {
  /** O Content-Type que o Graph devolveu. */
  contentType: string;
  corpo: ReadableStream<Uint8Array>;
};

/**
 * O SharePoint (card #4), só leitura. Os métodos lançam um erro (sem URL nem
 * token na mensagem) quando o Graph falha, e devolvem `null` quando o item não
 * existe.
 */
export type ArmazenamentoDeLeitura = {
  obterItem(
    driveId: string,
    itemId: string,
  ): Promise<ItemDoArmazenamento | null>;
  /**
   * As pastas acima do item, da mais próxima até a raiz, no máximo `limite`.
   * Devolve `null` se o item não existe.
   */
  ancestrais(
    driveId: string,
    itemId: string,
    limite: number,
  ): Promise<AncestralDoItem[] | null>;
  baixarMiniatura(
    driveId: string,
    itemId: string,
    tamanho: TamanhoDoGraph,
    sinal: AbortSignal,
  ): Promise<MiniaturaDoGraph | null>;
};

export type DependenciasDeAcesso = {
  sessao: LeitorDeSessao;
  /** Card #26: o associado suspenso não vê, baixa nem recebe miniatura. */
  situacao: SituacaoDoAssociado;
  vinculo: VinculoDePastas;
  armazenamento: ArmazenamentoDeLeitura;
  /** `SHAREPOINT_DRIVE_ID`: o único drive de onde o portal serve arquivos. */
  driveId: string;
  /** `SHAREPOINT_PASTA_LOJAS_ID`: a raiz das lojas; o admin só vê dentro dela. */
  pastaLojasId: string;
};
