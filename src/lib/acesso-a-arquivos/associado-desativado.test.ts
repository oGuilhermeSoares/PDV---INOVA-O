import { describe, expect, test, vi } from "vitest";

// `server-only` falha fora do servidor do Next: aqui é só um marcador.
vi.mock("server-only", () => ({}));

import { conferirAcessoAoItem } from "@/lib/acesso-a-arquivos/conferir-acesso";
import {
  criarRotasDeArquivo,
  type EventoDeLog,
} from "@/lib/acesso-a-arquivos/rotas";
import { exigirAssociadoAtivo } from "@/lib/situacao-do-associado/exigir-ativo";
import {
  mudarSituacao,
  sessaoDeAdmin,
} from "@/lib/situacao-do-associado/mudar-situacao";
import {
  criarCenarioDeAcesso,
  pedido,
} from "@/testes/acesso-a-arquivos-em-memoria";
import {
  criarAgendadorDeTeste,
  criarRegistroEmMemoria,
} from "@/testes/registro-de-acessos-em-memoria";

const contexto = (itemId: string) => ({ params: Promise.resolve({ itemId }) });
const NAVEGACAO = { "sec-fetch-mode": "navigate" };
const IMG = { "sec-fetch-mode": "no-cors" };

function montar() {
  const cenario = criarCenarioDeAcesso();
  const registro = criarRegistroEmMemoria();
  const agendador = criarAgendadorDeTeste();
  const logs: EventoDeLog[] = [];
  const rotas = criarRotasDeArquivo(
    () => cenario.deps,
    (e) => logs.push(e),
    { gravador: () => registro, agendar: agendador.agendar },
  );
  return { ...cenario, registro, agendador, logs, rotas };
}

