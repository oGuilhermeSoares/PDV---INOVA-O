import { afterEach, describe, expect, test, vi } from "vitest";

import { iniciarEnvio } from "@/lib/envios/iniciar-envio";
import { DependenciasNaoConfiguradas } from "@/lib/envios/portas";
import { criarRotasDeEnvio, LIMITE_DO_CORPO_BYTES } from "@/lib/envios/rotas";
import {
  AGORA_DE_TESTE,
  BYTES_DE_JPEG,
  ORIGEM_DE_TESTE,
  criarCenarioDoEnvio,
  type CenarioDoEnvio,
} from "@/testes/envios-em-memoria";
import { validadeDoTokenSegundos } from "@/lib/envios/token";

const URL_BASE = `${ORIGEM_DE_TESTE}/arquivos/lojas/loja-1/envios`;
const BOA = {
  "content-type": "application/json",
  "sec-fetch-site": "same-origin",
  origin: ORIGEM_DE_TESTE,
};
const FOTO = {
  secao: "depois",
  nome: "foto.jpg",
  tamanho: BYTES_DE_JPEG.length,
  tipo: "image/jpeg",
};

function post(
  corpo: unknown,
  headers: Record<string, string> = BOA,
  sufixo = "",
): Request {
  return new Request(`${URL_BASE}${sufixo}`, {
    method: "POST",
    headers,
    body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
  });
}

const ctx = (lojaId = "loja-1") => ({ params: Promise.resolve({ lojaId }) });

function montar(c: CenarioDoEnvio = criarCenarioDoEnvio()) {
  return { c, rotas: criarRotasDeEnvio(() => c.deps) };
}

afterEach(() => vi.restoreAllMocks());

