import type {
  LeitorDeSessao,
  PastaLigada,
} from "@/lib/acesso-a-arquivos/portas";
import type { PastaDaLoja } from "@/lib/loja";

// As portas da área do associado (card #11). A tela não conhece o Graph, o
// banco nem o login: tudo vem por estas portas, que os cards #4 (Graph), #5/#8
// (lojas do associado) e #6/#10 (sessão) implementam. Sessão, pasta ligada e
// `DependenciasNaoConfiguradas` são as mesmas do card #12.

/** Uma loja do associado: o id interno do portal (não o do SharePoint). */
export type LojaDoAssociado = { id: string; nome: string; pasta: PastaLigada };

/** Cards #5 e #8: as lojas do associado, com o nome e a pasta de cada uma. */
export type LojasDoAssociado = {
  lojasDoAssociado(associadoId: string): Promise<LojaDoAssociado[]>;
};

/**
 * Card #4: as pastas de uma loja no SharePoint, só o primeiro nível. A raiz da
 * loja vem com `nome` vazio. Lança erro (sem URL nem token na mensagem) se o
 * Graph falhar, e respeita o `AbortSignal`. O `id` de cada arquivo é o id do
 * item no Graph.
 */
export type LeitorDeConteudo = {
  listarPastasDaLoja(
    pasta: PastaLigada,
    sinal: AbortSignal,
  ): Promise<PastaDaLoja[]>;
};

export type DependenciasDaArea = {
  sessao: LeitorDeSessao;
  lojas: LojasDoAssociado;
  conteudo: LeitorDeConteudo;
};
