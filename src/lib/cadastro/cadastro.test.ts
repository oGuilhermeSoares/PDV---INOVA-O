import { describe, expect, test, vi } from "vitest";

import { destinatariosDoCodigo } from "@/lib/cadastro/acesso";
import { criarCadastro } from "@/lib/cadastro/cadastro";
import { MENSAGENS, cnpjJaCadastrado } from "@/lib/cadastro/mensagens";
import {
  CnpjJaCadastrado,
  DependenciasNaoConfiguradas,
} from "@/lib/cadastro/portas";
import {
  CNPJ_FARMACIA_GERAL,
  CNPJ_JUMAUTI,
  CNPJ_OUTRA_LOJA,
  criarDependenciasEmMemoria,
} from "@/testes/cadastro-em-memoria";

const JUMAUTI = {
  cnpj: "11.222.333/0001-81",
  razaoSocial: "Drogaria Jumauti Ltda",
  nomeFantasia: "Drogaria Jumauti",
  cidade: "Caxias do Sul",
};
const FARMACIA_GERAL = {
  cnpj: "11.444.777/0001-61",
  razaoSocial: "Farmácia Geral Ltda",
  nomeFantasia: "Farmácia Geral",
};
const OUTRA = { cnpj: CNPJ_OUTRA_LOJA, razaoSocial: "Drogaria Outra Ltda" };

function montar(logado = true) {
  const dobles = criarDependenciasEmMemoria(logado);
  const registrar = vi.fn();
  const cadastro = criarCadastro(() => dobles.deps, registrar);
  return { ...dobles, cadastro, registrar };
}

/** Cria o associado da rede Jumauti com a loja Jumauti e devolve o id. */
async function criarRede(m: ReturnType<typeof montar>) {
  const r = await m.cadastro.criar({
    nome: "Rede Jumauti",
    emails: "dono@jumauti.com.br",
    lojas: [JUMAUTI],
  });
  if (r.status !== 200) throw new Error("não criou");
  return r.valor.associadoId;
}

describe("criar associado", () => {
  test("Drogaria Jumauti e Farmácia Geral ficam no mesmo associado", async () => {
    const m = montar();
    const r = await m.cadastro.criar({
      nome: "Rede  Jumauti",
      emails: "Dono@Jumauti.com.br; financeiro@jumauti.com.br",
      lojas: [JUMAUTI, FARMACIA_GERAL],
    });
    expect(r.status).toBe(200);
    const associado = await m.repositorio.obter(
      r.status === 200 ? r.valor.associadoId : "",
    );
    expect(associado).toMatchObject({
      nome: "Rede Jumauti",
      ativo: true,
      emails: ["dono@jumauti.com.br", "financeiro@jumauti.com.br"],
    });
    expect(associado?.lojas.map((l) => l.cnpj)).toEqual([
      CNPJ_JUMAUTI,
      CNPJ_FARMACIA_GERAL,
    ]);
    expect(associado?.lojas.map((l) => l.razaoSocial)).toEqual([
      "Drogaria Jumauti Ltda",
      "Farmácia Geral Ltda",
    ]);
  });

  test("recusa CNPJ inválido, com a mensagem no campo e nada gravado", async () => {
    const m = montar();
    const r = await m.cadastro.criar({
      nome: "Rede Jumauti",
      emails: "a@x.com",
      lojas: [{ ...JUMAUTI, cnpj: "11.222.333/0001-82" }],
    });
    expect(r).toEqual({
      status: 400,
      erros: {
        "lojas.0.cnpj":
          "Este CNPJ não confere. Confira os números e digite de novo.",
      },
    });
    expect(m.repositorio.gravacoes).toBe(0);
  });

  test("junta os erros de nome, e-mails e loja", async () => {
    const m = montar();
    const r = await m.cadastro.criar({
      nome: "",
      emails: "",
      lojas: [{ cnpj: "", razaoSocial: "" }],
    });
    expect(r.status).toBe(400);
    if (r.status === 400) {
      expect(Object.keys(r.erros).sort()).toEqual([
        "emails",
        "lojas.0.cnpj",
        "lojas.0.razaoSocial",
        "nome",
      ]);
    }
  });

  test("exige pelo menos uma loja", async () => {
    const m = montar();
    const r = await m.cadastro.criar({
      nome: "Rede Jumauti",
      emails: "a@x.com",
      lojas: [],
    });
    expect(r.status).toBe(400);
    expect(m.repositorio.gravacoes).toBe(0);
  });

  test("CNPJ de outra rede: 409 citando a loja e o associado", async () => {
    const m = montar();
    await criarRede(m);
    const r = await m.cadastro.criar({
      nome: "Outra Rede",
      emails: "a@x.com",
      lojas: [JUMAUTI],
    });
    expect(r).toEqual({
      status: 409,
      erros: {
        "lojas.0.cnpj": cnpjJaCadastrado({
          cnpj: CNPJ_JUMAUTI,
          razaoSocial: "Drogaria Jumauti Ltda",
          associadoNome: "Rede Jumauti",
        }),
      },
    });
    expect((r.status === 409 && r.erros["lojas.0.cnpj"]) || "").toContain(
      "11.222.333/0001-81",
    );
    expect((await m.repositorio.listar({ texto: "" })).length).toBe(1);
  });

  test("CNPJ repetido entre as lojas da própria criação: recusa e não grava", async () => {
    const m = montar();
    const r = await m.cadastro.criar({
      nome: "Rede Jumauti",
      emails: "a@x.com",
      lojas: [JUMAUTI, { ...OUTRA, cnpj: "11222333000181" }],
    });
    expect(r).toEqual({
      status: 400,
      erros: { "lojas.1.cnpj": MENSAGENS.cnpjRepetidoNoFormulario },
    });
    expect(m.repositorio.gravacoes).toBe(0);
    expect(m.repositorio.associados.size).toBe(0);
  });

  test("corrida: o CNPJ aparece na gravação e a resposta é 409", async () => {
    const m = montar();
    m.repositorio.cnpjQueApareceNaGravacao = CNPJ_JUMAUTI;
    const r = await m.cadastro.criar({
      nome: "Rede Jumauti",
      emails: "a@x.com",
      lojas: [JUMAUTI],
    });
    expect(r.status).toBe(409);
    expect(m.repositorio.associados.size).toBe(0);
  });
});