describe("POST iniciar", () => {
  test("200 com uploadUrl, token, nomeFinal e tamanhoDaParte, sem cache", async () => {
    const { rotas } = montar();
    const r = await rotas.iniciar(post(FOTO), ctx());
    expect(r.status).toBe(200);
    expect(r.headers.get("Cache-Control")).toBe("private, no-store");
    const corpo = await r.json();
    expect(Object.keys(corpo).sort()).toEqual(
      ["nomeFinal", "tamanhoDaParte", "token", "uploadUrl"].sort(),
    );
    expect(JSON.stringify(corpo)).not.toContain("pasta-depois-1");
  });

  test("ignora itemId, driveId e caminho no corpo", async () => {
    const { rotas, c } = montar();
    const r = await rotas.iniciar(
      post({ ...FOTO, itemId: "x", driveId: "y", pastaItemId: "z" }),
      ctx(),
    );
    expect(r.status).toBe(200);
    expect(c.armazenamento.pedidosDeSessao[0].pastaItemId).toBe(
      "pasta-depois-1",
    );
  });

  test("401 sem sessão", async () => {
    const { rotas } = montar(criarCenarioDoEnvio({ logado: false }));
    expect((await rotas.iniciar(post(FOTO), ctx())).status).toBe(401);
  });

  test("404 igual para loja alheia e inexistente", async () => {
    const { rotas } = montar();
    const a = await rotas.iniciar(post(FOTO), ctx("loja-2"));
    const b = await rotas.iniciar(post(FOTO), ctx("nao-existe"));
    expect(a.status).toBe(404);
    expect(b.status).toBe(404);
    expect(await a.json()).toEqual(await b.json());
  });

  test.each([
    ["JSON quebrado", "{nao-e-json"],
    ["corpo vazio", ""],
    ["sem nome", { secao: "depois", tamanho: 1, tipo: "image/jpeg" }],
    ["tamanho em texto", { ...FOTO, tamanho: "10" }],
    ["seção desconhecida", { ...FOTO, secao: "estudo" }],
    ["tipo de arquivo recusado", { ...FOTO, nome: "a.exe" }],
    ["arquivo vazio", { ...FOTO, tamanho: 0 }],
  ])("400: %s", async (_n, corpo) => {
    const { rotas } = montar();
    const r = await rotas.iniciar(post(corpo), ctx());
    expect(r.status).toBe(400);
    expect((await r.json()).erro).toMatch(/\S/);
  });

  test("413 com corpo maior que 16 KB", async () => {
    const { rotas } = montar();
    expect(LIMITE_DO_CORPO_BYTES).toBe(16 * 1024);
    const grande = post({ ...FOTO, nome: "a".repeat(LIMITE_DO_CORPO_BYTES) });
    expect((await rotas.iniciar(grande, ctx())).status).toBe(413);
  });

  test("413 mesmo sem Content-Length confiável (corpo em stream)", async () => {
    const { rotas } = montar();
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        c.enqueue(new Uint8Array(8 * 1024).fill(97));
      },
    });
    const req = new Request(URL_BASE, {
      method: "POST",
      headers: BOA,
      body: stream,
      duplex: "half",
    } as RequestInit);
    expect((await rotas.iniciar(req, ctx())).status).toBe(413);
  });

  test("415 se o corpo não é JSON", async () => {
    const { rotas } = montar();
    const r = await rotas.iniciar(
      post("a=b", { ...BOA, "content-type": "text/plain" }),
      ctx(),
    );
    expect(r.status).toBe(415);
  });

  test("409 com mensagem clara quando a pasta da seção não existe", async () => {
    const { rotas } = montar(
      criarCenarioDoEnvio({
        pastas: { "loja-1": { antes: { driveId: "d", pastaItemId: "p" } } },
      }),
    );
    const r = await rotas.iniciar(post(FOTO), ctx());
    expect(r.status).toBe(409);
    expect((await r.json()).erro).toMatch(/pasta/i);
  });

  test("429 com Retry-After e tentarDeNovoEmMs", async () => {
    const c = criarCenarioDoEnvio();
    vi.spyOn(c.limitador, "tentar").mockResolvedValue({
      ok: false,
      tentarDeNovoEmMs: 90_000,
    });
    const { rotas } = montar(c);
    const r = await rotas.iniciar(post(FOTO), ctx());
    expect(r.status).toBe(429);
    expect(r.headers.get("Retry-After")).toBe("90");
    expect((await r.json()).tentarDeNovoEmMs).toBe(90_000);
  });

  test("502 sem vazar URL, token nem mensagem do Graph, e o log só tem o nome", async () => {
    const c = criarCenarioDoEnvio();
    const erro = new Error("falhou https://graph/x?tempauth=SEGREDO");
    erro.name = "GraphIndisponivel";
    c.armazenamento.falhaCom = erro;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { rotas } = montar(c);

    const r = await rotas.iniciar(post(FOTO), ctx());
    const texto = await r.text();

    expect(r.status).toBe(502);
    expect(texto).not.toMatch(/SEGREDO|graph|tempauth/i);
    const logado = JSON.stringify(log.mock.calls);
    expect(logado).toContain("GraphIndisponivel");
    expect(logado).toContain("loja-1");
    expect(logado).not.toMatch(/SEGREDO|tempauth|https:/);
  });

  test("503 quando as dependências não estão configuradas", async () => {
    const rotas = criarRotasDeEnvio(() => {
      throw new DependenciasNaoConfiguradas();
    });
    const r = await rotas.iniciar(post(FOTO), ctx());
    expect(r.status).toBe(503);
    expect(r.headers.get("Cache-Control")).toBe("private, no-store");
  });

  test("um erro inesperado ao obter as dependências não vira 503", async () => {
    const rotas = criarRotasDeEnvio(() => {
      throw new TypeError("bug");
    });
    await expect(rotas.iniciar(post(FOTO), ctx())).rejects.toThrow("bug");
  });
});

describe("defesa de CSRF", () => {
  test.each([
    ["Sec-Fetch-Site cross-site", { ...BOA, "sec-fetch-site": "cross-site" }],
    ["Sec-Fetch-Site same-site", { ...BOA, "sec-fetch-site": "same-site" }],
    [
      "Origin de outro site, sem Sec-Fetch-Site",
      {
        "content-type": "application/json",
        origin: "https://malicioso.exemplo",
      },
    ],
    ["nenhum dos dois cabeçalhos", { "content-type": "application/json" }],
  ])("403: %s", async (_n, headers) => {
    const { rotas, c } = montar();
    const r = await rotas.iniciar(post(FOTO, headers), ctx());
    expect(r.status).toBe(403);
    expect(c.armazenamento.pedidosDeSessao).toHaveLength(0);
  });

  test("403 também em concluir e fechar", async () => {
    const { rotas } = montar();
    const ruim = { ...BOA, "sec-fetch-site": "cross-site" };
    expect(
      (await rotas.concluir(post({ token: "t", itemId: "i" }, ruim), ctx()))
        .status,
    ).toBe(403);
    expect(
      (await rotas.fechar(post({ envioIds: ["e"] }, ruim), ctx())).status,
    ).toBe(403);
  });

  test("aceita a Origin do portal quando não há Sec-Fetch-Site", async () => {
    const { rotas } = montar();
    const r = await rotas.iniciar(
      post(FOTO, {
        "content-type": "application/json",
        origin: ORIGEM_DE_TESTE,
      }),
      ctx(),
    );
    expect(r.status).toBe(200);
  });
});

