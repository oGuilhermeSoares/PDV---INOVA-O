import { describe, expect, test } from "vitest";

import {
  MAX_OBSERVACAO,
  mudarSituacao,
  sessaoDeAdmin,
  type EntradaDaMudanca,
} from "@/lib/situacao-do-associado/mudar-situacao";
import { criarSituacaoEmMemoria } from "@/testes/situacao-do-associado-em-memoria";

const EM = new Date("2026-12-10T12:00:00Z");

function montar(desativados: string[] = []) {
  const s = criarSituacaoEmMemoria(desativados, [
    "assoc-a",
    "assoc-b",
    "assoc-c",
  ]);
  const deps = { registro: s, agora: () => EM };
  const mudar = (e: Partial<EntradaDaMudanca>, adminId = "admin-1") =>
    mudarSituacao(deps, sessaoDeAdmin(adminId), {
      associadoId: "assoc-a",
      ativo: false,
      motivo: "mensalidade",
      ...e,
    });
  return { s, mudar, deps };
}

describe("mudarSituacao", () => {
  test("desativa com motivo, quem e quando", async () => {
    const { s, mudar } = montar();
    const r = await mudar({ observacao: "  Venceu em novembro  " });
    expect(r.tipo).toBe("ok");
    expect(s.desativados.has("assoc-a")).toBe(true);
    expect(s.historico).toEqual([
      {
        associadoId: "assoc-a",
        ativo: false,
        motivo: "mensalidade",
        observacao: "Venceu em novembro",
        adminId: "admin-1",
        em: EM,
      },
    ]);
  });

  test("idempotência: desativar quem já está desativado não grava outra linha", async () => {
    const { s, mudar } = montar();
    await mudar({});
    const r = await mudar({});
    expect(r).toEqual({ tipo: "sem-mudanca" });
    expect(s.historico).toHaveLength(1);
  });

  test("reativar quem já está ativo também não grava", async () => {
    const { s, mudar } = montar();
    const r = await mudar({ ativo: true, motivo: null });
    expect(r).toEqual({ tipo: "sem-mudanca" });
    expect(s.historico).toHaveLength(0);
  });

  test("reativa, sem motivo, e grava a linha", async () => {
    const { s, mudar } = montar(["assoc-a"]);
    const r = await mudar({ ativo: true, motivo: "mensalidade" });
    expect(r.tipo).toBe("ok");
    expect(s.desativados.has("assoc-a")).toBe(false);
    expect(s.historico[0]).toMatchObject({ ativo: true, motivo: null });
  });

  test("ciclo desativar, reativar, desativar: três linhas com motivo e admin certos", async () => {
    const { s, mudar } = montar();
    await mudar({ motivo: "mensalidade" }, "admin-1");
    await mudar({ ativo: true, motivo: null }, "admin-2");
    await mudar({ motivo: "outro" }, "admin-3");
    expect(s.historico.map((m) => [m.ativo, m.motivo, m.adminId])).toEqual([
      [false, "mensalidade", "admin-1"],
      [true, null, "admin-2"],
      [false, "outro", "admin-3"],
    ]);
    expect(await s.estaAtivo("assoc-a")).toBe(false);
  });

  test.each([undefined, null, "", "vencimento", "MENSALIDADE", 7])(
    "motivo inválido (%s) é rejeitado ao desativar",
    async (motivo) => {
      const { s, mudar } = montar();
      const r = await mudar({ motivo: motivo as string });
      expect(r).toMatchObject({ tipo: "invalido", campo: "motivo" });
      expect(s.historico).toHaveLength(0);
      expect(s.desativados.size).toBe(0);
    },
  );

  test("aceita 'outro'", async () => {
    const { mudar } = montar();
    expect((await mudar({ motivo: "outro" })).tipo).toBe("ok");
  });

  test.each([
    null,
    "",
    "  ",
    "adm\nin",
    "admin\n",
    " admin-1",
    "admin 1",
    "a".repeat(65),
    "admin;DROP",
  ])("adminId inválido (%j) é rejeitado", async (adminId) => {
    const { s, mudar } = montar();
    const r = await mudar({}, adminId as string);
    expect(r).toMatchObject({ tipo: "invalido", campo: "adminId" });
    expect(s.historico).toHaveLength(0);
    expect(s.desativados.size).toBe(0);
  });

  test("adminId no limite de 64 caracteres é aceito", async () => {
    const { mudar } = montar();
    expect((await mudar({}, "a".repeat(64))).tipo).toBe("ok");
  });

  test("sem a sessão do admin (objeto vazio ou ausente), recusa", async () => {
    const { s, deps } = montar();
    for (const admin of [undefined, null, {}]) {
      const r = await mudarSituacao(deps, admin as never, {
        associadoId: "assoc-a",
        ativo: false,
        motivo: "outro",
      });
      expect(r).toMatchObject({ tipo: "invalido", campo: "adminId" });
    }
    expect(s.historico).toHaveLength(0);
  });

  test.each([undefined, null, "", "a\nb", "assoc a", "a".repeat(65), 7])(
    "associadoId inválido (%j) é rejeitado",
    async (associadoId) => {
      const { s, mudar } = montar();
      const r = await mudar({ associadoId: associadoId as string });
      expect(r).toMatchObject({ tipo: "invalido", campo: "associadoId" });
      expect(s.historico).toHaveLength(0);
    },
  );

  test.each([undefined, null, "false", 0, 1])(
    "`ativo` que não é booleano (%j) aponta o campo ativo",
    async (ativo) => {
      const { s, mudar } = montar();
      const r = await mudar({ ativo: ativo as unknown as boolean });
      expect(r).toMatchObject({ tipo: "invalido", campo: "ativo" });
      expect(s.historico).toHaveLength(0);
    },
  );

  test("associado inexistente: resultado próprio e nada gravado", async () => {
    const { s, mudar } = montar();
    const r = await mudar({ associadoId: "nao-existe" });
    expect(r).toEqual({ tipo: "associado-inexistente" });
    expect(s.historico).toHaveLength(0);
    expect(s.desativados.size).toBe(0);
  });

  test("falha no meio: nada é gravado, lança, e repetir não duplica", async () => {
    const { s, mudar } = montar();
    s.falharAoAplicar = true;
    await expect(mudar({})).rejects.toThrow();
    expect(s.historico).toHaveLength(0);
    expect(s.desativados.size).toBe(0);
    s.falharAoAplicar = false;
    expect((await mudar({})).tipo).toBe("ok");
    expect((await mudar({})).tipo).toBe("sem-mudanca");
    expect(s.historico).toHaveLength(1);
  });

  test("concorrência: duas desativações simultâneas gravam uma linha só", async () => {
    const { s, mudar } = montar();
    const resultados = await Promise.all([mudar({}), mudar({}), mudar({})]);
    expect(resultados.filter((r) => r.tipo === "ok")).toHaveLength(1);
    expect(resultados.filter((r) => r.tipo === "sem-mudanca")).toHaveLength(2);
    expect(s.historico).toHaveLength(1);
  });

  test("desativar um associado não afeta outro", async () => {
    const { s, mudar } = montar();
    await mudar({});
    expect(await s.estaAtivo("assoc-a")).toBe(false);
    expect(await s.estaAtivo("assoc-b")).toBe(true);
  });

  test("listar devolve a mais recente primeiro, só do associado", async () => {
    const { s, mudar } = montar();
    await mudar({});
    await mudar({ ativo: true, motivo: null });
    await mudar({ associadoId: "assoc-b" });
    const lista = await s.listar("assoc-a");
    expect(lista.map((m) => m.ativo)).toEqual([true, false]);
  });
});