describe("adicionar loja depois", () => {
  test("a Farmácia Geral entra no associado que já tem a Jumauti", async () => {
    const m = montar();
    const id = await criarRede(m);
    const r = await m.cadastro.adicionarLoja(id, FARMACIA_GERAL);
    expect(r.status).toBe(200);
    const associado = await m.repositorio.obter(id);
    expect(associado?.lojas.map((l) => l.razaoSocial)).toEqual([
      "Drogaria Jumauti Ltda",
      "Farmácia Geral Ltda",
    ]);
  });

  test("CNPJ inválido: 400 no campo cnpj", async () => {
    const m = montar();
    const id = await criarRede(m);
    const r = await m.cadastro.adicionarLoja(id, { ...OUTRA, cnpj: "123" });
    expect(r).toMatchObject({
      status: 400,
      erros: { cnpj: expect.any(String) },
    });
  });

  test("CNPJ de outra loja do mesmo associado: 409", async () => {
    const m = montar();
    const id = await criarRede(m);
    const r = await m.cadastro.adicionarLoja(id, JUMAUTI);
    expect(r.status).toBe(409);
    if (r.status === 409) expect(r.erros.cnpj).toContain("Rede Jumauti");
  });

  test("associado que não existe: 404", async () => {
    const m = montar();
    expect(await m.cadastro.adicionarLoja("nao-existe", OUTRA)).toEqual({
      status: 404,
      erro: MENSAGENS.naoEncontrado,
    });
  });

  test("corrida: o repositório recusa o CNPJ e a resposta é 409", async () => {
    const m = montar();
    const id = await criarRede(m);
    m.repositorio.cnpjQueApareceNaGravacao = OUTRA.cnpj;
    const r = await m.cadastro.adicionarLoja(id, OUTRA);
    expect(r.status).toBe(409);
  });
});

describe("editar", () => {
  test("atualiza nome e e-mails", async () => {
    const m = montar();
    const id = await criarRede(m);
    const r = await m.cadastro.atualizar(id, {
      nome: "Rede Jumauti Sul",
      emails: "novo@jumauti.com.br",
    });
    expect(r.status).toBe(200);
    expect(await m.repositorio.obter(id)).toMatchObject({
      nome: "Rede Jumauti Sul",
      emails: ["novo@jumauti.com.br"],
    });
  });

  test("dados inválidos: 400 e nada gravado", async () => {
    const m = montar();
    const id = await criarRede(m);
    const antes = m.repositorio.gravacoes;
    const r = await m.cadastro.atualizar(id, { nome: "", emails: "ruim" });
    expect(r.status).toBe(400);
    expect(m.repositorio.gravacoes).toBe(antes);
  });

  test("editar um associado desativado é permitido", async () => {
    const m = montar();
    const id = await criarRede(m);
    await m.cadastro.desativar(id);
    const r = await m.cadastro.atualizar(id, {
      nome: "Rede Jumauti Sul",
      emails: "novo@jumauti.com.br",
    });
    expect(r.status).toBe(200);
    expect((await m.repositorio.obter(id))?.ativo).toBe(false);
  });

  test("atualiza uma loja sem mexer no CNPJ", async () => {
    const m = montar();
    const id = await criarRede(m);
    const lojaId = (await m.repositorio.obter(id))!.lojas[0].id;
    const r = await m.cadastro.atualizarLoja(id, lojaId, {
      razaoSocial: "Jumauti Comércio Ltda",
      nomeFantasia: "",
      cidade: "Bento Gonçalves",
    });
    expect(r.status).toBe(200);
    expect((await m.repositorio.obter(id))?.lojas[0]).toMatchObject({
      cnpj: CNPJ_JUMAUTI,
      razaoSocial: "Jumauti Comércio Ltda",
      nomeFantasia: null,
      cidade: "Bento Gonçalves",
    });
  });

  test("loja que não é deste associado: 404", async () => {
    const m = montar();
    const id = await criarRede(m);
    const outro = await m.cadastro.criar({
      nome: "Outra Rede",
      emails: "o@x.com",
      lojas: [OUTRA],
    });
    const lojaDeOutro = (await m.repositorio.obter(
      outro.status === 200 ? outro.valor.associadoId : "",
    ))!.lojas[0].id;
    const r = await m.cadastro.atualizarLoja(id, lojaDeOutro, {
      razaoSocial: "Invadida",
    });
    expect(r.status).toBe(404);
  });
});

