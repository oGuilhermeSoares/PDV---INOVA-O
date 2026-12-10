import { describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { DependenciasNaoConfiguradas } from "@/lib/aviso-automatico/portas";
import { criarRotaDeVerificacao } from "@/lib/aviso-automatico/rota-de-verificacao";
import {
  L,
  MINUTO,
  criarCenarioDeAviso,
  mudancaDeArquivo,
} from "@/testes/aviso-automatico-em-memoria";

const SEGREDO = "segredo-do-cron-1234567890-abcdefghij";
const REGRA = { silencioMs: 60 * MINUTO, esperaMaximaMs: 480 * MINUTO };

type Config = Awaited<
  ReturnType<Parameters<typeof criarRotaDeVerificacao>[0]["configuracao"]>
>;

async function montar(config: Partial<Config> = {}) {
  const c = await criarCenarioDeAviso();
  const log = vi.fn();
  const rota = criarRotaDeVerificacao({
    configuracao: async () => ({
      cronSecret: SEGREDO,
      destino: "equipe",
      regra: REGRA,
      ...config,
    }),
    dependencias: () => c,
    agora: c.relogio.agora,
    log,
  });
  return { ...c, log, rota };
}
const com = (autorizacao?: string) =>
  new Request("http://localhost/api/cron/verificar-novidades", {
    headers: autorizacao ? { authorization: autorizacao } : {},
  });

describe("rota de verificação", () => {
  test("sem CRON_SECRET configurado: 503, mesmo com cabeçalho", async () => {
    const { rota } = await montar({ cronSecret: undefined });
    expect((await rota(com("Bearer qualquer"))).status).toBe(503);
  });

  test("ambiente inválido (a configuração lança): 503", async () => {
    const { rota } = await montar();
    const outra = criarRotaDeVerificacao({
      configuracao: async () => {
        throw new DependenciasNaoConfiguradas();
      },
      dependencias: () => {
        throw new Error("não devia chegar");
      },
    });
    expect((await outra(com(`Bearer ${SEGREDO}`))).status).toBe(503);
    expect(rota).toBeDefined();
  });

  test("sem Authorization: 401, e nada é lido", async () => {
    const c = await montar();
    const r = await c.rota(com());
    expect(r.status).toBe(401);
    expect(c.detector.chamadas).toEqual([]);
  });

  test.each([
    "Bearer errado",
    `Bearer ${SEGREDO}x`,
    `Bearer ${SEGREDO.slice(0, -1)}`,
    SEGREDO,
    `Basic ${SEGREDO}`,
    "Bearer ",
  ])("segredo errado (%s): 401", async (cabecalho) => {
    const { rota } = await montar();
    expect((await rota(com(cabecalho))).status).toBe(401);
  });

  test("dependências não configuradas: 503", async () => {
    const outra = criarRotaDeVerificacao({
      configuracao: async () => ({
        cronSecret: SEGREDO,
        destino: "equipe",
        regra: REGRA,
      }),
      dependencias: () => {
        throw new DependenciasNaoConfiguradas();
      },
    });
    const r = await outra(com(`Bearer ${SEGREDO}`));
    expect(r.status).toBe(503);
    expect(r.headers.get("cache-control")).toBe("private, no-store");
  });

  test("destino desligado: 200 com ativo false, sem ler nada nem precisar das dependências", async () => {
    const c = await montar({ destino: "desligado" });
    const r = await c.rota(com(`Bearer ${SEGREDO}`));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ativo: false });
    expect(c.detector.chamadas).toEqual([]);

    const semDependencias = criarRotaDeVerificacao({
      configuracao: async () => ({
        cronSecret: SEGREDO,
        destino: "desligado",
        regra: REGRA,
      }),
      dependencias: () => {
        throw new DependenciasNaoConfiguradas();
      },
    });
    expect((await semDependencias(com(`Bearer ${SEGREDO}`))).status).toBe(200);
  });

  test("segredo certo: 200 com as contagens e sem cache", async () => {
    const c = await montar();
    c.detector.definir(L("t0"), {
      itens: [mudancaDeArquivo("a", { criadoEm: c.relogio.agora() })],
      proximoLink: L("t1"),
      completo: true,
    });
    const r = await c.rota(com(`Bearer ${SEGREDO}`));
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(await r.json()).toEqual({
      ativo: true,
      novos: 1,
      lotesEnviados: 0,
      lotesDescartados: 0,
      lotesIncertos: 0,
      falhas: 0,
    });
  });

  test("o esquema Bearer não diferencia maiúsculas", async () => {
    const { rota } = await montar();
    expect((await rota(com(`bearer ${SEGREDO}`))).status).toBe(200);
  });

  test("falha ao verificar: 500, só o nome do erro no log, sem vazar nada", async () => {
    const c = await montar();
    c.detector.definir(
      L("t0"),
      new Error("link=https://graph/secreto token=abc"),
    );
    const r = await c.rota(com(`Bearer ${SEGREDO}`));
    expect(r.status).toBe(500);
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    const linha = String(c.log.mock.calls[0][0]);
    expect(JSON.parse(linha)).toEqual({
      evento: "aviso-automatico-verificacao-falhou",
      erro: "Error",
    });
    for (const proibido of ["secreto", "token", SEGREDO, "contato@"]) {
      expect(linha).not.toContain(proibido);
      expect(await r.clone().text()).not.toContain(proibido);
    }
  });
});