describe("associado desativado", () => {
  test("o ativo continua com acesso", async () => {
    const { rotas } = montar();
    const r = await rotas.ver(
      pedido("/arquivos/a-relatorio/ver", "associado:assoc-a"),
      contexto("a-relatorio"),
    );
    expect(r.status).toBe(302);
  });

  test.each(["ver", "baixar"] as const)(
    "%s: em navegação vai para /conta-desativada, sem cache",
    async (acao) => {
      const { rotas, situacao } = montar();
      situacao.desativados.add("assoc-a");
      const r = await rotas[acao](
        pedido(`/arquivos/a-relatorio/${acao}`, "associado:assoc-a", NAVEGACAO),
        contexto("a-relatorio"),
      );
      expect(r.status).toBe(302);
      expect(r.headers.get("location")).toBe("/conta-desativada");
      expect(r.headers.get("cache-control")).toBe("private, no-store");
    },
  );

  test.each(["ver", "baixar", "miniatura"] as const)(
    "%s: em img ou fetch responde 403, sem cache",
    async (acao) => {
      const { rotas, situacao } = montar();
      situacao.desativados.add("assoc-a");
      const r = await rotas[acao](
        pedido(`/arquivos/a-foto/${acao}`, "associado:assoc-a", IMG),
        contexto("a-foto"),
      );
      expect(r.status).toBe(403);
      expect(r.headers.get("cache-control")).toBe("private, no-store");
      expect(await r.text()).not.toMatch(/mensalidade|https?:/);
    },
  );

  // Decisão (B5): a miniatura de um suspenso em navegação (alguém abriu o
  // endereço direto) vai para a tela de conta suspensa, como `ver` e `baixar`.
  // Sem sessão não redireciona: é 401, porque a miniatura é sempre subrecurso.
  test("a miniatura em navegação também vai para /conta-desativada", async () => {
    const { rotas, situacao } = montar();
    situacao.desativados.add("assoc-a");
    const r = await rotas.miniatura(
      pedido("/arquivos/a-foto/miniatura", "associado:assoc-a", NAVEGACAO),
      contexto("a-foto"),
    );
    expect(r.headers.get("location")).toBe("/conta-desativada");
  });

  test("o Graph não é chamado para o desativado", async () => {
    const { rotas, situacao, armazenamento, vinculo } = montar();
    situacao.desativados.add("assoc-a");
    for (const acao of ["ver", "baixar", "miniatura"] as const) {
      await rotas[acao](
        pedido(`/arquivos/a-foto/${acao}`, "associado:assoc-a", IMG),
        contexto("a-foto"),
      );
    }
    expect(armazenamento.chamadas).toEqual([]);
    expect(vinculo.falhar).toBe(false);
  });

  test.each([
    ["ver", NAVEGACAO],
    ["baixar", IMG],
    ["miniatura", IMG],
  ] as const)(
    "%s: erro na leitura da situação responde 503 sem detalhe, no-store, sem chamar o Graph",
    async (acao, cabecalhos) => {
      const { rotas, situacao, armazenamento, logs } = montar();
      situacao.falhar = true;
      const r = await rotas[acao](
        pedido(`/arquivos/a-foto/${acao}`, "associado:assoc-a", cabecalhos),
        contexto("a-foto"),
      );
      expect(r.status).toBe(503);
      expect(r.headers.get("cache-control")).toBe("private, no-store");
      expect(r.headers.get("location")).toBeNull();
      const corpo = await r.text();
      expect(corpo).toMatch(/Tente de novo/);
      expect(corpo).not.toMatch(/banco|situa|suspens|mensalidade|https?:/i);
      expect(armazenamento.chamadas).toEqual([]);
      expect(logs[0]).toMatchObject({ motivo: "erro-na-situacao" });
    },
  );

  test("associado fora do cadastro (id desconhecido) recebe 403 em img, sem chamar o Graph", async () => {
    const { rotas, armazenamento, situacao } = montar();
    for (const acao of ["ver", "baixar", "miniatura"] as const) {
      const r = await rotas[acao](
        pedido(`/arquivos/a-foto/${acao}`, "associado:fantasma", IMG),
        contexto("a-foto"),
      );
      expect(r.status).toBe(403);
    }
    expect(situacao.consultas).toEqual(["fantasma", "fantasma", "fantasma"]);
    expect(armazenamento.chamadas).toEqual([]);
  });

  test.each(["HEAD", "GET"])(
    "%s com Range de um desativado também é negado, sem chamar o Graph",
    async (metodo) => {
      const { rotas, situacao, armazenamento } = montar();
      situacao.desativados.add("assoc-a");
      for (const acao of ["ver", "baixar", "miniatura"] as const) {
        const r = await rotas[acao](
          new Request(`http://localhost/arquivos/a-foto/${acao}`, {
            method: metodo,
            headers: {
              "x-teste-sessao": "associado:assoc-a",
              range: "bytes=0-10",
              ...IMG,
            },
          }),
          contexto("a-foto"),
        );
        expect(r.status).toBe(403);
        expect(r.headers.get("cache-control")).toBe("private, no-store");
      }
      expect(armazenamento.chamadas).toEqual([]);
    },
  );

  test("o desativado recebe a mesma resposta para item próprio, alheio ou inexistente", async () => {
    const { rotas, situacao } = montar();
    situacao.desativados.add("assoc-a");
    const respostas = await Promise.all(
      ["a-relatorio", "b-relatorio", "nao-existe"].map(async (itemId) => {
        const r = await rotas.ver(
          pedido(`/arquivos/${itemId}/ver`, "associado:assoc-a", IMG),
          contexto(itemId),
        );
        return [
          r.status,
          await r.text(),
          [...r.headers].sort().join("|"),
        ] as const;
      }),
    );
    expect(respostas[0][0]).toBe(403);
    expect(respostas[1]).toEqual(respostas[0]);
    expect(respostas[2]).toEqual(respostas[0]);
  });

  test("o admin nunca é bloqueado, nem consulta a situação", async () => {
    const { rotas, situacao } = montar();
    situacao.falhar = true;
    const r = await rotas.ver(
      pedido("/arquivos/a-relatorio/ver", "admin"),
      contexto("a-relatorio"),
    );
    expect(r.status).toBe(302);
    expect(situacao.consultas).toEqual([]);
  });

  test("desativar e reativar restaura o acesso com a mesma sessão", async () => {
    const { rotas, situacao } = montar();
    const deps = { registro: situacao };
    const admin = sessaoDeAdmin("admin-1");
    const ver = () =>
      rotas.ver(
        pedido("/arquivos/a-relatorio/ver", "associado:assoc-a", IMG),
        contexto("a-relatorio"),
      );
    expect((await ver()).status).toBe(302);
    await mudarSituacao(deps, admin, {
      associadoId: "assoc-a",
      ativo: false,
      motivo: "mensalidade",
    });
    expect((await ver()).status).toBe(403);
    await mudarSituacao(deps, admin, {
      associadoId: "assoc-a",
      ativo: true,
    });
    expect((await ver()).status).toBe(302);
  });

  test("um associado desativado não afeta outro", async () => {
    const { rotas, situacao } = montar();
    situacao.desativados.add("assoc-a");
    const r = await rotas.ver(
      pedido("/arquivos/b-relatorio/ver", "associado:assoc-b"),
      contexto("b-relatorio"),
    );
    expect(r.status).toBe(302);
  });

  test("o #16 não registra acesso para quem foi negado", async () => {
    const { rotas, situacao, registro, agendador } = montar();
    situacao.desativados.add("assoc-a");
    await rotas.ver(
      pedido("/arquivos/a-relatorio/ver", "associado:assoc-a"),
      contexto("a-relatorio"),
    );
    await rotas.miniatura(
      pedido("/arquivos/a-foto/miniatura?tamanho=grande", "associado:assoc-a"),
      contexto("a-foto"),
    );
    await agendador.esperar();
    expect(registro.arquivos).toEqual([]);
  });

  test("o log da negação não leva dados do associado", async () => {
    const { rotas, situacao, logs } = montar();
    situacao.desativados.add("assoc-a");
    await rotas.ver(
      pedido("/arquivos/a-relatorio/ver", "associado:assoc-a"),
      contexto("a-relatorio"),
    );
    expect(logs).toEqual([
      {
        evento: "acesso-negado",
        acao: "ver",
        motivo: "associado-desativado",
        itemId: "a-relatorio",
        sessao: "associado",
      },
    ]);
  });
});