describe("observação", () => {
  test.each([
    ["grande demais", "x".repeat(MAX_OBSERVACAO + 1)],
    ["quebra de linha", "linha\nnova"],
    ["CR no meio", "linha\rnova"],
    ["CRLF", "linha\r\nnova"],
    ["tab", "tab\taqui"],
    ["nulo", "nulo\u0000"],
    ["DEL", "del\u007Faqui"],
    ["NEL", "nel\u0085aqui"],
    ["largura zero (ZWSP)", "oculto​"],
    ["bidi (RLO)", "texto‮invertido"],
    ["bidi (isolate)", "texto⁧isolado"],
    ["separador de linha", "a b"],
    ["separador de parágrafo", "a b"],
    ["surrogate solto", "a\uD800b"],
    ["uso privado", "ab"],
  ])("rejeita: %s", async (_nome, observacao) => {
    const { s, mudar } = montar();
    const r = await mudar({ observacao });
    expect(r).toMatchObject({ tipo: "invalido", campo: "observacao" });
    if (r.tipo === "invalido") expect(r.mensagem).toMatch(/quebras de linha/);
    expect(s.historico).toHaveLength(0);
  });

  test.each([42, true, {}, ["x"]])(
    "rejeita valor que não é string (%j)",
    async (observacao) => {
      const { mudar } = montar();
      const r = await mudar({ observacao: observacao as unknown as string });
      expect(r).toMatchObject({ tipo: "invalido", campo: "observacao" });
    },
  );

  test("300 caracteres seguidos de espaços: aceita", async () => {
    const { s, mudar } = montar();
    const r = await mudar({
      observacao: `${"x".repeat(MAX_OBSERVACAO)}${" ".repeat(20)}`,
    });
    expect(r.tipo).toBe("ok");
    expect(s.historico[0].observacao).toBe("x".repeat(MAX_OBSERVACAO));
  });

  test("espaços seguidos de 301 caracteres: rejeita", async () => {
    const { mudar } = montar();
    const r = await mudar({
      observacao: `${" ".repeat(20)}${"x".repeat(MAX_OBSERVACAO + 1)}`,
    });
    expect(r).toMatchObject({ tipo: "invalido", campo: "observacao" });
  });

  test("o limite conta unidades UTF-16: um emoji vale 2", async () => {
    const { mudar } = montar();
    expect("😀".length).toBe(2);
    const noLimite = await mudar({
      observacao: "😀".repeat(MAX_OBSERVACAO / 2),
    });
    expect(noLimite.tipo).toBe("ok");
    const passou = await mudar({
      associadoId: "assoc-b",
      observacao: "😀".repeat(MAX_OBSERVACAO / 2 + 1),
    });
    expect(passou).toMatchObject({ tipo: "invalido", campo: "observacao" });
  });

  test("emojis compostos (ZWJ e seletor de variação) são aceitos", async () => {
    const { s, mudar } = montar();
    const composto = "👨‍👩‍👧 ❤️ ✔︎";
    const r = await mudar({ observacao: composto });
    expect(r.tipo).toBe("ok");
    expect(s.historico[0].observacao).toBe(composto);
  });

  test("vazia ou só espaços vira null", async () => {
    const { s, mudar } = montar();
    await mudar({ observacao: "   " });
    expect(s.historico[0].observacao).toBeNull();
  });

  test("reativar com observação válida grava a observação", async () => {
    const { s, mudar } = montar(["assoc-a"]);
    const r = await mudar({
      ativo: true,
      motivo: null,
      observacao: "Pagou a mensalidade",
    });
    expect(r.tipo).toBe("ok");
    expect(s.historico[0].observacao).toBe("Pagou a mensalidade");
  });

  test("reativar com observação inválida é rejeitado e continua suspenso", async () => {
    const { s, mudar } = montar(["assoc-a"]);
    const r = await mudar({ ativo: true, motivo: null, observacao: "a\nb" });
    expect(r).toMatchObject({ tipo: "invalido", campo: "observacao" });
    expect(s.desativados.has("assoc-a")).toBe(true);
    expect(s.historico).toHaveLength(0);
  });
});
