import type { SituacaoDoAssociado } from "@/lib/situacao-do-associado/portas";

// O helper único para tudo o que serve conteúdo a um associado: as rotas de
// arquivo (#12), as páginas `/loja` (#11), o zip (#17) e o envio (#20). Falha
// fechada: só `estaAtivo() === true` libera; falso, erro ou qualquer outro
// valor nega.

/** Para onde vai o associado suspenso numa navegação. */
export const CAMINHO_DA_CONTA_DESATIVADA = "/conta-desativada";

export type ResultadoDaSituacao =
  | { ativo: true }
  | { ativo: false; motivo: "associado-desativado" | "erro-na-situacao" };

export async function exigirAssociadoAtivo(
  situacao: SituacaoDoAssociado,
  associadoId: string,
): Promise<ResultadoDaSituacao> {
  try {
    const ativo = await situacao.estaAtivo(associadoId);
    if (ativo === true) return { ativo: true };
    return { ativo: false, motivo: "associado-desativado" };
  } catch {
    return { ativo: false, motivo: "erro-na-situacao" };
  }
}
