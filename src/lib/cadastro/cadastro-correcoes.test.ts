import { describe, expect, test, vi } from "vitest";

import { criarCadastro } from "@/lib/cadastro/cadastro";
import { MENSAGENS } from "@/lib/cadastro/mensagens";
import { CnpjJaCadastrado, RegistroNaoEncontrado } from "@/lib/cadastro/portas";
import { criarDependenciasEmMemoria } from "@/testes/cadastro-em-memoria";

const JUMAUTI = { cnpj: "11.222.333/0001-81", razaoSocial: "Drogaria Jumauti" };
const GERAL = { cnpj: "11.444.777/0001-61", razaoSocial: "Farmácia Geral" };
const ALFA = { cnpj: "12.ABC.345/01DE-35", razaoSocial: "Loja Alfa" };

function montar(logado = true) {
  const dobles = criarDependenciasEmMemoria(logado);
  const registrar = vi.fn();
  const cadastro = criarCadastro(() => dobles.deps, registrar);
  return { ...dobles, cadastro, registrar };
}

async function comRede(lojas = [JUMAUTI, GERAL]) {
  const m = montar();
  const r = await m.cadastro.criar({
    nome: "Rede Jumauti",
    emails: "dono@jumauti.com.br",
    lojas,
  });
  if (r.status !== 200) throw new Error("não criou");
  return { ...m, id: r.valor.associadoId };
}

describe("corrida na remoção da última loja", () => {
  test("duas remoções ao mesmo tempo deixam pelo menos uma loja e uma resposta 400", async () => {
    const m = await comRede();
    const [a, b] = (await m.repositorio.obter(m.id))!.lojas;
    const respostas = await Promise.all([
      m.cadastro.removerLoja(m.id, a.id),
      m.cadastro.removerLoja(m.id, b.id),
    ]);
    expect(respostas.map((r) => r.status).sort()).toEqual([200, 400]);
    const falha = respostas.find((r) => r.status === 400);
    expect(falha).toEqual({
      status: 400,
      erros: { geral: MENSAGENS.ultimaLoja },
    });
    expect((await m.repositorio.obter(m.id))!.lojas.length).toBeGreaterThan(0);
  });
});

describe("CnpjJaCadastrado vindo da corrida", () => {
  test("acha a loja certa mesmo com o CNPJ mascarado e em minúsculas", async () => {
    const m = montar();
    m.repositorio.criarAssociado = async () => {
      throw new CnpjJaCadastrado("12.abc.345/01de-35", "x", "Outra", "Loja");
    };
    const r = await m.cadastro.criar({
      nome: "Rede",
      emails: "a@x.com",
      lojas: [JUMAUTI, ALFA],
    });
    expect(r.status).toBe(409);
    if (r.status === 409) {
      expect(Object.keys(r.erros)).toEqual(["lojas.1.cnpj"]);
      expect(r.erros["lojas.1.cnpj"]).toContain("12.ABC.345/01DE-35");
    }
  });

  test("CNPJ que não é de nenhuma loja do formulário vai para o aviso geral", async () => {
    const m = montar();
    m.repositorio.criarAssociado = async () => {
      throw new CnpjJaCadastrado("99999999999999", "x", "Outra", "Loja");
    };
    const r = await m.cadastro.criar({
      nome: "Rede",
      emails: "a@x.com",
      lojas: [JUMAUTI],
    });
    expect(r).toMatchObject({
      status: 409,
      erros: { geral: expect.any(String) },
    });
  });
});

describe("atualizar", () => {
  test("associado que não existe é 404, mesmo com dados inválidos", async () => {
    const m = montar();
    expect(
      await m.cadastro.atualizar("nao-existe", { nome: "", emails: "" }),
    ).toEqual({ status: 404, erro: MENSAGENS.naoEncontrado });
  });
});

describe("RegistroNaoEncontrado na gravação vira 404 em todas as operações", () => {
  test.each([
    [
      "atualizar",
      (m: Awaited<ReturnType<typeof comRede>>) =>
        m.cadastro.atualizar(m.id, { nome: "Rede", emails: "a@x.com" }),
    ],
    [
      "adicionarLoja",
      (m: Awaited<ReturnType<typeof comRede>>) =>
        m.cadastro.adicionarLoja(m.id, { ...ALFA }),
    ],
    [
      "removerLoja",
      async (m: Awaited<ReturnType<typeof comRede>>) =>
        m.cadastro.removerLoja(
          m.id,
          (await m.repositorio.obter(m.id))!.lojas[0].id,
        ),
    ],
    [
      "atualizarLoja",
      async (m: Awaited<ReturnType<typeof comRede>>) =>
        m.cadastro.atualizarLoja(
          m.id,
          (await m.repositorio.obter(m.id))!.lojas[0].id,
          { razaoSocial: "Nova" },
        ),
    ],
    [
      "desativar",
      (m: Awaited<ReturnType<typeof comRede>>) => m.cadastro.desativar(m.id),
    ],
  ])("%s", async (_nome, operacao) => {
    const m = await comRede();
    const sumiu = async () => {
      throw new RegistroNaoEncontrado();
    };
    Object.assign(m.repositorio, {
      atualizarAssociado: sumiu,
      adicionarLoja: sumiu,
      removerLoja: sumiu,
      atualizarLoja: sumiu,
      definirAtivo: sumiu,
    });
    expect((await operacao(m)).status).toBe(404);
  });
});

