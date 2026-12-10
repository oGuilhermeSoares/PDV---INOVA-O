import { describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { DependenciasNaoConfiguradas } from "@/lib/acesso-a-arquivos/portas";
import { criarRotaDeLimpeza } from "@/lib/registro-de-acessos/rota-de-limpeza";
import { criarRegistroEmMemoria } from "@/testes/registro-de-acessos-em-memoria";

const SEGREDO = "segredo-do-cron-1234567890";
const AGORA = new Date("2026-12-02T15:00:00Z");

function montar(
  sobrescrever: Partial<Parameters<typeof criarRotaDeLimpeza>[0]> = {},
) {
  const reg = criarRegistroEmMemoria();
  const log = vi.fn();
  const rota = criarRotaDeLimpeza({
    configuracao: async () => ({ cronSecret: SEGREDO, meses: 12 }),
    limpador: () => reg,
    agora: () => AGORA,
    log,
    ...sobrescrever,
  });
  return { reg, log, rota };
}
const com = (autorizacao?: string) =>
  new Request("http://localhost/api/cron/limpar-acessos", {
    headers: autorizacao ? { authorization: autorizacao } : {},
  });

describe("rota de limpeza", () => {
  test("sem CRON_SECRET configurado: 503, mesmo com cabeçalho", async () => {
    const { rota } = montar({
      configuracao: async () => ({ cronSecret: undefined, meses: 12 }),
    });
    expect((await rota(com("Bearer qualquer"))).status).toBe(503);
  });

  test("ambiente inválido (a configuração lança): 503", async () => {
    const { rota } = montar({
      configuracao: async () => {
        throw new DependenciasNaoConfiguradas();
      },
    });
    expect((await rota(com(`Bearer ${SEGREDO}`))).status).toBe(503);
  });

  test("sem Authorization: 401, e nada é apagado", async () => {
    const { rota, reg } = montar();
    reg.logins.push({
      id: "x",
      associadoId: "a",
      cnpjUsado: "1",
      em: new Date("2020-01-01"),
    });
    const r = await rota(com());
    expect(r.status).toBe(401);
    expect(reg.logins).toHaveLength(1);
  });

  test.each([
    "Bearer errado",
    `Bearer ${SEGREDO}x`,
    `Bearer ${SEGREDO.slice(0, -1)}`,
    SEGREDO,
    `Basic ${SEGREDO}`,
    "Bearer ",
  ])("segredo errado (%s): 401", async (cabecalho) => {
    const { rota } = montar();
    expect((await rota(com(cabecalho))).status).toBe(401);
  });

  test("limpador não configurado: 503", async () => {
    const { rota } = montar({
      limpador: () => {
        throw new DependenciasNaoConfiguradas();
      },
    });
    expect((await rota(com(`Bearer ${SEGREDO}`))).status).toBe(503);
  });

  test("segredo certo: 200 com a contagem, e apaga só o antigo", async () => {
    const { rota, reg } = montar();
    reg.logins.push(
      { id: "1", associadoId: "a", cnpjUsado: "1", em: new Date("2025-01-01") },
      { id: "2", associadoId: "a", cnpjUsado: "1", em: new Date("2026-11-01") },
    );
    const r = await rota(com(`Bearer ${SEGREDO}`));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ apagados: 1 });
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(reg.logins.map((l) => l.id)).toEqual(["2"]);
  });

  test("o esquema Bearer não diferencia maiúsculas", async () => {
    const { rota } = montar();
    expect((await rota(com(`bearer ${SEGREDO}`))).status).toBe(200);
  });

  test("falha ao apagar: 500, só o nome do erro no log", async () => {
    const { rota, reg, log } = montar();
    reg.falhar = true;
    const r = await rota(com(`Bearer ${SEGREDO}`));
    expect(r.status).toBe(500);
    const linha = String(log.mock.calls[0][0]);
    expect(JSON.parse(linha)).toMatchObject({ erro: "Error" });
    expect(linha).not.toContain("banco fora do ar");
    expect(linha).not.toContain(SEGREDO);
    expect(await r.text()).not.toContain(SEGREDO);
  });
});
