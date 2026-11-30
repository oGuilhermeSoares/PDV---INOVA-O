import { describe, expect, test, vi } from "vitest";

import { DependenciasNaoConfiguradas } from "@/lib/envios/portas";

const env = vi.hoisted((): { ENVIO_SEGREDO?: string; APP_URL: string } => ({
  APP_URL: "http://localhost:3000",
}));
vi.mock("@/lib/env", () => ({ env }));

import {
  criarArmazenamentoDeEnvios,
  criarAvisoDoLote,
  criarChecagemDeAcessoDoEnvio,
  criarLimitadorDeTaxa,
  criarRepositorioDeArquivosEnviados,
  obterDependencias,
} from "@/lib/envios/dependencias";

describe("dependências reais do envio", () => {
  test("cada fábrica lança DependenciasNaoConfiguradas enquanto os cards não existem", () => {
    for (const fabrica of [
      criarArmazenamentoDeEnvios,
      criarChecagemDeAcessoDoEnvio,
      criarRepositorioDeArquivosEnviados,
      criarLimitadorDeTaxa,
      criarAvisoDoLote,
    ]) {
      expect(fabrica).toThrow(DependenciasNaoConfiguradas);
    }
  });

  test("sem ENVIO_SEGREDO: não configurado", () => {
    delete env.ENVIO_SEGREDO;
    expect(obterDependencias).toThrow(DependenciasNaoConfiguradas);
  });

  test("com segredo, ainda não configurado (faltam as portas)", () => {
    env.ENVIO_SEGREDO = "e".repeat(32);
    expect(obterDependencias).toThrow(DependenciasNaoConfiguradas);
  });
});
