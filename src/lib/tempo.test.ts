import { expect, test } from "vitest";

import { formatarContagem, formatarDataEHora } from "@/lib/tempo";

test.each([
  [45, "0:45"],
  [125, "2:05"],
  [600, "10:00"],
  [0, "0:00"],
])("formatarContagem(%s) é %s", (segundos, esperado) => {
  expect(formatarContagem(segundos)).toBe(esperado);
});

test("tempo negativo aparece como 0:00", () => {
  expect(formatarContagem(-3)).toBe("0:00");
});

test("arredonda para cima, para não mostrar 0:00 antes da hora", () => {
  expect(formatarContagem(44.2)).toBe("0:45");
});

test("formatarDataEHora usa o horário de Brasília", () => {
  expect(formatarDataEHora(new Date("2026-11-30T15:30:00Z"))).toBe(
    "30/11/2026 12:30",
  );
  expect(formatarDataEHora(new Date("2026-12-01T02:05:00Z"))).toBe(
    "30/11/2026 23:05",
  );
});
