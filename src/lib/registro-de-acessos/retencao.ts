import type { LimpadorDeAcessos } from "@/lib/registro-de-acessos/portas";

/**
 * A data de `meses` meses atrás (meses de calendário, no mesmo dia e hora, em
 * UTC). Se o dia não existe no mês de destino, vai para o fim dele: 31/03 menos
 * 1 mês é 28/02 (ou 29/02 em ano bissexto).
 */
export function dataDeCorte(agora: Date, meses: number): Date {
  const total = agora.getUTCFullYear() * 12 + agora.getUTCMonth() - meses;
  const ano = Math.floor(total / 12);
  const mes = total - ano * 12;
  const ultimoDia = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      ano,
      mes,
      Math.min(agora.getUTCDate(), ultimoDia),
      agora.getUTCHours(),
      agora.getUTCMinutes(),
      agora.getUTCSeconds(),
      agora.getUTCMilliseconds(),
    ),
  );
}

/** Apaga o que passou do prazo e devolve quantos registros eram. */
export function limparAcessosAntigos(
  limpador: LimpadorDeAcessos,
  agora: Date,
  meses: number,
): Promise<number> {
  return limpador.apagarAnterioresA(dataDeCorte(agora, meses));
}
