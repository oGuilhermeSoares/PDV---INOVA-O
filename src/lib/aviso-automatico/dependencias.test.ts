import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  criarPecasDaVerificacao,
  lerConfiguracaoDoAviso,
} from "@/lib/aviso-automatico/dependencias";
import { DependenciasNaoConfiguradas } from "@/lib/aviso-automatico/portas";

const SEGREDO = "a".repeat(32);

function comEnv(env: Record<string, unknown>) {
  vi.resetModules();
  vi.doMock("@/lib/env", () => ({ env }));
}

afterEach(() => {
  vi.doUnmock("@/lib/env");
  vi.resetModules();
});

describe("lerConfiguracaoDoAviso", () => {
  test("sem variáveis: destino equipe, 60 min de silêncio e 8 h de espera", async () => {
    comEnv({ CRON_SECRET: SEGREDO });
    const { lerConfiguracaoDoAviso: ler } =
      await import("@/lib/aviso-automatico/dependencias");
    expect(await ler()).toEqual({
      cronSecret: SEGREDO,
      destino: "equipe",
      regra: { silencioMs: 60 * 60_000, esperaMaximaMs: 480 * 60_000 },
    });
  });

  test("usa o que está no ambiente", async () => {
    comEnv({
      AVISO_AUTOMATICO_DESTINO: "associado",
      AVISO_AUTOMATICO_SILENCIO_MINUTOS: 30,
      AVISO_AUTOMATICO_ESPERA_MAXIMA_MINUTOS: 120,
    });
    const { lerConfiguracaoDoAviso: ler } =
      await import("@/lib/aviso-automatico/dependencias");
    expect(await ler()).toEqual({
      cronSecret: undefined,
      destino: "associado",
      regra: { silencioMs: 30 * 60_000, esperaMaximaMs: 120 * 60_000 },
    });
  });

  test("espera máxima menor que o silêncio: não configurado", async () => {
    comEnv({
      AVISO_AUTOMATICO_SILENCIO_MINUTOS: 120,
      AVISO_AUTOMATICO_ESPERA_MAXIMA_MINUTOS: 60,
    });
    const { lerConfiguracaoDoAviso: ler } =
      await import("@/lib/aviso-automatico/dependencias");
    // Depois do resetModules, a classe do módulo é outra: importa de novo.
    const { DependenciasNaoConfiguradas: Erro } =
      await import("@/lib/aviso-automatico/portas");
    await expect(ler()).rejects.toBeInstanceOf(Erro);
  });

  test("ambiente inválido (o import de @/lib/env lança): não configurado", async () => {
    vi.resetModules();
    vi.doMock("@/lib/env", () => {
      throw new Error("Configuração de ambiente inválida");
    });
    const { lerConfiguracaoDoAviso: ler } =
      await import("@/lib/aviso-automatico/dependencias");
    // Depois do resetModules, a classe do módulo é outra: importa de novo.
    const { DependenciasNaoConfiguradas: Erro } =
      await import("@/lib/aviso-automatico/portas");
    await expect(ler()).rejects.toBeInstanceOf(Erro);
  });
});

describe("fábricas ainda não ligadas", () => {
  test("as peças da verificação lançam DependenciasNaoConfiguradas", () => {
    expect(() => criarPecasDaVerificacao()).toThrow(
      DependenciasNaoConfiguradas,
    );
    expect(lerConfiguracaoDoAviso).toBeTypeOf("function");
  });
});
