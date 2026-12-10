import { describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { alterarAvisoAutomatico } from "@/app/admin/aviso-automatico/acoes";

describe("alterarAvisoAutomatico (a server action de verdade)", () => {
  test("sem as dependências ligadas, responde 503 em vez de lançar", async () => {
    await expect(alterarAvisoAutomatico("assoc-1", false)).resolves.toEqual({
      ok: false,
      status: 503,
      erro: "O aviso automático ainda não está disponível.",
    });
  });

  test("entrada inválida: 400, mesmo sem dependências", async () => {
    await expect(alterarAvisoAutomatico("../x", true)).resolves.toMatchObject({
      ok: false,
      status: 400,
    });
  });
});
