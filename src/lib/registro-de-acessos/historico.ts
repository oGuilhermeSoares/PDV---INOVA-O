import { formatarCnpj } from "@/lib/cnpj";
import type {
  LeitorDeAcessos,
  RegistroDeAcesso,
} from "@/lib/registro-de-acessos/portas";
import { formatarDataEHora } from "@/lib/tempo";
import { formatarTempoRelativo } from "@/lib/tempo-relativo";

/** Uma linha do histórico de acessos, pronta para o `HistoricoDeAcessos`. */
export type ItemDoHistorico = {
  id: string;
  acao: "entrou" | "abriu" | "baixou";
  /** ISO, para o `<time dateTime>`. */
  enviadoEm: string;
  /** "02/12/2026 10:00" (horário de Brasília). */
  quando: string;
  /** "há 2 horas"; `null` depois de 30 dias. */
  quandoRelativo: string | null;
  /** "Abriu foto.jpg", "Entrou no portal com o CNPJ 12.345.678/0001-90". */
  descricao: string;
  /** O nome do arquivo; `null` no login. */
  arquivo: string | null;
};

/** Um leitor, ou uma fábrica dele (que pode lançar, como as de `dependencias.ts`). */
export type FonteDoLeitor =
  LeitorDeAcessos | (() => LeitorDeAcessos | Promise<LeitorDeAcessos>);

export async function resolverLeitor(
  fonte: FonteDoLeitor,
): Promise<LeitorDeAcessos> {
  return typeof fonte === "function" ? await fonte() : fonte;
}

// Controles e caracteres bidi (U+202A a U+202E, U+2066 a U+2069, U+200E e
// U+200F): um nome como "fatura<U+202E>fdp.exe" apareceria como "faturaexe.pdf".
const CONTROLE_OU_BIDI = /[\p{Cc}\u202A-\u202E\u2066-\u2069\u200E\u200F]/gu;

/** O nome do arquivo sem controles nem caracteres que invertem o texto. */
function nomeSeguro(nome: string): string {
  return nome.replace(CONTROLE_OU_BIDI, "");
}

function montarItem(registro: RegistroDeAcesso, agora: Date): ItemDoHistorico {
  const base = {
    id: registro.id,
    enviadoEm: registro.em.toISOString(),
    quando: formatarDataEHora(registro.em),
    quandoRelativo: formatarTempoRelativo(registro.em, agora),
  };
  if (registro.tipo === "login") {
    return {
      ...base,
      acao: "entrou",
      descricao: `Entrou no portal com o CNPJ ${formatarCnpj(registro.cnpjUsado)}`,
      arquivo: null,
    };
  }
  const nome = nomeSeguro(registro.nome);
  return {
    ...base,
    acao: registro.acao,
    descricao: `${registro.acao === "baixou" ? "Baixou" : "Abriu"} ${nome}`,
    arquivo: nome,
  };
}

/** Do mais recente para o mais antigo, no máximo `limite` itens. */
export function montarHistorico(
  registros: RegistroDeAcesso[],
  agora: Date,
  limite: number = registros.length,
): ItemDoHistorico[] {
  return [...registros]
    .sort((a, b) => b.em.getTime() - a.em.getTime())
    .slice(0, limite)
    .map((r) => montarItem(r, agora));
}

/**
 * O histórico de um associado para a tela do admin (card #7). Se o leitor
 * falha (ou ainda não está ligado, #5), devolve `indisponivel`: a tela avisa,
 * em vez de dizer que não há acessos.
 */
export async function carregarHistorico(
  fonte: FonteDoLeitor,
  associadoId: string,
  limite: number,
  agora: Date = new Date(),
): Promise<{ itens: ItemDoHistorico[]; indisponivel: boolean }> {
  try {
    const leitor = await resolverLeitor(fonte);
    const registros = await leitor.historico(associadoId, limite);
    return {
      itens: montarHistorico(registros, agora, limite),
      indisponivel: false,
    };
  } catch {
    return { itens: [], indisponivel: true };
  }
}
