import { describe, expect, test, vi } from "vitest";

// `server-only` falha fora do servidor do Next: aqui é só um marcador.
vi.mock("server-only", () => ({}));

import { TEMPO_DA_MINIATURA_MS } from "@/lib/acesso-a-arquivos/miniatura";
import {
  DependenciasNaoConfiguradas,
  type MiniaturaDoGraph,
} from "@/lib/acesso-a-arquivos/portas";
import {
  criarRotasDeArquivo,
  type EventoDeLog,
} from "@/lib/acesso-a-arquivos/rotas";
import {
  criarCenarioDeAcesso,
  LINK_DO_GRAPH,
  pedido,
} from "@/testes/acesso-a-arquivos-em-memoria";

function montar(extras?: Parameters<typeof criarCenarioDeAcesso>[0]) {
  const cenario = criarCenarioDeAcesso(extras);
  const logs: EventoDeLog[] = [];
  const rotas = criarRotasDeArquivo(
    () => cenario.deps,
    (e) => logs.push(e),
  );
  return { ...cenario, rotas, logs };
}
const contexto = (itemId: string) => ({ params: Promise.resolve({ itemId }) });

/** Status, corpo e cabeçalhos, para comparar duas respostas. */
async function assinatura(r: Response) {
  return {
    status: r.status,
    corpo: await r.text(),
    cabecalhos: [...r.headers.entries()].sort(),
  };
}

