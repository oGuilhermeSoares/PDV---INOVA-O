import { describe, expect, test, vi } from "vitest";

// `server-only` falha fora do servidor do Next: aqui é só um marcador.
vi.mock("server-only", () => ({}));

import { DependenciasNaoConfiguradas } from "@/lib/acesso-a-arquivos/portas";
import {
  criarRotasDeArquivo,
  TEMPO_DO_REGISTRO_MS,
  type EventoDeLog,
} from "@/lib/acesso-a-arquivos/rotas";
import { carregarHistorico } from "@/lib/registro-de-acessos/historico";
import {
  criarCenarioDeAcesso,
  LINK_DO_GRAPH,
  pedido,
} from "@/testes/acesso-a-arquivos-em-memoria";
import {
  criarAgendadorDeTeste,
  criarRegistroEmMemoria,
} from "@/testes/registro-de-acessos-em-memoria";

const contexto = (itemId: string) => ({ params: Promise.resolve({ itemId }) });

function montar(extras?: Parameters<typeof criarCenarioDeAcesso>[0]) {
  const cenario = criarCenarioDeAcesso(extras);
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

describe("ver e baixar de associado registram o acesso", () => {
  test("/ver grava 'abriu' com o nome, e aparece no histórico", async () => {
    const { rotas, registro, agendador } = montar();
    const r = await rotas.ver(
      pedido("/arquivos/a-relatorio/ver", "associado:assoc-a"),
      contexto("a-relatorio"),
    );
    expect(r.status).toBe(302);
    await agendador.esperar();
    expect(registro.arquivos).toMatchObject([
      {
        associadoId: "assoc-a",
        itemId: "a-relatorio",
        nome: "Relatório.pdf",
        acao: "abriu",
      },
    ]);
    const historico = await carregarHistorico(registro, "assoc-a", 10);
    expect(historico.itens[0].descricao).toBe("Abriu Relatório.pdf");
  });

  test("/baixar grava 'baixou'", async () => {
    const { rotas, registro, agendador } = montar();
    await rotas.baixar(
      pedido("/arquivos/a-relatorio/baixar", "associado:assoc-a"),
      contexto("a-relatorio"),
    );
    await agendador.esperar();
    expect(registro.arquivos.map((a) => a.acao)).toEqual(["baixou"]);
  });

  test("abrir de novo em 10 minutos não grava outra vez", async () => {
    const { rotas, registro, agendador } = montar();
    for (let i = 0; i < 2; i++) {
      await rotas.ver(
        pedido("/arquivos/a-relatorio/ver", "associado:assoc-a"),
        contexto("a-relatorio"),
      );
      await agendador.esperar();
    }
    expect(registro.arquivos).toHaveLength(1);
  });

  test("o admin no mesmo arquivo não entra no registro do associado", async () => {
    const { rotas, registro, agendador } = montar();
    await rotas.ver(
      pedido("/arquivos/a-relatorio/ver", "associado:assoc-a"),
      contexto("a-relatorio"),
    );
    await rotas.ver(
      pedido("/arquivos/a-relatorio/ver", "admin"),
      contexto("a-relatorio"),
    );
    await agendador.esperar();
    expect(registro.arquivos.map((a) => a.associadoId)).toEqual(["assoc-a"]);
  });
});

describe("Range não escapa do registro", () => {
  const ver = (range?: string) =>
    pedido(
      "/arquivos/a-relatorio/ver",
      "associado:assoc-a",
      range ? { range } : {},
    );

  test.each(["bytes=1-", "bytes=1000-", "bytes=-500", "bytes=0-"])(
    "Range %s grava, e o 302 é o mesmo",
    async (range) => {
      const { rotas, registro, agendador } = montar();
      const r = await rotas.ver(ver(range), contexto("a-relatorio"));
      await agendador.esperar();
      expect(r.status).toBe(302);
      expect(registro.arquivos).toHaveLength(1);
    },
  );

  test("vários Range seguidos contam uma vez só (janela de 10 minutos)", async () => {
    const { rotas, registro, agendador } = montar();
    for (const range of ["bytes=0-", "bytes=1000-", "bytes=2000-"]) {
      await rotas.ver(ver(range), contexto("a-relatorio"));
      await agendador.esperar();
    }
    expect(registro.arquivos).toHaveLength(1);
  });
});

describe("não registra", () => {
  test("admin: zero registros, em ver, baixar e miniatura", async () => {
    const { rotas, registro, agendador } = montar();
    await rotas.ver(
      pedido("/arquivos/a-relatorio/ver", "admin"),
      contexto("a-relatorio"),
    );
    await rotas.baixar(
      pedido("/arquivos/a-relatorio/baixar", "admin"),
      contexto("a-relatorio"),
    );
    await rotas.miniatura(
      pedido("/arquivos/a-foto/miniatura?tamanho=grande", "admin"),
      contexto("a-foto"),
    );
    await agendador.esperar();
    expect(agendador.total).toBe(0);
    expect(registro.arquivos).toHaveLength(0);
  });

  test("negado (item de outro associado): zero registros", async () => {
    const { rotas, registro, agendador } = montar();
    const r = await rotas.ver(
      pedido("/arquivos/b-relatorio/ver", "associado:assoc-a"),
      contexto("b-relatorio"),
    );
    expect(r.status).toBe(404);
    expect(agendador.total).toBe(0);
    expect(registro.arquivos).toHaveLength(0);
  });

  test("item inexistente: zero registros", async () => {
    const { rotas, agendador } = montar();
    const r = await rotas.ver(
      pedido("/arquivos/nao-existe/ver", "associado:assoc-a"),
      contexto("nao-existe"),
    );
    expect(r.status).toBe(404);
    expect(agendador.total).toBe(0);
  });

  test("sem sessão: zero registros", async () => {
    const { rotas, agendador } = montar();
    const r = await rotas.ver(
      pedido("/arquivos/a-relatorio/ver"),
      contexto("a-relatorio"),
    );
    expect(r.status).toBe(401);
    expect(agendador.total).toBe(0);
  });

  test("falha do Graph (502): zero registros", async () => {
    const { rotas, armazenamento, agendador } = montar();
    armazenamento.falhar = new Error("graph fora do ar");
    const r = await rotas.ver(
      pedido("/arquivos/a-relatorio/ver", "associado:assoc-a"),
      contexto("a-relatorio"),
    );
    expect(r.status).toBe(502);
    expect(agendador.total).toBe(0);
  });

  test("link do Graph ausente ou inválido: zero registros", async () => {
    const { rotas, agendador } = montar([
      { id: "sem-link", nome: "x.pdf", paiId: "loja-a" },
      {
        id: "http",
        nome: "y.pdf",
        paiId: "loja-a",
        downloadUrl: "http://graph-teste.example/x",
      },
    ]);
    for (const id of ["sem-link", "http"]) {
      const r = await rotas.ver(
        pedido(`/arquivos/${id}/ver`, "associado:assoc-a"),
        contexto(id),
      );
      expect(r.status).toBe(502);
    }
    expect(agendador.total).toBe(0);
  });

  test("sessão que falha (nega com 404): zero registros", async () => {
    const { rotas, sessao, agendador } = montar();
    sessao.falhar = true;
    const r = await rotas.ver(
      pedido("/arquivos/a-relatorio/ver", "associado:assoc-a"),
      contexto("a-relatorio"),
    );
    expect(r.status).toBe(404);
    expect(agendador.total).toBe(0);
  });
});

describe("miniatura", () => {
  const miniatura = (tamanho?: string) =>
    pedido(
      `/arquivos/a-foto/miniatura${tamanho ? `?tamanho=${tamanho}` : ""}`,
      "associado:assoc-a",
    );

  test("grande conta como 'abriu'", async () => {
    const { rotas, registro, agendador } = montar();
    const r = await rotas.miniatura(miniatura("grande"), contexto("a-foto"));
    expect(r.status).toBe(200);
    await agendador.esperar();
    expect(registro.arquivos).toMatchObject([
      { itemId: "a-foto", nome: "Foto.jpg", acao: "abriu" },
    ]);
  });

  test.each([["pequena"], ["media"], [undefined], ["enorme"]])(
    "tamanho %s não grava",
    async (tamanho) => {
      const { rotas, registro, agendador } = montar();
      await rotas.miniatura(miniatura(tamanho), contexto("a-foto"));
      await agendador.esperar();
      expect(agendador.total).toBe(0);
      expect(registro.arquivos).toHaveLength(0);
    },
  );

  test("grande de um item sem miniatura (404): zero registros", async () => {
    const { rotas, agendador } = montar([
      { id: "a-sem", nome: "s.jpg", paiId: "loja-a" },
    ]);
    const r = await rotas.miniatura(
      pedido("/arquivos/a-sem/miniatura?tamanho=grande", "associado:assoc-a"),
      contexto("a-sem"),
    );
    expect(r.status).toBe(404);
    expect(agendador.total).toBe(0);
  });
});

describe("o registro nunca atrapalha a entrega", () => {
  test("gravador falhando: 302 correto, e o log não leva dados", async () => {
    const { rotas, registro, agendador } = montar();
    registro.falhar = true;
    const avisos = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const r = await rotas.ver(
        pedido("/arquivos/a-relatorio/ver", "associado:assoc-a"),
        contexto("a-relatorio"),
      );
      await agendador.esperar();
      expect(r.status).toBe(302);
      expect(r.headers.get("location")).toBe(LINK_DO_GRAPH);
      const linhas = avisos.mock.calls.map((c) => String(c[0])).join("\n");
      expect(linhas).toContain("registro-de-acesso-falhou");
      for (const segredo of [
        "graph-teste",
        "SEGREDO-123",
        "assoc-a",
        "Relatório",
        "a-relatorio",
        "banco fora do ar",
      ]) {
        expect(linhas).not.toContain(segredo);
      }
    } finally {
      avisos.mockRestore();
    }
  });

  test("gravador pendente: a resposta sai sem esperar a gravação", async () => {
    const { rotas, registro, agendador } = montar();
    registro.pendente = true;
    const r = await rotas.ver(
      pedido("/arquivos/a-relatorio/ver", "associado:assoc-a"),
      contexto("a-relatorio"),
    );
    expect(r.status).toBe(302);
    expect(agendador.total).toBe(1); // foi agendado, não esperado
  });

  test("gravador pendente: a tarefa termina após o timeout e loga só o nome do erro", async () => {
    vi.useFakeTimers();
    try {
      const { rotas, registro, agendador, logs } = montar();
      registro.pendente = true;
      const r = await rotas.ver(
        pedido("/arquivos/a-relatorio/ver", "associado:assoc-a"),
        contexto("a-relatorio"),
      );
      expect(r.status).toBe(302);
      let terminou = false;
      const espera = agendador.esperar().then(() => {
        terminou = true;
      });
      await vi.advanceTimersByTimeAsync(TEMPO_DO_REGISTRO_MS - 1);
      expect(terminou).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await espera;
      expect(terminou).toBe(true);
      expect(logs).toEqual([
        {
          evento: "registro-de-acesso-falhou",
          tipo: "arquivo",
          erro: "TempoEsgotado",
        },
      ]);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  test("gravador rápido: o timer é limpo e nada é logado", async () => {
    vi.useFakeTimers();
    try {
      const { rotas, agendador, logs } = montar();
      await rotas.ver(
        pedido("/arquivos/a-relatorio/ver", "associado:assoc-a"),
        contexto("a-relatorio"),
      );
      await agendador.esperar();
      expect(logs).toEqual([]);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  test("sem gravador configurado (DependenciasNaoConfiguradas): entrega do mesmo jeito", async () => {
    const cenario = criarCenarioDeAcesso();
    const agendador = criarAgendadorDeTeste();
    const rotas = criarRotasDeArquivo(
      () => cenario.deps,
      () => {},
      {
        gravador: () => {
          throw new DependenciasNaoConfiguradas();
        },
        agendar: agendador.agendar,
      },
    );
    const r = await rotas.ver(
      pedido("/arquivos/a-relatorio/ver", "associado:assoc-a"),
      contexto("a-relatorio"),
    );
    await agendador.esperar();
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toBe(LINK_DO_GRAPH);
  });

  test("gravador que lança outro erro: entrega e loga só o nome do erro", async () => {
    const cenario = criarCenarioDeAcesso();
    const agendador = criarAgendadorDeTeste();
    const logs: EventoDeLog[] = [];
    const rotas = criarRotasDeArquivo(
      () => cenario.deps,
      (e) => logs.push(e),
      {
        gravador: () => {
          throw new TypeError("senha=123");
        },
        agendar: agendador.agendar,
      },
    );
    const r = await rotas.ver(
      pedido("/arquivos/a-relatorio/ver", "associado:assoc-a"),
      contexto("a-relatorio"),
    );
    await agendador.esperar();
    expect(r.status).toBe(302);
    expect(logs).toEqual([
      {
        evento: "registro-de-acesso-falhou",
        tipo: "arquivo",
        erro: "TypeError",
      },
    ]);
  });

  test("agendar que lança: a resposta segue, e o registro roda mesmo assim", async () => {
    const cenario = criarCenarioDeAcesso();
    const registro = criarRegistroEmMemoria();
    const rotas = criarRotasDeArquivo(
      () => cenario.deps,
      () => {},
      {
        gravador: () => registro,
        agendar: () => {
          throw new Error("fora de uma requisição");
        },
      },
    );
    const r = await rotas.ver(
      pedido("/arquivos/a-relatorio/ver", "associado:assoc-a"),
      contexto("a-relatorio"),
    );
    expect(r.status).toBe(302);
    await vi.waitFor(() => expect(registro.arquivos).toHaveLength(1));
  });

  test("sem opções (padrão): entrega com o gravador ainda não ligado ao banco", async () => {
    const cenario = criarCenarioDeAcesso();
    const rotas = criarRotasDeArquivo(
      () => cenario.deps,
      () => {},
    );
    const r = await rotas.ver(
      pedido("/arquivos/a-relatorio/ver", "associado:assoc-a"),
      contexto("a-relatorio"),
    );
    expect(r.status).toBe(302);
  });
});
