import { describe, expect, test } from "vitest";

import { formatarUltimoAcesso } from "@/lib/registro-de-acessos/ultimo-acesso";

const AGORA = new Date("2026-12-02T15:00:00Z"); // 12:00 em Brasília

describe("formatarUltimoAcesso", () => {
  test("sem acesso: Nunca acessou", () => {
    expect(formatarUltimoAcesso(null, AGORA)).toEqual({
      texto: "Nunca acessou",
      relativo: null,
      iso: null,
      nunca: true,
    });
  });

  test("data e hora no horário de Brasília, com o relativo", () => {
    expect(
      formatarUltimoAcesso(new Date("2026-12-02T13:00:00Z"), AGORA),
    ).toEqual({
      texto: "02/12/2026 10:00",
      relativo: "há 2 horas",
      iso: "2026-12-02T13:00:00.000Z",
      nunca: false,
    });
  });

  test("meia-noite em Brasília ainda é o dia anterior em UTC", () => {
    const r = formatarUltimoAcesso(new Date("2026-12-02T02:30:00Z"), AGORA);
    expect(r.texto).toBe("01/12/2026 23:30");
    expect(r.relativo).toBe("ontem");
  });

  test("depois de 30 dias, só a data", () => {
    const r = formatarUltimoAcesso(new Date("2026-09-01T15:00:00Z"), AGORA);
    expect(r.texto).toBe("01/09/2026 12:00");
    expect(r.relativo).toBeNull();
    expect(r.nunca).toBe(false);
  });
});
