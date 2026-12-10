import { describe, expect, test } from "vitest";

import { formatarTempoRelativo } from "@/lib/tempo-relativo";

// Horários de Brasília (UTC-3, sem horário de verão desde 2019).
const brasilia = (iso: string) => new Date(`${iso}-03:00`);
const AGORA = brasilia("2026-11-26T12:00:00");
const antes = (ms: number) => new Date(AGORA.getTime() - ms);
const MIN = 60_000;
const HORA = 60 * MIN;

describe("formatarTempoRelativo", () => {
  test("limites de segundos e minutos", () => {
    expect(formatarTempoRelativo(antes(59_900), AGORA)).toBe("agora há pouco");
    expect(formatarTempoRelativo(antes(60_000), AGORA)).toBe("há 1 minuto");
    expect(formatarTempoRelativo(antes(45 * MIN), AGORA)).toBe("há 45 minutos");
    expect(formatarTempoRelativo(antes(60 * MIN - 1), AGORA)).toBe(
      "há 59 minutos",
    );
    expect(formatarTempoRelativo(antes(60 * MIN), AGORA)).toBe("há 1 hora");
    expect(formatarTempoRelativo(antes(2 * HORA), AGORA)).toBe("há 2 horas");
  });

  test("data no futuro vira 'agora há pouco'", () => {
    expect(formatarTempoRelativo(new Date(AGORA.getTime() + HORA), AGORA)).toBe(
      "agora há pouco",
    );
  });

  test("ontem e há N dias contam dias de calendário de Brasília", () => {
    // 23:00 de ontem, visto às 22:30 de hoje: 23,5 h, mas é ontem.
    expect(
      formatarTempoRelativo(
        brasilia("2026-11-25T23:00:00"),
        brasilia("2026-11-26T22:30:00"),
      ),
    ).toBe("ontem");
    // 30/11 19:00 visto em 02/12 01:00: 30 h, mas são 2 dias de calendário.
    expect(
      formatarTempoRelativo(
        brasilia("2026-11-30T19:00:00"),
        brasilia("2026-12-02T01:00:00"),
      ),
    ).toBe("há 2 dias");
    expect(
      formatarTempoRelativo(
        brasilia("2026-11-23T09:00:00"),
        brasilia("2026-11-26T08:00:00"),
      ),
    ).toBe("há 3 dias");
  });

  test("perto da meia-noite, o minuto vence o calendário", () => {
    expect(
      formatarTempoRelativo(
        brasilia("2026-11-25T23:50:00"),
        brasilia("2026-11-26T00:10:00"),
      ),
    ).toBe("há 20 minutos");
  });

  test("o dia é o de Brasília, não o de UTC", () => {
    // 22:00 em Brasília já é dia seguinte em UTC.
    expect(
      formatarTempoRelativo(
        new Date("2026-11-26T01:00:00Z"), // 25/11 22:00 em Brasília
        new Date("2026-11-26T12:00:00Z"), // 26/11 09:00 em Brasília
      ),
    ).toBe("ontem");
  });

  test("até 30 dias de calendário mostra o relativo; depois, null", () => {
    expect(
      formatarTempoRelativo(
        brasilia("2026-10-27T12:00:00"),
        brasilia("2026-11-26T12:00:00"),
      ),
    ).toBe("há 30 dias");
    expect(
      formatarTempoRelativo(
        brasilia("2026-10-26T23:00:00"),
        brasilia("2026-11-26T12:00:00"),
      ),
    ).toBeNull();
  });
});
