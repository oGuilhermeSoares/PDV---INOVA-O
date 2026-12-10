import { formatarDataEHora } from "@/lib/tempo";
import { formatarTempoRelativo } from "@/lib/tempo-relativo";

/** O "último acesso" pronto para a tela: texto, relativo e ISO (para `<time>`). */
export type UltimoAcessoFormatado = {
  /** "02/12/2026 10:00" (horário de Brasília) ou "Nunca acessou". */
  texto: string;
  /** "há 2 horas"; `null` depois de 30 dias ou quando nunca acessou. */
  relativo: string | null;
  iso: string | null;
  nunca: boolean;
};

export function formatarUltimoAcesso(
  em: Date | null,
  agora: Date = new Date(),
): UltimoAcessoFormatado {
  if (!em) {
    return { texto: "Nunca acessou", relativo: null, iso: null, nunca: true };
  }
  return {
    texto: formatarDataEHora(em),
    relativo: formatarTempoRelativo(em, agora),
    iso: em.toISOString(),
    nunca: false,
  };
}
