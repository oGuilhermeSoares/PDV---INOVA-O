import { describe, expect, test, vi } from "vitest";

// `server-only` falha fora do servidor do Next: aqui é só um marcador.
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "sessao=abc" }),
}));

describe("carregarParaAPagina", () => {
  test("sem os cards das portas, a página recebe 'indisponivel' (e não quebra)", async () => {
    const { carregarParaAPagina } =
      await import("@/lib/area-do-associado/da-pagina");
    await expect(carregarParaAPagina()).resolves.toEqual({
      tipo: "indisponivel",
    });
  });
});