describe("ver e baixar", () => {
  test.each(["ver", "baixar"] as const)(
    "%s: item da própria loja vai ao link do Graph com 302",
    async (acao) => {
      const { rotas } = montar();
      const r = await rotas[acao](
        pedido(`/arquivos/a-relatorio/${acao}`, "associado:assoc-a"),
        contexto("a-relatorio"),
      );
      expect(r.status).toBe(302);
      expect(r.headers.get("location")).toBe(LINK_DO_GRAPH);
      expect(r.headers.get("cache-control")).toBe("private, no-store");
      expect(r.headers.get("referrer-policy")).toBe("no-referrer");
      expect(r.headers.get("x-content-type-options")).toBe("nosniff");
      expect(r.headers.get("x-robots-tag")).toBe("noindex");
      expect(await r.text()).toBe("");
    },
  );

  test("A pedindo um item de B: 404, igual a um item que não existe", async () => {
    const { rotas } = montar();
    const alheio = await rotas.ver(
      pedido("/arquivos/b-relatorio/ver", "associado:assoc-a"),
      contexto("b-relatorio"),
    );
    const inexistente = await rotas.ver(
      pedido("/arquivos/nao-existe/ver", "associado:assoc-a"),
      contexto("nao-existe"),
    );
    expect(alheio.status).toBe(404);
    expect(await assinatura(alheio)).toEqual(await assinatura(inexistente));
  });

  test("todas as negações têm a mesma resposta 404", async () => {
    const { rotas } = montar([
      { id: "pasta", nome: "P", paiId: "loja-a", ehPasta: true },
      { id: "apagado", nome: "a.pdf", paiId: "loja-a", apagado: true },
      { id: "outro", nome: "a.pdf", paiId: "loja-a", driveId: "outro-drive" },
    ]);
    const ids = [
      "b-relatorio",
      "a-segredo",
      "fora",
      "pasta",
      "apagado",
      "outro",
      "nao-existe",
      "a/b",
      "",
    ];
    const respostas = await Promise.all(
      ids.map(async (id) =>
        assinatura(
          await rotas.ver(
            pedido("/arquivos/x/ver", "associado:assoc-a"),
            contexto(id),
          ),
        ),
      ),
    );
    for (const r of respostas) expect(r).toEqual(respostas[0]);
    expect(respostas[0]?.status).toBe(404);
  });

  test("o admin vê Interno; o associado não", async () => {
    const { rotas } = montar();
    const admin = await rotas.ver(
      pedido("/arquivos/a-segredo/ver", "admin"),
      contexto("a-segredo"),
    );
    const associado = await rotas.ver(
      pedido("/arquivos/a-segredo/ver", "associado:assoc-a"),
      contexto("a-segredo"),
    );
    expect(admin.status).toBe(302);
    expect(associado.status).toBe(404);
  });

  test("sem sessão, a navegação vai ao login com a volta", async () => {
    const { rotas } = montar();
    const r = await rotas.baixar(
      pedido("/arquivos/a-relatorio/baixar", undefined, {
        "sec-fetch-mode": "navigate",
      }),
      contexto("a-relatorio"),
    );
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toBe(
      "/entrar?voltar=%2Farquivos%2Fa-relatorio%2Fbaixar",
    );
    expect(r.headers.get("cache-control")).toBe("private, no-store");
  });

  test("sem sessão e sem Sec-Fetch-Mode, o Accept de HTML conta como navegação", async () => {
    const { rotas } = montar();
    const r = await rotas.ver(
      pedido("/arquivos/a-relatorio/ver", undefined, {
        accept: "text/html,application/xhtml+xml",
      }),
      contexto("a-relatorio"),
    );
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toMatch(/^\/entrar\?voltar=/);
  });

  test("sem sessão, um subrecurso (img, video) recebe 401", async () => {
    const { rotas } = montar();
    const subrecursos: Record<string, string>[] = [
      { "sec-fetch-mode": "no-cors" },
      { accept: "image/avif,image/webp,*/*" },
      {},
    ];
    for (const cabecalhos of subrecursos) {
      const r = await rotas.ver(
        pedido("/arquivos/a-relatorio/ver", undefined, cabecalhos),
        contexto("a-relatorio"),
      );
      expect(r.status).toBe(401);
      expect(r.headers.get("location")).toBeNull();
    }
  });

  test("sem sessão, o id do login nunca é o texto cru do pedido", async () => {
    const { rotas } = montar();
    const r = await rotas.ver(
      pedido("/arquivos/x/ver", undefined, { "sec-fetch-mode": "navigate" }),
      contexto("//evil.example/x"),
    );
    // Id malformado: 404, nunca um redirecionamento montado com ele.
    expect(r.status).toBe(404);
    expect(r.headers.get("location")).toBeNull();
  });

  test("item sem link do Graph: 502", async () => {
    const { rotas } = montar([
      { id: "sem-link", nome: "x.pdf", paiId: "loja-a" },
    ]);
    const r = await rotas.ver(
      pedido("/arquivos/sem-link/ver", "associado:assoc-a"),
      contexto("sem-link"),
    );
    expect(r.status).toBe(502);
  });

  test("link do Graph que não é https: 502", async () => {
    const { rotas } = montar([
      {
        id: "http",
        nome: "x.pdf",
        paiId: "loja-a",
        downloadUrl: "javascript:alert(1)",
      },
    ]);
    const r = await rotas.ver(
      pedido("/arquivos/http/ver", "associado:assoc-a"),
      contexto("http"),
    );
    expect(r.status).toBe(502);
    expect(r.headers.get("location")).toBeNull();
  });
});

