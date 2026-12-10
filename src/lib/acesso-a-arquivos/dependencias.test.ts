import { describe, expect, test, vi } from "vitest";

import { DependenciasNaoConfiguradas } from "@/lib/acesso-a-arquivos/portas";

// `server-only` falha fora do servidor do Next: aqui é só um marcador.
vi.mock("server-only", () => ({}));
// Com as variáveis do SharePoint preenchidas, ainda faltam as portas dos cards.
vi.mock("@/lib/env", () => ({
  env: { SHAREPOINT_DRIVE_ID: "drive", SHAREPOINT_PASTA_LOJAS_ID: "lojas" },
}));

describe("obterDependencias", () => {
  test("enquanto os cards #4, #5, #6 e #10 não existem, lança 503", async () => {
    const { obterDependencias } =
      await import("@/lib/acesso-a-arquivos/dependencias");
    await expect(obterDependencias()).rejects.toBeInstanceOf(
      DependenciasNaoConfiguradas,
    );
  });
});