describe("remover loja", () => {
  test("remove uma loja quando sobra outra", async () => {
    const m = montar();
    const id = await criarRede(m);
    await m.cadastro.adicionarLoja(id, FARMACIA_GERAL);
    const lojaId = (await m.repositorio.obter(id))!.lojas[1].id;
    expect((await m.cadastro.removerLoja(id, lojaId)).status).toBe(200);
    expect((await m.repositorio.obter(id))?.lojas).toHaveLength(1);
  });

  test("recusa remover a última loja", async () => {
    const m = montar();
    const id = await criarRede(m);
    const lojaId = (await m.repositorio.obter(id))!.lojas[0].id;
    const r = await m.cadastro.removerLoja(id, lojaId);
    expect(r).toEqual({
      status: 400,
      erros: { geral: MENSAGENS.ultimaLoja },
    });
    expect((await m.repositorio.obter(id))?.lojas).toHaveLength(1);
  });
});

describe("desativar e reativar", () => {
  test("desativar mantém os dados e reativar devolve o acesso", async () => {
    const m = montar();
    const id = await criarRede(m);

    const d = await m.cadastro.desativar(id);
    expect(d).toMatchObject({
      status: 200,
      valor: { mensagem: MENSAGENS.desativado },
    });
    const desativado = await m.repositorio.obter(id);
    expect(desativado).toMatchObject({
      ativo: false,
      nome: "Rede Jumauti",
      emails: ["dono@jumauti.com.br"],
    });
    expect(desativado?.lojas).toHaveLength(1);
    expect(desativado?.desativadoEm).toBeInstanceOf(Date);

    const r = await m.cadastro.reativar(id);
    expect(r).toMatchObject({
      status: 200,
      valor: { mensagem: MENSAGENS.reativado },
    });
    expect(await m.repositorio.obter(id)).toMatchObject({
      ativo: true,
      desativadoEm: null,
    });
  });

  test("é idempotente", async () => {
    const m = montar();
    const id = await criarRede(m);
    expect((await m.cadastro.reativar(id)).status).toBe(200);
    expect((await m.cadastro.desativar(id)).status).toBe(200);
    expect((await m.cadastro.desativar(id)).status).toBe(200);
    expect((await m.repositorio.obter(id))?.ativo).toBe(false);
  });

  test("associado que não existe: 404", async () => {
    const m = montar();
    expect(await m.cadastro.desativar("nao-existe")).toEqual({
      status: 404,
      erro: MENSAGENS.naoEncontrado,
    });
  });

  test("login: desativado não recebe código e reativado volta a receber", async () => {
    const m = montar();
    const id = await criarRede(m);

    expect(
      destinatariosDoCodigo(await m.repositorio.buscar(CNPJ_JUMAUTI)),
    ).toEqual(["dono@jumauti.com.br"]);

    await m.cadastro.desativar(id);
    const achado = await m.repositorio.buscar(CNPJ_JUMAUTI);
    expect(achado?.ativo).toBe(false);
    expect(destinatariosDoCodigo(achado)).toEqual([]);

    await m.cadastro.reativar(id);
    expect(
      destinatariosDoCodigo(await m.repositorio.buscar(CNPJ_JUMAUTI)),
    ).toEqual(["dono@jumauti.com.br"]);
  });
});