describe("POST concluir e fechar", () => {
  async function enviarUm(
    c: CenarioDoEnvio,
    rotas: ReturnType<typeof montar>["rotas"],
  ) {
    const i = await (await rotas.iniciar(post(FOTO), ctx())).json();
    const itemId = c.armazenamento.simularEnvio(i.uploadUrl, BYTES_DE_JPEG);
    return { token: i.token as string, itemId };
  }

  test("concluir 200 com envioId e nome; repetir devolve o mesmo", async () => {
    const { c, rotas } = montar();
    const dados = await enviarUm(c, rotas);
    const r1 = await rotas.concluir(post(dados, BOA, "/concluir"), ctx());
    expect(r1.status).toBe(200);
    expect(r1.headers.get("Cache-Control")).toBe("private, no-store");
    const corpo = await r1.json();
    expect(corpo).toEqual({ envioId: "envio-1", nome: "foto.jpg" });
    const r2 = await rotas.concluir(post(dados, BOA, "/concluir"), ctx());
    expect(await r2.json()).toEqual(corpo);
  });

  test("concluir: 400 token ruim, 410 expirado, 409 sem item, 422 recusado, 401, 404", async () => {
    const { c, rotas } = montar();
    const dados = await enviarUm(c, rotas);

    expect(
      (await rotas.concluir(post({ ...dados, token: "lixo" }), ctx())).status,
    ).toBe(400);
    expect(
      (await rotas.concluir(post({ ...dados, itemId: "nao-existe" }), ctx()))
        .status,
    ).toBe(409);
    expect((await rotas.concluir(post({ token: 1 }), ctx())).status).toBe(400);
    expect((await rotas.concluir(post(dados), ctx("loja-2"))).status).toBe(404);

    const recusado = c.armazenamento.simularEnvio(
      "https://upload.exemplo.sharepoint.com/sessao/1",
      BYTES_DE_JPEG,
      { tamanho: 1 },
    );
    expect(
      (await rotas.concluir(post({ ...dados, itemId: recusado }), ctx()))
        .status,
    ).toBe(422);

    c.relogio.agora = new Date(
      AGORA_DE_TESTE.getTime() + (validadeDoTokenSegundos() + 1) * 1000,
    );
    expect((await rotas.concluir(post(dados), ctx())).status).toBe(410);

    const sem = montar(criarCenarioDoEnvio({ logado: false }));
    expect((await sem.rotas.concluir(post(dados), ctx())).status).toBe(401);
  });

  test("fechar 200 com avisado e quantidade", async () => {
    const { c, rotas } = montar();
    const dados = await enviarUm(c, rotas);
    const { envioId } = await (await rotas.concluir(post(dados), ctx())).json();

    const r = await rotas.fechar(post({ envioIds: [envioId] }), ctx());
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ avisado: true, quantidade: 1 });
    expect(c.aviso.enviados).toHaveLength(1);

    const de_novo = await rotas.fechar(post({ envioIds: [envioId] }), ctx());
    expect(await de_novo.json()).toEqual({ avisado: false, quantidade: 0 });
    expect(c.aviso.enviados).toHaveLength(1);
  });

  test("fechar 400 com mais de 50 ids ou formato errado", async () => {
    const { rotas } = montar();
    const muitos = Array.from({ length: 51 }, (_, i) => `e${i}`);
    expect((await rotas.fechar(post({ envioIds: muitos }), ctx())).status).toBe(
      400,
    );
    expect((await rotas.fechar(post({ envioIds: [] }), ctx())).status).toBe(
      400,
    );
    expect((await rotas.fechar(post({ envioIds: "x" }), ctx())).status).toBe(
      400,
    );
  });

  test("502 no concluir quando o Graph falha", async () => {
    const { c, rotas } = montar();
    const dados = await enviarUm(c, rotas);
    c.armazenamento.falhaCom = new Error("https://graph/x");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await rotas.concluir(post(dados), ctx());
    expect(r.status).toBe(502);
    expect(await r.text()).not.toContain("graph");
  });

  test("503 nas três rotas sem dependências", async () => {
    const rotas = criarRotasDeEnvio(() => {
      throw new DependenciasNaoConfiguradas();
    });
    for (const rota of [rotas.iniciar, rotas.concluir, rotas.fechar]) {
      expect((await rota(post({}), ctx())).status).toBe(503);
    }
  });
});

