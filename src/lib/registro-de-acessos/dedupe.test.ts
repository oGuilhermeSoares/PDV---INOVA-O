import { expect, test } from "vitest";

import { JANELA_DE_DEDUPE_MS } from "@/lib/registro-de-acessos/dedupe";

test("a janela de dedupe é de 10 minutos", () => {
  expect(JANELA_DE_DEDUPE_MS).toBe(600_000);
});