describe("conferirAcessoAoItem com a situação", () => {
  test("nega antes de qualquer chamada ao Graph", async () => {
    const { deps, situacao, armazenamento } = criarCenarioDeAcesso();
    situacao.desativados.add("assoc-a");
    const r = await conferirAcessoAoItem(
      deps,
      pedido("/x", "associado:assoc-a"),
      "a-relatorio",
    );
    expect(r).toMatchObject({ tipo: "negado", motivo: "associado-desativado" });
    expect(armazenamento.chamadas).toEqual([]);
  });

  test("sem sessão continua 'sem-sessao', sem consultar a situação", async () => {
    const { deps, situacao } = criarCenarioDeAcesso();
    const r = await conferirAcessoAoItem(deps, pedido("/x"), "a-relatorio");
    expect(r.tipo).toBe("sem-sessao");
    expect(situacao.consultas).toEqual([]);
  });
});

describe("exigirAssociadoAtivo é o helper das outras telas", () => {
  test("o mesmo veredito das rotas", async () => {
    const { situacao } = criarCenarioDeAcesso();
    situacao.desativados.add("assoc-a");
    expect((await exigirAssociadoAtivo(situacao, "assoc-a")).ativo).toBe(false);
    expect((await exigirAssociadoAtivo(situacao, "assoc-b")).ativo).toBe(true);
  });
});
