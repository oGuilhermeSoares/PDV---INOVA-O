import "server-only";

import { itemIdValido } from "@/lib/acesso-a-arquivos/item-id";
import { exigirAssociadoAtivo } from "@/lib/situacao-do-associado/exigir-ativo";
import type {
  AncestralDoItem,
  DependenciasDeAcesso,
  PastaLigada,
  Sessao,
} from "@/lib/acesso-a-arquivos/portas";

// A regra de pertencimento do card #12: este arquivo é do usuário que pediu?
// Compara sempre por id (nunca por nome ou caminho) e falha fechada: qualquer
// dúvida, nulo ou limite estourado nega.

/** Quantos níveis de pastas acima do arquivo a checagem olha. */
export const MAX_NIVEIS = 10;

export type MotivoDaNegacao =
  | "formato"
  | "erro-na-sessao"
  | "item-ausente"
  | "drive-diferente"
  | "nao-e-arquivo"
  | "apagado"
  | "sem-pai"
  | "ancestrais-ausentes"
  | "erro-no-vinculo"
  | "associado-desativado"
  | "erro-na-situacao"
  | "interno"
  | "fora-das-pastas";

export type ResultadoDoAcesso =
  | {
      tipo: "permitido";
      itemId: string;
      driveId: string;
      /** Quem pediu (o registro de acessos, card #16, só conta o associado). */
      sessao: Sessao;
      /** O nome do arquivo, para o registro de acessos. */
      nome: string;
      /** Segredo: só a rota usa, para o 302. */
      downloadUrl: string | undefined;
    }
  | { tipo: "sem-sessao"; itemId: string }
  | {
      tipo: "negado";
      motivo: MotivoDaNegacao;
      /** Só um id com formato válido (seguro para log). */
      itemId?: string;
      sessao?: Sessao["tipo"];
    };

/**
 * Só letras e números, sem maiúsculas, acentos, caracteres invisíveis nem
 * formas de largura total: "Interno ", "Interno.", "_Interno", "Inter" +
 * U+200B + "no" e "Ｉｎｔｅｒｎｏ" = "interno". "Internos" e "Interno (2)"
 * continuam diferentes de "interno".
 */
function chave(nome: string): string {
  return nome
    .normalize("NFKD")
    .replace(/[\p{Diacritic}\p{Default_Ignorable_Code_Point}]/gu, "")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase();
}

const ehInterno = (nome: string) => chave(nome) === "interno";

type Veredito = "ok" | MotivoDaNegacao;

/** `ancestrais` vem da pasta mais próxima até a raiz. */
function vereditoDoAssociado(
  ancestrais: AncestralDoItem[],
  ligadas: PastaLigada[],
  pastaLojasId: string,
): Veredito {
  for (const [i, pasta] of ancestrais.entries()) {
    // "Interno" entre o arquivo e a pasta da loja esconde o arquivo. O teste
    // vem antes do pertencimento: uma pasta ligada chamada "Interno" também
    // nega.
    if (ehInterno(pasta.nome)) return "interno";
    // Chegou à raiz das lojas sem passar por uma pasta ligada: um vínculo com
    // a raiz (ou acima dela) nunca abre todas as lojas.
    if (pasta.id === pastaLojasId) return "fora-das-pastas";
    if (
      ligadas.some((l) => l.itemId === pasta.id && l.driveId === pasta.driveId)
    ) {
      // A pasta ligada precisa estar dentro da raiz das lojas.
      return ancestrais.slice(i + 1).some((p) => p.id === pastaLojasId)
        ? "ok"
        : "fora-das-pastas";
    }
  }
  return "fora-das-pastas";
}

function vereditoDoAdmin(
  ancestrais: AncestralDoItem[],
  pastaLojasId: string,
  driveId: string,
): Veredito {
  return ancestrais.some((p) => p.id === pastaLojasId && p.driveId === driveId)
    ? "ok"
    : "fora-das-pastas";
}