describe("falhas", () => {
  test("erro do Graph: 502, sem o link nem a mensagem do erro", async () => {
    const { rotas, armazenamento, logs } = montar();
    const erro = new Error(`falhou em ${LINK_DO_GRAPH}`);
    erro.name = "ErroDoGraph";
    armazenamento.falhar = erro;
    const r = await rotas.ver(
      pedido("/arquivos/a-relatorio/ver", "associado:assoc-a"),
      contexto("a-relatorio"),
    );
    const texto = await r.text();
    expect(r.status).toBe(502);
    expect(texto).not.toContain("graph-teste");
    expect(texto).not.toContain("SEGREDO");
    expect(logs).toEqual([
      { evento: "erro", acao: "ver", erro: "ErroDoGraph" },
    ]);
  });

  test("dependências não configuradas: 503", async () => {
    const rotas = criarRotasDeArquivo(() => {
      throw new DependenciasNaoConfiguradas();
    });
    for (const acao of ["ver", "baixar", "miniatura"] as const) {
      const r = await rotas[acao](
        pedido(`/arquivos/a-relatorio/${acao}`, "admin"),
        contexto("a-relatorio"),
      );
      expect(r.status).toBe(503);
    }
  });

  test("falha da sessão nega com 404, sem 5xx", async () => {
    const { rotas, sessao } = montar();
    sessao.falhar = true;
    const r = await rotas.ver(
      pedido("/arquivos/a-relatorio/ver", "admin"),
      contexto("a-relatorio"),
    );
    expect(r.status).toBe(404);
  });

  test("o log de negação traz só id, tipo de sessão e motivo", async () => {
    const { rotas, logs } = montar();
    await rotas.ver(
      pedido("/arquivos/b-relatorio/ver", "associado:assoc-a"),
      contexto("b-relatorio"),
    );
    expect(logs).toEqual([
      {
        evento: "acesso-negado",
        acao: "ver",
        motivo: "fora-das-pastas",
        itemId: "b-relatorio",
        sessao: "associado",
      },
    ]);
    expect(JSON.stringify(logs)).not.toContain("assoc-a");
    expect(JSON.stringify(logs)).not.toContain("graph-teste");
  });

  test("nenhum log, em nenhum caminho, leva o link do Graph", async () => {
    const { rotas, logs, armazenamento } = montar();
    const sessoes = [
      undefined,
      "associado:assoc-a",
      "associado:assoc-b",
      "admin",
    ];
    for (const s of sessoes) {
      for (const id of ["a-relatorio", "b-relatorio", "a-segredo", "fora"]) {
        await rotas.ver(pedido("/arquivos/x/ver", s), contexto(id));
        await rotas.miniatura(pedido("/arquivos/x/miniatura", s), contexto(id));
      }
    }
    armazenamento.falhar = new Error(LINK_DO_GRAPH);
    await rotas.ver(pedido("/arquivos/x/ver", "admin"), contexto("a-foto"));
    expect(logs.length).toBeGreaterThan(0);
    expect(JSON.stringify(logs)).not.toContain("graph-teste");
    expect(JSON.stringify(logs)).not.toContain("SEGREDO");
  });
});

describe("admin nas rotas", () => {
  test.each(["ver", "baixar"] as const)(
    "%s: admin vai ao link",
    async (acao) => {
      const { rotas } = montar();
      for (const id of ["a-relatorio", "b-relatorio", "a-segredo"]) {
        const r = await rotas[acao](
          pedido(`/arquivos/${id}/${acao}`, "admin"),
          contexto(id),
        );
        expect(r.status, id).toBe(302);
        expect(r.headers.get("location")).toBe(LINK_DO_GRAPH);
      }
    },
  );

  test("miniatura: admin recebe os bytes; fora da raiz das lojas, 404", async () => {
    const { rotas } = montar([
      { id: "fora-foto", nome: "f.jpg", paiId: "fora-da-raiz" },
    ]);
    const ok = await rotas.miniatura(
      pedido("/arquivos/a-foto/miniatura", "admin"),
      contexto("a-foto"),
    );
    expect(ok.status).toBe(200);
    const fora = await rotas.miniatura(
      pedido("/arquivos/fora-foto/miniatura", "admin"),
      contexto("fora-foto"),
    );
    expect(fora.status).toBe(404);
  });

  test("raiz das lojas em outro drive: 404 em ver, baixar e miniatura", async () => {
    const { rotas, armazenamento } = montar();
    const antes = armazenamento.ancestrais.bind(armazenamento);
    armazenamento.ancestrais = async (d, id, l) =>
      (await antes(d, id, l))?.map((p) =>
        p.id === "pasta-lojas" ? { ...p, driveId: "outro-drive" } : p,
      ) ?? null;
    for (const acao of ["ver", "baixar", "miniatura"] as const) {
      const r = await rotas[acao](
        pedido(`/arquivos/a-foto/${acao}`, "admin"),
        contexto("a-foto"),
      );
      expect(r.status, acao).toBe(404);
    }
  });
});

