import { describe, expect, test } from "vitest";

import {
  carregarHistorico,
  montarHistorico,
} from "@/lib/registro-de-acessos/historico";
import type { RegistroDeAcesso } from "@/lib/registro-de-acessos/portas";
import { criarRegistroEmMemoria } from "@/testes/registro-de-acessos-em-memoria";

const AGORA = new Date("2026-12-02T15:00:00Z");
const login: RegistroDeAcesso = {
  tipo: "login",
  id: "l1",
  em: new Date("2026-12-02T13:00:00Z"),
  cnpjUsado: "12345678000190",
};
const abriu: RegistroDeAcesso = {
  tipo: "arquivo",
  id: "a1",
  em: new Date("2026-12-02T14:00:00Z"),
  itemId: "i1",
  nome: "foto.jpg",
  acao: "abriu",
};
const baixou: RegistroDeAcesso = {
  tipo: "arquivo",
  id: "a2",
  em: new Date("2026-12-01T14:00:00Z"),
  itemId: "i2",
  nome: "relatório.pdf",
  acao: "baixou",
};

describe("montarHistorico", () => {
  test("ordena do mais recente para o mais antigo", () => {
    const itens = montarHistorico([baixou, login, abriu], AGORA);
    expect(itens.map((i) => i.id)).toEqual(["a1", "l1", "a2"]);
  });

  test("respeita o limite", () => {
    expect(montarHistorico([baixou, login, abriu], AGORA, 2)).toHaveLength(2);
  });

  test("escreve a descrição, com o CNPJ formatado", () => {
    const [a, l, b] = montarHistorico([abriu, login, baixou], AGORA);
    expect(a.descricao).toBe("Abriu foto.jpg");
    expect(l.descricao).toBe("Entrou no portal com o CNPJ 12.345.678/0001-90");
    expect(b.descricao).toBe("Baixou relatório.pdf");
  });

  test("traz a ação, o arquivo, a data, o relativo e o ISO", () => {
    const [a, l] = montarHistorico([abriu, login], AGORA);
    expect(a).toMatchObject({
      acao: "abriu",
      arquivo: "foto.jpg",
      quando: "02/12/2026 11:00",
      quandoRelativo: "há 1 hora",
      enviadoEm: "2026-12-02T14:00:00.000Z",
    });
    expect(l).toMatchObject({ acao: "entrou", arquivo: null });
  });
});

describe("nome de arquivo no histórico", () => {
  const comNome = (nome: string): RegistroDeAcesso => ({ ...abriu, nome });

  test("tira o caractere bidi que inverte a extensão", () => {
    const [i] = montarHistorico([comNome("fatura\u202Efdp.exe")], AGORA);
    expect(i.arquivo).toBe("faturafdp.exe");
    expect(i.descricao).toBe("Abriu faturafdp.exe");
  });

  test("tira controles e todos os bidi", () => {
    const sujo =
      "a\u0000b\u0007c\n\td\u202Ae\u202Bf\u202Cg\u202Dh\u202Ei\u2066j\u2067k\u2068l\u2069m\u200En\u200Fo.pdf";
    const [i] = montarHistorico([comNome(sujo)], AGORA);
    expect(i.arquivo).toBe("abcdefghijklmno.pdf");
  });

  test("nome normal e com acento ficam como estão", () => {
    const [i] = montarHistorico([comNome("relatório 2026.pdf")], AGORA);
    expect(i.arquivo).toBe("relatório 2026.pdf");
  });
});

describe("carregarHistorico", () => {
  test("lê do leitor e monta os itens", async () => {
    const reg = criarRegistroEmMemoria();
    await reg.gravarLogin({
      associadoId: "a",
      cnpjUsado: "12345678000190",
      em: new Date("2026-12-02T13:00:00Z"),
    });
    await reg.gravarArquivo({
      associadoId: "a",
      itemId: "i",
      nome: "foto.jpg",
      acao: "abriu",
      em: new Date("2026-12-02T14:00:00Z"),
    });
    const r = await carregarHistorico(reg, "a", 10, AGORA);
    expect(r.indisponivel).toBe(false);
    expect(r.itens.map((i) => i.descricao)).toEqual([
      "Abriu foto.jpg",
      "Entrou no portal com o CNPJ 12.345.678/0001-90",
    ]);
  });

  test("aceita uma fábrica", async () => {
    const reg = criarRegistroEmMemoria();
    const r = await carregarHistorico(() => reg, "a", 10, AGORA);
    expect(r).toEqual({ itens: [], indisponivel: false });
  });

  test("erro do leitor ou da fábrica vira indisponível", async () => {
    const reg = criarRegistroEmMemoria();
    reg.falhar = true;
    expect(await carregarHistorico(reg, "a", 10, AGORA)).toEqual({
      itens: [],
      indisponivel: true,
    });
    const r = await carregarHistorico(
      () => {
        throw new Error("não configurado");
      },
      "a",
      10,
      AGORA,
    );
    expect(r).toEqual({ itens: [], indisponivel: true });
  });
});
