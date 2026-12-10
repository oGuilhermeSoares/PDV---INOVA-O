import { describe, expect, test, vi } from "vitest";

import { DependenciasNaoConfiguradas } from "@/lib/acesso-a-arquivos/portas";

// `server-only` falha fora do servidor do Next: aqui é só um marcador.
vi.mock("server-only", () => ({}));

describe("obterDependenciasDaArea", () => {
  test("enquanto os cards #4, #5/#8 e #6/#10 não existem, lança DependenciasNaoConfiguradas", async () => {
    const { obterDependenciasDaArea } =
      await import("@/lib/area-do-associado/dependencias");
    await expect(obterDependenciasDaArea()).rejects.toBeInstanceOf(
      DependenciasNaoConfiguradas,
    );
  });
});
