import { describe, expect, test } from "vitest";

import { carregarUltimosAcessos } from "@/lib/registro-de-acessos/ultimos-acessos";
import { criarRegistroEmMemoria } from "@/testes/registro-de-acessos-em-memoria";

const AGORA = new Date("2026-12-02T15:00:00Z");

describe("carregarUltimosAcessos", () => {
  test("vale o mais recente entre login e arquivo", async () => {
    const reg = criarRegistroEmMemoria();
    await reg.gravarLogin({
      associadoId: "a",
      cnpjUsado: "1",
      em: new Date("2026-12-02T13:00:00Z"),
    });
    await reg.gravarArquivo({
      associadoId: "a",
      itemId: "i",
      nome: "f.jpg",
      acao: "abriu",
      em: new Date("2026-12-02T14:00:00Z"),
    });
    await reg.gravarLogin({
      associadoId: "b",
      cnpjUsado: "2",
      em: new Date("2026-12-01T14:00:00Z"),
    });
    await reg.gravarArquivo({
      associadoId: "b",
      itemId: "i",
      nome: "f.jpg",
      acao: "baixou",
      em: new Date("2026-11-30T14:00:00Z"),
    });
    const r = await carregarUltimosAcessos(reg, ["a", "b"], AGORA);
    expect(r.indisponivel).toBe(false);
    expect(r.porAssociado.a.iso).toBe("2026-12-02T14:00:00.000Z");
    expect(r.porAssociado.b.iso).toBe("2026-12-01T14:00:00.000Z");
  });

  test("sem registro: Nunca acessou", async () => {
    const reg = criarRegistroEmMemoria();
    const r = await carregarUltimosAcessos(reg, ["a"], AGORA);
    expect(r.porAssociado.a).toMatchObject({
      texto: "Nunca acessou",
      nunca: true,
    });
  });

  test("id que o leitor não devolveu também é Nunca acessou", async () => {
    const leitor = {
      ultimoAcessoPorAssociado: async () => ({}),
      historico: async () => [],
    };
    const r = await carregarUltimosAcessos(leitor, ["x"], AGORA);
    expect(r.porAssociado.x.nunca).toBe(true);
  });

  test("uma só chamada para vários associados", async () => {
    const reg = criarRegistroEmMemoria();
    await carregarUltimosAcessos(reg, ["a", "b", "c", "a"], AGORA);
    expect(reg.chamadasDoUltimoAcesso).toBe(1);
  });

  test("sem ids, não chama o leitor", async () => {
    const reg = criarRegistroEmMemoria();
    const r = await carregarUltimosAcessos(reg, [], AGORA);
    expect(r).toEqual({ porAssociado: {}, indisponivel: false });
    expect(reg.chamadasDoUltimoAcesso).toBe(0);
  });

  test("erro vira indisponível, sem datas", async () => {
    const reg = criarRegistroEmMemoria();
    reg.falhar = true;
    expect(await carregarUltimosAcessos(reg, ["a"], AGORA)).toEqual({
      porAssociado: {},
      indisponivel: true,
    });
  });

  test("aceita uma fábrica, e uma fábrica que lança vira indisponível", async () => {
    const reg = criarRegistroEmMemoria();
    const ok = await carregarUltimosAcessos(() => reg, ["a"], AGORA);
    expect(ok.indisponivel).toBe(false);
    const r = await carregarUltimosAcessos(
      () => {
        throw new Error("x");
      },
      ["a"],
      AGORA,
    );
    expect(r.indisponivel).toBe(true);
  });
});