/**
 * Pode esta requisição ler o item? Erros do armazenamento (Graph) sobem para a
 * rota, que responde 502 (também sem acesso). Erros da sessão e do vínculo
 * negam.
 */
export async function conferirAcessoAoItem(
  deps: DependenciasDeAcesso,
  request: Request,
  itemId: string,
): Promise<ResultadoDoAcesso> {
  if (!itemIdValido(itemId)) return { tipo: "negado", motivo: "formato" };
  const negar = (
    motivo: MotivoDaNegacao,
    sessao?: Sessao,
  ): ResultadoDoAcesso => ({
    tipo: "negado",
    motivo,
    itemId,
    sessao: sessao?.tipo,
  });

  let sessao: Sessao | null;
  try {
    sessao = await deps.sessao.ler(request);
  } catch {
    return negar("erro-na-sessao");
  }
  if (!sessao) return { tipo: "sem-sessao", itemId };
  // Só "admin" ou "associado" com id em texto. Qualquer outra forma (tipo
  // desconhecido, id ausente ou de outro tipo) nega, para um id `undefined`
  // nunca chegar ao vínculo (no Prisma, `where: { associadoId: undefined }`
  // devolve todas as linhas).
  const sessaoValida =
    sessao.tipo === "admin" ||
    (sessao.tipo === "associado" &&
      typeof sessao.associadoId === "string" &&
      sessao.associadoId !== "");
  if (!sessaoValida) return negar("erro-na-sessao");

  // Card #26: o associado suspenso (ou com a situação ilegível) é negado antes
  // de qualquer chamada ao Graph. O admin nunca é bloqueado.
  if (sessao.tipo === "associado") {
    const situacao = await exigirAssociadoAtivo(
      deps.situacao,
      sessao.associadoId,
    );
    if (!situacao.ativo) return negar(situacao.motivo, sessao);
  }

  const { driveId } = deps;
  const item = await deps.armazenamento.obterItem(driveId, itemId);
  if (!item || item.id !== itemId) return negar("item-ausente", sessao);
  if (item.driveId !== driveId) return negar("drive-diferente", sessao);
  if (item.ehPasta) return negar("nao-e-arquivo", sessao);
  if (item.apagado) return negar("apagado", sessao);
  if (!item.paiId) return negar("sem-pai", sessao);

  const lista = await deps.armazenamento.ancestrais(
    driveId,
    itemId,
    MAX_NIVEIS,
  );
  if (!lista || lista.length === 0) return negar("ancestrais-ausentes", sessao);
  const ancestrais = lista.slice(0, MAX_NIVEIS);
  // A cadeia começa no pai do arquivo (da pasta mais próxima até a raiz).
  // Outra ordem ou outra cadeia nega: senão a pasta da loja viria antes de
  // "Interno", ou valeria a cadeia de outro item.
  if (ancestrais[0]?.id !== item.paiId) {
    return negar("ancestrais-ausentes", sessao);
  }
  // Um ancestral de outro drive quebra a cadeia: nega.
  if (ancestrais.some((p) => p.driveId !== driveId)) {
    return negar("drive-diferente", sessao);
  }

  let veredito: Veredito;
  if (sessao.tipo === "admin") {
    veredito = vereditoDoAdmin(ancestrais, deps.pastaLojasId, driveId);
  } else {
    let ligadas: PastaLigada[];
    try {
      ligadas = await deps.vinculo.pastasDoAssociado(sessao.associadoId);
    } catch {
      return negar("erro-no-vinculo", sessao);
    }
    veredito = vereditoDoAssociado(ancestrais, ligadas, deps.pastaLojasId);
  }
  if (veredito !== "ok") return negar(veredito, sessao);

  return {
    tipo: "permitido",
    itemId,
    driveId,
    sessao,
    nome: item.nome,
    downloadUrl: item.downloadUrl,
  };
}
