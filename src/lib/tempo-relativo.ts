// "Há quanto tempo", para listas. Fica fora de `tempo.ts` para não conflitar
// com o card #7, que também mexe naquele arquivo.

const MINUTO = 60_000;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;
const FUSO = "America/Sao_Paulo";

const RELATIVO = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" });
// "anteontem" é a forma de `numeric: "auto"` para 2 dias; a lista diz "há 2 dias".
const RELATIVO_NUMERICO = new Intl.RelativeTimeFormat("pt-BR", {
  numeric: "always",
});
const DIA_DE_BRASILIA = new Intl.DateTimeFormat("en-CA", {
  timeZone: FUSO,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** O número do dia de calendário em Brasília (para contar dias entre datas). */
function numeroDoDia(data: Date): number {
  const [ano, mes, dia] = DIA_DE_BRASILIA.format(data).split("-").map(Number);
  return Date.UTC(ano, mes - 1, dia) / DIA;
}

/**
 * Tempo desde a data, para listas: "agora há pouco", "há 5 minutos",
 * "há 2 horas", "ontem", "há 3 dias".
 *
 * - Menos de 1 minuto, ou data no futuro: "agora há pouco".
 * - Menos de 1 hora: minutos. No mesmo dia de calendário: horas.
 * - Dias anteriores: "ontem" e "há N dias" contam **dias de calendário em
 *   Brasília** (23:00 de ontem é "ontem" mesmo às 22:30 de hoje), não blocos
 *   de 24 horas.
 * - Mais de 30 dias de calendário: `null`, e a tela mostra só a data.
 */
export function formatarTempoRelativo(
  data: Date,
  agora: Date = new Date(),
): string | null {
  const diferenca = agora.getTime() - data.getTime();
  if (diferenca < MINUTO) return "agora há pouco";
  if (diferenca < HORA) {
    return RELATIVO.format(-Math.floor(diferenca / MINUTO), "minute");
  }
  const dias = numeroDoDia(agora) - numeroDoDia(data);
  if (dias <= 0) return RELATIVO.format(-Math.floor(diferenca / HORA), "hour");
  if (dias > 30) return null;
  return (dias === 1 ? RELATIVO : RELATIVO_NUMERICO).format(-dias, "day");
}