type M = ReturnType<typeof montar>;
const OPERACOES: [string, (c: M["cadastro"]) => Promise<{ status: number }>][] =
  [
    ["listar", (c) => c.listar("")],
    ["obter", (c) => c.obter("a")],
    [
      "criar",
      (c) => c.criar({ nome: "Rede", emails: "a@x.com", lojas: [JUMAUTI] }),
    ],
    ["atualizar", (c) => c.atualizar("a", { nome: "Rede", emails: "a@x.com" })],
    ["adicionarLoja", (c) => c.adicionarLoja("a", JUMAUTI)],
    [
      "atualizarLoja",
      (c) => c.atualizarLoja("a", "l", { razaoSocial: "Rede" }),
    ],
    ["removerLoja", (c) => c.removerLoja("a", "l")],
    ["desativar", (c) => c.desativar("a")],
    ["reativar", (c) => c.reativar("a")],
  ];

describe.each(OPERACOES)("%s", (_nome, operacao) => {
  test("sem sessão: 401 e nada lido nem gravado", async () => {
    const m = montar(false);
    expect(await operacao(m.cadastro)).toEqual({
      status: 401,
      erro: MENSAGENS.semSessao,
    });
    expect(m.repositorio.leituras).toBe(0);
    expect(m.repositorio.gravacoes).toBe(0);
  });

  test("sessão que lança: 500", async () => {
    const m = montar();
    m.sessao.ler = async () => {
      throw new Error("falha em dono@jumauti.com.br");
    };
    expect(await operacao(m.cadastro)).toEqual({
      status: 500,
      erro: MENSAGENS.interno,
    });
    expect(m.repositorio.leituras).toBe(0);
  });

  test.each([
    [
      "Error com dados pessoais",
      new Error("dono@jumauti.com.br 11.222.333/0001-81"),
    ],
    ["valor que não é Error", "dono@jumauti.com.br 11222333000181"],
  ])("repositório lança %s: 500 e log só com o nome", async (_caso, erro) => {
    const m = montar();
    m.repositorio.falharCom = erro;
    const r = await operacao(m.cadastro);
    expect(r).toMatchObject({ status: 500, erro: MENSAGENS.interno });
    expect(m.registrar).toHaveBeenCalledTimes(1);
    const [evento] = m.registrar.mock.calls[0];
    expect(Object.keys(evento).sort()).toEqual(["erro", "evento"]);
    expect(evento).toEqual({
      evento: "erro",
      erro: typeof erro === "string" ? "string" : "Error",
    });
    expect(JSON.stringify(m.registrar.mock.calls)).not.toMatch(/jumauti|1122/);
  });
});

describe("listar procura também nas lojas", () => {
  async function semear() {
    const m = montar();
    await m.cadastro.criar({
      nome: "Maria Silva",
      emails: "m@x.com",
      lojas: [{ cnpj: JUMAUTI.cnpj, razaoSocial: "Comércio Silva Ltda" }],
    });
    await m.cadastro.criar({
      nome: "Grupo Norte",
      emails: "g@x.com",
      lojas: [
        {
          cnpj: GERAL.cnpj,
          razaoSocial: "Farmácia Geral Ltda",
          nomeFantasia: "Drogaria Jumauti Centro",
        },
      ],
    });
    return m;
  }
  const nomes = async (m: M, texto: string) => {
    const r = await m.cadastro.listar(texto);
    return r.status === 200 ? r.valor.map((a) => a.nome) : [];
  };

  test('"Maria" acha pelo nome, embora pareça um pedaço de CNPJ', async () => {
    expect(await nomes(await semear(), "Maria")).toEqual(["Maria Silva"]);
  });

  test("acha pela razão social e pelo nome fantasia, sem acento nem caixa", async () => {
    const m = await semear();
    expect(await nomes(m, "farmacia geral")).toEqual(["Grupo Norte"]);
    expect(await nomes(m, "JUMAUTI")).toEqual(["Grupo Norte"]);
    expect(await nomes(m, "comercio silva")).toEqual(["Maria Silva"]);
  });

  test("o CNPJ continua achando", async () => {
    expect(await nomes(await semear(), "11.444.777")).toEqual(["Grupo Norte"]);
  });
});