describe("listar", () => {
  async function semear(m: ReturnType<typeof montar>) {
    await m.cadastro.criar({
      nome: "Rede Jumauti",
      emails: "dono@jumauti.com.br",
      lojas: [JUMAUTI, FARMACIA_GERAL],
    });
    await m.cadastro.criar({
      nome: "Drogarias São João",
      emails: "sj@x.com",
      lojas: [OUTRA],
    });
  }

  test("vazio lista todos, com a contagem de lojas e os campos dos próximos cards", async () => {
    const m = montar();
    await semear(m);
    const r = await m.cadastro.listar("");
    expect(r.status).toBe(200);
    if (r.status !== 200) return;
    expect(r.valor.map((a) => [a.nome, a.lojas])).toEqual([
      ["Drogarias São João", 1],
      ["Rede Jumauti", 2],
    ]);
    expect(r.valor[0]).toMatchObject({
      pastaLigada: false,
      ultimoAcessoEm: null,
      ativo: true,
      emails: ["sj@x.com"],
    });
  });

  test("busca pelo nome, sem acento nem maiúsculas", async () => {
    const m = montar();
    await semear(m);
    const r = await m.cadastro.listar("  SAO joao ");
    expect(r.status === 200 && r.valor.map((a) => a.nome)).toEqual([
      "Drogarias São João",
    ]);
  });

  test("busca pelo CNPJ com máscara ou por um pedaço", async () => {
    const m = montar();
    await semear(m);
    for (const texto of ["11.444.777/0001-61", "444777", "1144"]) {
      const r = await m.cadastro.listar(texto);
      expect(r.status === 200 && r.valor.map((a) => a.nome)).toEqual([
        "Rede Jumauti",
      ]);
    }
  });

  test("sem resultado: lista vazia", async () => {
    const m = montar();
    await semear(m);
    const r = await m.cadastro.listar("zzz");
    expect(r).toEqual({ status: 200, valor: [] });
  });
});

describe("obter", () => {
  test("devolve o associado com as lojas", async () => {
    const m = montar();
    const id = await criarRede(m);
    const r = await m.cadastro.obter(id);
    expect(r.status === 200 && r.valor.lojas).toHaveLength(1);
  });

  test("não existe: 404", async () => {
    const m = montar();
    expect(await m.cadastro.obter("x")).toEqual({
      status: 404,
      erro: MENSAGENS.naoEncontrado,
    });
  });
});

describe("sem sessão, sem dependências e erros", () => {
  test("sem sessão: 401 e nada é lido nem gravado", async () => {
    const m = montar(false);
    const respostas = [
      await m.cadastro.listar(""),
      await m.cadastro.obter("a"),
      await m.cadastro.criar({
        nome: "A",
        emails: "a@x.com",
        lojas: [JUMAUTI],
      }),
      await m.cadastro.atualizar("a", { nome: "Rede", emails: "a@x.com" }),
      await m.cadastro.adicionarLoja("a", JUMAUTI),
      await m.cadastro.atualizarLoja("a", "l", { razaoSocial: "Rede" }),
      await m.cadastro.removerLoja("a", "l"),
      await m.cadastro.desativar("a"),
      await m.cadastro.reativar("a"),
    ];
    for (const r of respostas) {
      expect(r).toEqual({ status: 401, erro: MENSAGENS.semSessao });
    }
    expect(m.repositorio.leituras).toBe(0);
    expect(m.repositorio.gravacoes).toBe(0);
  });

  test("dependências não configuradas: 503", async () => {
    const cadastro = criarCadastro(() => {
      throw new DependenciasNaoConfiguradas();
    }, vi.fn());
    expect(await cadastro.listar("")).toEqual({
      status: 503,
      erro: MENSAGENS.naoDisponivel,
    });
    expect(
      (await cadastro.criar({ nome: "A", emails: "a@x.com", lojas: [] }))
        .status,
    ).toBe(503);
  });

  test("erro inesperado: 500 genérico, sem vazar o erro nem dados pessoais", async () => {
    const m = montar();
    m.repositorio.falharCom = new Error("falha com dono@jumauti.com.br");
    const r = await m.cadastro.criar({
      nome: "Rede Jumauti",
      emails: "dono@jumauti.com.br",
      lojas: [JUMAUTI],
    });
    expect(r).toEqual({ status: 500, erro: MENSAGENS.interno });
    const registrado = JSON.stringify(m.registrar.mock.calls);
    expect(registrado).not.toContain("jumauti");
    expect(registrado).toContain("Error");
  });

  test("CnpjJaCadastrado inesperado em outra operação não vira 500 com dados", async () => {
    const m = montar();
    const id = await criarRede(m);
    m.repositorio.falharCom = new CnpjJaCadastrado("1", "a", "b", "c");
    const r = await m.cadastro.atualizar(id, {
      nome: "Rede",
      emails: "a@x.com",
    });
    expect(r.status).toBe(500);
  });
});
