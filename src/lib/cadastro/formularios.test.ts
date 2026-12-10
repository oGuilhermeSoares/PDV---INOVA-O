import { describe, expect, test, vi } from "vitest";

import { criarCadastro } from "@/lib/cadastro/cadastro";
import { criarAcoesDosFormularios } from "@/lib/cadastro/formularios";
import { MENSAGENS } from "@/lib/cadastro/mensagens";
import {
  CNPJ_JUMAUTI,
  criarDependenciasEmMemoria,
} from "@/testes/cadastro-em-memoria";

function formulario(campos: Record<string, string>) {
  const dados = new FormData();
  for (const [nome, valor] of Object.entries(campos)) dados.set(nome, valor);
  return dados;
}

function montar(logado = true) {
  const dobles = criarDependenciasEmMemoria(logado);
  const acoes = criarAcoesDosFormularios(
    criarCadastro(() => dobles.deps, vi.fn()),
  );
  return { ...dobles, acoes };
}

const NOVO = {
  nome: "Rede Jumauti",
  emails: "dono@jumauti.com.br\nfinanceiro@jumauti.com.br",
  cnpj: "11.222.333/0001-81",
  razaoSocial: "Drogaria Jumauti Ltda",
  nomeFantasia: "Drogaria Jumauti",
  cidade: "Caxias do Sul",
};

describe("criarAssociado", () => {
  test("grava e manda para a página do associado", async () => {
    const m = montar();
    const r = await m.acoes.criarAssociado(formulario(NOVO));
    const [associado] = m.repositorio.associados.values();
    expect(r.redirecionar).toBe(`/admin/associados/${associado.id}`);
    expect(associado.emails).toEqual([
      "dono@jumauti.com.br",
      "financeiro@jumauti.com.br",
    ]);
    expect(associado.lojas[0].cnpj).toBe(CNPJ_JUMAUTI);
  });

  test("CNPJ inválido: erro no campo cnpj e o que foi digitado volta", async () => {
    const m = montar();
    const r = await m.acoes.criarAssociado(
      formulario({ ...NOVO, cnpj: "11.222.333/0001-82" }),
    );
    expect(r.redirecionar).toBeUndefined();
    expect(r.estado.erros).toEqual({
      cnpj: "Este CNPJ não confere. Confira os números e digite de novo.",
    });
    expect(r.estado.valores).toMatchObject({
      nome: "Rede Jumauti",
      cnpj: "11.222.333/0001-82",
    });
    expect(m.repositorio.associados.size).toBe(0);
  });

  test("CNPJ já usado: erro 409 no campo cnpj, citando loja e associado", async () => {
    const m = montar();
    await m.acoes.criarAssociado(formulario(NOVO));
    const r = await m.acoes.criarAssociado(formulario(NOVO));
    expect(r.redirecionar).toBeUndefined();
    expect(r.estado.erros?.cnpj).toContain("Drogaria Jumauti Ltda");
    expect(r.estado.erros?.cnpj).toContain("Rede Jumauti");
  });

  test("campos ausentes contam como vazios", async () => {
    const m = montar();
    const r = await m.acoes.criarAssociado(new FormData());
    expect(Object.keys(r.estado.erros ?? {}).sort()).toEqual([
      "cnpj",
      "emails",
      "nome",
      "razaoSocial",
    ]);
  });

  test("sem sessão: aviso com o pedido de entrada", async () => {
    const m = montar(false);
    const r = await m.acoes.criarAssociado(formulario(NOVO));
    expect(r.estado).toMatchObject({
      aviso: { tom: "atencao", texto: MENSAGENS.semSessao },
      semSessao: true,
    });
    expect(m.repositorio.gravacoes).toBe(0);
  });

  test("dependências não configuradas: aviso de indisponível", async () => {
    const { criarCadastro: criar } = await import("@/lib/cadastro/cadastro");
    const { DependenciasNaoConfiguradas } =
      await import("@/lib/cadastro/portas");
    const acoes = criarAcoesDosFormularios(
      criar(() => {
        throw new DependenciasNaoConfiguradas();
      }, vi.fn()),
    );
    const r = await acoes.criarAssociado(formulario(NOVO));
    expect(r.estado.aviso).toEqual({
      tom: "atencao",
      texto: MENSAGENS.naoDisponivel,
    });
  });
});