describe("o link do Graph nunca aparece fora do Location", () => {
  const vazou = (texto: string) =>
    texto.includes("graph-teste") || texto.includes("SEGREDO");

  test("404 (item de outro associado), 400 e 502: sem o link no corpo, nos cabeçalhos e nos logs", async () => {
    const { rotas, logs, armazenamento } = montar();
    const respostas: Response[] = [];
    for (const acao of ["ver", "baixar", "miniatura"] as const) {
      respostas.push(
        await rotas[acao](
          pedido(`/arquivos/a-foto/${acao}`, "associado:assoc-b"),
          contexto("a-foto"),
        ),
      );
    }
    respostas.push(
      await rotas.miniatura(
        pedido(
          "/arquivos/a-foto/miniatura?tamanho=gigante",
          "associado:assoc-a",
        ),
        contexto("a-foto"),
      ),
    );
    armazenamento.falhar = new Error(`falhou em ${LINK_DO_GRAPH}`);
    for (const acao of ["ver", "baixar", "miniatura"] as const) {
      respostas.push(
        await rotas[acao](
          pedido(`/arquivos/a-foto/${acao}`, "associado:assoc-a"),
          contexto("a-foto"),
        ),
      );
    }
    expect(respostas.map((r) => r.status)).toEqual([
      404, 404, 404, 400, 502, 502, 502,
    ]);
    for (const r of respostas) {
      expect(vazou(await r.text())).toBe(false);
      expect(vazou(JSON.stringify([...r.headers.entries()]))).toBe(false);
    }
    expect(logs.length).toBeGreaterThan(0);
    expect(vazou(JSON.stringify(logs))).toBe(false);
  });
});

describe("sem sessão: navegação ou subrecurso", () => {
  test("Accept */* (vídeo) sem Sec-Fetch-Mode: 401, não o login", async () => {
    const { rotas } = montar();
    const r = await rotas.ver(
      pedido("/arquivos/a-foto/ver", undefined, { accept: "*/*" }),
      contexto("a-foto"),
    );
    expect(r.status).toBe(401);
    expect(r.headers.get("location")).toBeNull();
  });

  test("sem cabeçalhos nenhum: 401", async () => {
    const { rotas } = montar();
    const r = await rotas.baixar(
      pedido("/arquivos/a-foto/baixar"),
      contexto("a-foto"),
    );
    expect(r.status).toBe(401);
  });

  test("navegação de verdade vai ao login", async () => {
    const { rotas } = montar();
    const r = await rotas.ver(
      pedido("/arquivos/a-foto/ver", undefined, {
        "sec-fetch-mode": "navigate",
      }),
      contexto("a-foto"),
    );
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toBe(
      "/entrar?voltar=%2Farquivos%2Fa-foto%2Fver",
    );
  });
});

describe("HEAD", () => {
  // O Next 16 atende HEAD com o handler GET exportado (não há `export HEAD`
  // nos route.ts). Não dá para exercitar o auto-HEAD na unidade; testamos que
  // o handler GET dá o mesmo veredito quando a Request é HEAD.
  const head = (caminho: string, sessao?: string) =>
    new Request(`http://localhost${caminho}`, {
      method: "HEAD",
      headers: sessao ? { "x-teste-sessao": sessao } : {},
    });

  test("associado B no item de A: 404, igual a um item inexistente", async () => {
    const { rotas } = montar();
    const alheio = await rotas.ver(
      head("/arquivos/a-relatorio/ver", "associado:assoc-b"),
      contexto("a-relatorio"),
    );
    const inexistente = await rotas.ver(
      head("/arquivos/nao-existe/ver", "associado:assoc-b"),
      contexto("nao-existe"),
    );
    expect(alheio.status).toBe(404);
    expect(alheio.headers.get("location")).toBeNull();
    expect(await assinatura(alheio)).toEqual(await assinatura(inexistente));
  });

  test("sem sessão: 401 (subrecurso) e login só na navegação", async () => {
    const { rotas } = montar();
    const r = await rotas.ver(
      head("/arquivos/a-relatorio/ver"),
      contexto("a-relatorio"),
    );
    expect(r.status).toBe(401);
    expect(r.headers.get("location")).toBeNull();
  });

  test("o dono recebe 302 ao link do Graph", async () => {
    const { rotas } = montar();
    const r = await rotas.ver(
      head("/arquivos/a-relatorio/ver", "associado:assoc-a"),
      contexto("a-relatorio"),
    );
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toBe(LINK_DO_GRAPH);
  });
});

