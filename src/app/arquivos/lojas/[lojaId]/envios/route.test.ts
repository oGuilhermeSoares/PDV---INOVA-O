import { describe, expect, test, vi } from "vitest";

import { DependenciasNaoConfiguradas } from "@/lib/envios/portas";

// O `dependencias.ts` é server-only; aqui ele é trocado pela versão real das
// fábricas, que lançam "não configurado".
vi.mock("@/lib/envios/dependencias", () => ({
  obterDependencias: () => {
    throw new DependenciasNaoConfiguradas();
  },
}));

import { POST as INICIAR } from "./route";
import { POST as CONCLUIR } from "./concluir/route";
import { POST as FECHAR } from "./fechar/route";

const ctx = { params: Promise.resolve({ lojaId: "loja-1" }) };

describe("rotas de envio, ligadas às dependências reais", () => {
  test.each([
    ["iniciar", INICIAR],
    ["concluir", CONCLUIR],
    ["fechar", FECHAR],
  ])(
    "%s responde 503 enquanto o Graph e o login não existem",
    async (_n, POST) => {
      const r = await POST(
        new Request("https://portal.exemplo.com.br/x", {
          method: "POST",
          body: "{}",
        }),
        ctx,
      );
      expect(r.status).toBe(503);
      expect(r.headers.get("Cache-Control")).toBe("private, no-store");
    },
  );
});