describe("as demais ações", () => {
  async function comAssociado() {
    const m = montar();
    await m.acoes.criarAssociado(formulario(NOVO));
    const associado = [...m.repositorio.associados.values()][0];
    return { ...m, associado };
  }

  test("salvar os dados do associado avisa e fica na página", async () => {
    const m = await comAssociado();
    const r = await m.acoes.salvarAssociado(
      formulario({
        associadoId: m.associado.id,
        nome: "Rede Jumauti Sul",
        emails: "novo@jumauti.com.br",
      }),
    );
    expect(r.redirecionar).toBeUndefined();
    expect(r.estado.aviso).toEqual({ tom: "sucesso", texto: "Dados salvos." });
    expect(m.associado.nome).toBe("Rede Jumauti Sul");
  });

  test("adicionar loja volta para a página do associado", async () => {
    const m = await comAssociado();
    const r = await m.acoes.adicionarLoja(
      formulario({
        associadoId: m.associado.id,
        cnpj: "11444777000161",
        razaoSocial: "Farmácia Geral Ltda",
      }),
    );
    expect(r.redirecionar).toBe(`/admin/associados/${m.associado.id}`);
    expect(m.associado.lojas).toHaveLength(2);
  });

  test("adicionar loja com CNPJ repetido: erro no campo", async () => {
    const m = await comAssociado();
    const r = await m.acoes.adicionarLoja(
      formulario({
        associadoId: m.associado.id,
        cnpj: CNPJ_JUMAUTI,
        razaoSocial: "Outra",
      }),
    );
    expect(r.estado.erros?.cnpj).toContain("já está cadastrado");
  });

  test("salvar loja não aceita trocar o CNPJ", async () => {
    const m = await comAssociado();
    const loja = m.associado.lojas[0];
    const r = await m.acoes.salvarLoja(
      formulario({
        associadoId: m.associado.id,
        lojaId: loja.id,
        cnpj: "11444777000161",
        razaoSocial: "Jumauti Comércio Ltda",
        cidade: "Bento Gonçalves",
      }),
    );
    expect(r.redirecionar).toBe(`/admin/associados/${m.associado.id}`);
    expect(m.associado.lojas[0]).toMatchObject({
      cnpj: CNPJ_JUMAUTI,
      razaoSocial: "Jumauti Comércio Ltda",
    });
  });

  test("remover a última loja: aviso de erro", async () => {
    const m = await comAssociado();
    const r = await m.acoes.removerLoja(
      formulario({
        associadoId: m.associado.id,
        lojaId: m.associado.lojas[0].id,
      }),
    );
    expect(r.estado.aviso).toEqual({
      tom: "erro",
      texto: MENSAGENS.ultimaLoja,
    });
  });

  test("desativar e reativar devolvem a mensagem", async () => {
    const m = await comAssociado();
    const d = await m.acoes.desativar(
      formulario({ associadoId: m.associado.id }),
    );
    expect(d.estado.aviso).toEqual({
      tom: "sucesso",
      texto: MENSAGENS.desativado,
    });
    expect(m.associado.ativo).toBe(false);
    const r = await m.acoes.reativar(
      formulario({ associadoId: m.associado.id }),
    );
    expect(r.estado.aviso?.texto).toBe(MENSAGENS.reativado);
    expect(m.associado.ativo).toBe(true);
  });

  test("associado que não existe: aviso de erro", async () => {
    const m = montar();
    const r = await m.acoes.desativar(formulario({ associadoId: "nao" }));
    expect(r.estado.aviso).toEqual({
      tom: "erro",
      texto: MENSAGENS.naoEncontrado,
    });
  });
});