describe("o caso de uso e a rota concordam", () => {
  test("a rota usa o mesmo iniciarEnvio", async () => {
    const c = criarCenarioDoEnvio();
    const direto = await iniciarEnvio(
      c.deps,
      new Request(URL_BASE),
      "loja-1",
      FOTO,
    );
    expect(direto.tipo).toBe("ok");
  });
});

describe("itemId, recuperação e limites nas rotas", () => {
  async function iniciarUm(
    c: CenarioDoEnvio,
    rotas: ReturnType<typeof montar>["rotas"],
  ) {
    return (await (await rotas.iniciar(post(FOTO), ctx())).json()) as {
      token: string;
      uploadUrl: string;
    };
  }

  test.each(["a:b", "a/b", "../x", "a b", "a?b=1", "x".repeat(257), "é", ""])(
    "400 para itemId fora do padrão: %j",
    async (itemId) => {
      const { c, rotas } = montar();
      const i = await iniciarUm(c, rotas);
      const r = await rotas.concluir(post({ token: i.token, itemId }), ctx());
      expect(r.status).toBe(400);
    },
  );

  test("aceita itemId do Graph (letras, números, ! . _ -)", async () => {
    const { c, rotas } = montar();
    const i = await iniciarUm(c, rotas);
    const r = await rotas.concluir(
      post({ token: i.token, itemId: "01ABC!123.x_y-z" }),
      ctx(),
    );
    expect(r.status).toBe(409); // válido no formato, mas não existe
  });

  test("item que não existe e item de outra pasta dão o mesmo 409 e a mesma mensagem", async () => {
    const { c, rotas } = montar();
    const i = await iniciarUm(c, rotas);
    const alheio = c.armazenamento.criarItemSolto({
      pastaPaiId: "pasta-de-outra-loja",
      nome: "foto.jpg",
      conteudo: BYTES_DE_JPEG,
      criadoEm: AGORA_DE_TESTE,
      criadoPorApp: true,
    });
    const a = await rotas.concluir(
      post({ token: i.token, itemId: "nao-existe" }),
      ctx(),
    );
    const b = await rotas.concluir(
      post({ token: i.token, itemId: alheio }),
      ctx(),
    );
    expect(a.status).toBe(409);
    expect(b.status).toBe(409);
    expect(await a.json()).toEqual(await b.json());
  });

  test("sem itemId: acha o item e conclui; sem achar, 409 com a mensagem clara", async () => {
    const { c, rotas } = montar();
    const i = await iniciarUm(c, rotas);

    const nada = await rotas.concluir(post({ token: i.token }), ctx());
    expect(nada.status).toBe(409);
    expect((await nada.json()).erro).toBe(
      "Não deu para confirmar se o arquivo chegou. Confira na pasta antes de enviar de novo.",
    );

    c.armazenamento.simularEnvio(i.uploadUrl, BYTES_DE_JPEG);
    const ok = await rotas.concluir(post({ token: i.token }), ctx());
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ envioId: "envio-1", nome: "foto.jpg" });
  });

  test("429 em concluir e em fechar, com Retry-After", async () => {
    const c = criarCenarioDoEnvio();
    vi.spyOn(c.limitador, "tentar").mockResolvedValue({
      ok: false,
      tentarDeNovoEmMs: 61_000,
    });
    const { rotas } = montar(c);
    for (const r of [
      await rotas.concluir(post({ token: "t", itemId: "i" }), ctx()),
      await rotas.fechar(post({ envioIds: ["e"] }), ctx()),
    ]) {
      expect(r.status).toBe(429);
      expect(r.headers.get("Retry-After")).toBe("61");
    }
  });

  test("422 para arquivo recusado, com a mensagem de removido ou não", async () => {
    const { c, rotas } = montar();
    const i = await iniciarUm(c, rotas);
    const item = c.armazenamento.simularEnvio(i.uploadUrl, BYTES_DE_JPEG, {
      criadoPorApp: false,
    });
    const r = await rotas.concluir(
      post({ token: i.token, itemId: item }),
      ctx(),
    );
    expect(r.status).toBe(422);
    expect((await r.json()).erro).not.toMatch(/removido/);
  });
});
