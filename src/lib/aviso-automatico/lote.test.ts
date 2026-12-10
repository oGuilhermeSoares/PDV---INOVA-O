import { describe, expect, test } from "vitest";

import { decidirFechamento, quandoSai } from "@/lib/aviso-automatico/lote";

const MIN = 60_000;
const REGRA = { silencioMs: 60 * MIN, esperaMaximaMs: 480 * MIN };
const T0 = new Date("2026-12-02T12:00:00Z");
const depois = (base: Date, minutos: number) =>
  new Date(base.getTime() + minutos * MIN);

describe("decidirFechamento", () => {
  test("nada sai antes do silêncio", () => {
    const lote = { primeiroEm: T0, ultimoEm: T0 };
    const r = decidirFechamento(lote, depois(T0, 59), REGRA);
    expect(r).toEqual({
      fechar: false,
      motivo: null,
      fechaEm: depois(T0, 60),
    });
  });

  test("igual ao limite do silêncio fecha", () => {
    const lote = { primeiroEm: T0, ultimoEm: T0 };
    const r = decidirFechamento(lote, depois(T0, 60), REGRA);
    expect(r.fechar).toBe(true);
    expect(r.motivo).toBe("silencio");
  });

  test("novidade reinicia o silêncio", () => {
    const lote = { primeiroEm: T0, ultimoEm: depois(T0, 30) };
    expect(decidirFechamento(lote, depois(T0, 60), REGRA).fechar).toBe(false);
    const r = decidirFechamento(lote, depois(T0, 90), REGRA);
    expect(r.fechar).toBe(true);
    expect(r.fechaEm).toEqual(depois(T0, 90));
  });

  test("a espera máxima força o fechamento mesmo com arquivo chegando", () => {
    const lote = { primeiroEm: T0, ultimoEm: depois(T0, 470) };
    expect(decidirFechamento(lote, depois(T0, 479), REGRA).fechar).toBe(false);
    const r = decidirFechamento(lote, depois(T0, 480), REGRA);
    expect(r).toEqual({
      fechar: true,
      motivo: "espera-maxima",
      fechaEm: depois(T0, 480),
    });
  });

  test("o limite que vem primeiro é o que vale", () => {
    const lote = { primeiroEm: T0, ultimoEm: depois(T0, 470) };
    expect(decidirFechamento(lote, depois(T0, 600), REGRA).motivo).toBe(
      "espera-maxima",
    );
    const parado = { primeiroEm: T0, ultimoEm: T0 };
    expect(decidirFechamento(parado, depois(T0, 600), REGRA).motivo).toBe(
      "silencio",
    );
  });
});

describe("quandoSai", () => {
  test("arredonda para cima até a próxima execução do cron (15 min)", () => {
    expect(quandoSai(new Date("2026-12-02T13:00:00Z"))).toEqual(
      new Date("2026-12-02T13:00:00Z"),
    );
    expect(quandoSai(new Date("2026-12-02T13:00:01Z"))).toEqual(
      new Date("2026-12-02T13:15:00Z"),
    );
    expect(quandoSai(new Date("2026-12-02T13:07:30Z"))).toEqual(
      new Date("2026-12-02T13:15:00Z"),
    );
  });
});

describe("decidirFechamento: casos de borda", () => {
  test("relógio que voltou (agora antes do último arquivo): não fecha", () => {
    const lote = { primeiroEm: T0, ultimoEm: depois(T0, 30) };
    const r = decidirFechamento(lote, depois(T0, 10), REGRA);
    expect(r.fechar).toBe(false);
    expect(r.fechaEm).toEqual(depois(T0, 90));
  });

  test("ultimoEm antes de primeiroEm (relógio mexido): conta a partir do primeiro", () => {
    const lote = { primeiroEm: T0, ultimoEm: depois(T0, -20) };
    const r = decidirFechamento(lote, depois(T0, 59), REGRA);
    expect(r).toEqual({ fechar: false, motivo: null, fechaEm: depois(T0, 60) });
  });

  test.each([
    { silencioMs: NaN, esperaMaximaMs: 480 * MIN },
    { silencioMs: 60 * MIN, esperaMaximaMs: NaN },
    { silencioMs: -1, esperaMaximaMs: 480 * MIN },
    { silencioMs: 60 * MIN, esperaMaximaMs: 0 },
    { silencioMs: Infinity, esperaMaximaMs: 480 * MIN },
  ])("regra inválida %j lança erro claro", (regra) => {
    expect(() =>
      decidirFechamento({ primeiroEm: T0, ultimoEm: T0 }, T0, regra),
    ).toThrow("Regra do lote inválida");
  });
});