describe("miniatura", () => {
  const url = (tamanho?: string) =>
    `/arquivos/a-foto/miniatura${tamanho ? `?tamanho=${tamanho}` : ""}`;

  test("devolve os bytes com os cabeçalhos de cache privado", async () => {
    const { rotas } = montar();
    const r = await rotas.miniatura(
      pedido(url("pequena"), "associado:assoc-a"),
      contexto("a-foto"),
    );
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/jpeg");
    expect(r.headers.get("cache-control")).toBe("private, max-age=600");
    expect(r.headers.get("vary")).toBe("Cookie");
    expect(r.headers.get("content-disposition")).toBe("inline");
    expect(r.headers.get("content-security-policy")).toBe(
      "default-src 'none'; sandbox",
    );
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect([...new Uint8Array(await r.arrayBuffer())]).toEqual([1, 2, 3]);
  });

  test("pequena, media e grande viram small, medium e large; o padrão é media", async () => {
    const { rotas, armazenamento } = montar();
    for (const t of ["pequena", "media", "grande", undefined]) {
      await rotas.miniatura(
        pedido(url(t), "associado:assoc-a"),
        contexto("a-foto"),
      );
    }
    expect(
      armazenamento.chamadas.filter((c) => c.startsWith("miniatura:")),
    ).toEqual([
      "miniatura:a-foto:small",
      "miniatura:a-foto:medium",
      "miniatura:a-foto:large",
      "miniatura:a-foto:medium",
    ]);
  });

  test("tamanho inválido: 400", async () => {
    const { rotas } = montar();
    const r = await rotas.miniatura(
      pedido(url("gigante"), "associado:assoc-a"),
      contexto("a-foto"),
    );
    expect(r.status).toBe(400);
  });

  test("tamanho inválido e sem sessão: 400 (o tamanho é checado antes da sessão)", async () => {
    const { rotas, armazenamento } = montar();
    const r = await rotas.miniatura(pedido(url("gigante")), contexto("a-foto"));
    expect(r.status).toBe(400);
    expect(armazenamento.chamadas).toEqual([]);
  });

  test("item de outro associado: 404 igual ao inexistente", async () => {
    const { rotas } = montar();
    const alheio = await rotas.miniatura(
      pedido(url(), "associado:assoc-b"),
      contexto("a-foto"),
    );
    const inexistente = await rotas.miniatura(
      pedido(url(), "associado:assoc-b"),
      contexto("nao-existe"),
    );
    expect(alheio.status).toBe(404);
    expect(await assinatura(alheio)).toEqual(await assinatura(inexistente));
  });

  test("sem sessão: 401, mesmo numa navegação", async () => {
    const { rotas } = montar();
    const r = await rotas.miniatura(
      pedido(url(), undefined, { "sec-fetch-mode": "navigate" }),
      contexto("a-foto"),
    );
    expect(r.status).toBe(401);
    expect(r.headers.get("location")).toBeNull();
  });

  test("item sem miniatura: 404", async () => {
    const { rotas } = montar();
    const r = await rotas.miniatura(
      pedido("/arquivos/a-relatorio/miniatura", "associado:assoc-a"),
      contexto("a-relatorio"),
    );
    expect(r.status).toBe(404);
  });

  function comMiniatura(m: MiniaturaDoGraph) {
    const cenario = montar();
    cenario.armazenamento.baixarMiniatura = async () => m;
    return cenario;
  }
  const corpo = (bytes: number) =>
    new Response(new Uint8Array(bytes)).body as ReadableStream<Uint8Array>;

  test("tipo fora de jpeg, png, webp e gif: 502", async () => {
    for (const tipo of ["image/svg+xml", "text/html", "application/pdf"]) {
      const { rotas } = comMiniatura({ contentType: tipo, corpo: corpo(10) });
      const r = await rotas.miniatura(
        pedido(url(), "associado:assoc-a"),
        contexto("a-foto"),
      );
      expect(r.status).toBe(502);
    }
  });

  test("aceita o tipo com parâmetros e em maiúsculas", async () => {
    const { rotas } = comMiniatura({
      contentType: "IMAGE/PNG; charset=binary",
      corpo: corpo(10),
    });
    const r = await rotas.miniatura(
      pedido(url(), "associado:assoc-a"),
      contexto("a-foto"),
    );
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/png");
  });

  test("passou de 2 MiB lidos: 502", async () => {
    const { rotas } = comMiniatura({
      contentType: "image/jpeg",
      corpo: corpo(2 * 1024 * 1024 + 1),
    });
    const r = await rotas.miniatura(
      pedido(url(), "associado:assoc-a"),
      contexto("a-foto"),
    );
    expect(r.status).toBe(502);
  });

  test("miniatura que não termina: 502 no prazo, e o corpo é fechado", async () => {
    vi.useFakeTimers();
    try {
      let cancelado = false;
      // Um corpo que nunca entrega bytes e ignora o AbortSignal.
      const pendurado = new ReadableStream<Uint8Array>({
        pull: () => new Promise(() => {}),
        cancel: () => {
          cancelado = true;
        },
      });
      const { rotas } = comMiniatura({
        contentType: "image/jpeg",
        corpo: pendurado,
      });
      const resposta = rotas.miniatura(
        pedido(url(), "associado:assoc-a"),
        contexto("a-foto"),
      );
      await vi.advanceTimersByTimeAsync(TEMPO_DA_MINIATURA_MS);
      const r = await resposta;
      expect(r.status).toBe(502);
      expect(cancelado).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  test("Graph que não responde à miniatura: 502 no prazo", async () => {
    vi.useFakeTimers();
    try {
      const { rotas, armazenamento } = montar();
      armazenamento.baixarMiniatura = () => new Promise(() => {});
      const resposta = rotas.miniatura(
        pedido(url(), "associado:assoc-a"),
        contexto("a-foto"),
      );
      await vi.advanceTimersByTimeAsync(TEMPO_DA_MINIATURA_MS);
      expect((await resposta).status).toBe(502);
    } finally {
      vi.useRealTimers();
    }
  });

  test("passou de 2 MiB: o corpo do Graph é fechado", async () => {
    let cancelado = false;
    const grande = new ReadableStream<Uint8Array>({
      pull: (c) => c.enqueue(new Uint8Array(1024 * 1024)),
      cancel: () => {
        cancelado = true;
      },
    });
    const { rotas } = comMiniatura({
      contentType: "image/jpeg",
      corpo: grande,
    });
    const r = await rotas.miniatura(
      pedido(url(), "associado:assoc-a"),
      contexto("a-foto"),
    );
    expect(r.status).toBe(502);
    expect(cancelado).toBe(true);
  });

  test("exatamente 2 MiB passa", async () => {
    const { rotas } = comMiniatura({
      contentType: "image/jpeg",
      corpo: corpo(2 * 1024 * 1024),
    });
    const r = await rotas.miniatura(
      pedido(url(), "associado:assoc-a"),
      contexto("a-foto"),
    );
    expect(r.status).toBe(200);
  });
});
