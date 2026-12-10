// Quando um lote de arquivos novos fecha e o aviso sai. Regra pura, sem relógio.

export type RegraDoLote = {
  /** Tempo sem arquivo novo para o lote fechar. */
  silencioMs: number;
  /** Teto desde o primeiro arquivo, mesmo com arquivo chegando. */
  esperaMaximaMs: number;
};

export type MotivoDeFechamento = "silencio" | "espera-maxima";

export type DecisaoDeFechamento = {
  fechar: boolean;
  motivo: MotivoDeFechamento | null;
  fechaEm: Date;
};

/** O cron roda a cada 15 minutos (veja docs/cards/18). */
export const INTERVALO_DO_CRON_MS = 15 * 60_000;

/**
 * `primeiroEm` e `ultimoEm` são as horas em que o cron viu os arquivos. O lote
 * fecha no que vier primeiro: `ultimoEm` + silêncio ou `primeiroEm` + espera
 * máxima. Estar exatamente no limite fecha.
 */
export function decidirFechamento(
  lote: { primeiroEm: Date; ultimoEm: Date },
  agora: Date,
  regra: RegraDoLote,
): DecisaoDeFechamento {
  for (const ms of [regra.silencioMs, regra.esperaMaximaMs]) {
    if (!Number.isFinite(ms) || ms <= 0) {
      throw new Error("Regra do lote inválida: tempos precisam ser positivos.");
    }
  }
  // Relógio mexido (`ultimoEm` antes de `primeiroEm`): conta do primeiro.
  const ultimo = Math.max(lote.ultimoEm.getTime(), lote.primeiroEm.getTime());
  const porSilencio = ultimo + regra.silencioMs;
  const porEspera = lote.primeiroEm.getTime() + regra.esperaMaximaMs;
  const fechaEm = Math.min(porSilencio, porEspera);
  const fechar = agora.getTime() >= fechaEm;
  return {
    fechar,
    motivo: fechar
      ? porSilencio <= porEspera
        ? "silencio"
        : "espera-maxima"
      : null,
    fechaEm: new Date(fechaEm),
  };
}

/** A hora em que o aviso de fato sai: a próxima execução do cron a partir de `fechaEm`. */
export function quandoSai(fechaEm: Date): Date {
  const ms = Math.ceil(fechaEm.getTime() / INTERVALO_DO_CRON_MS);
  return new Date(ms * INTERVALO_DO_CRON_MS);
}
