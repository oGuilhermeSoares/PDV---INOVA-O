import { describe, expect, test, vi } from "vitest";

import {
  ErroDoPortal,
  PRAZO_DO_PORTAL_MS,
  criarClienteDoPortal,
} from "@/lib/envio-cliente/cliente-do-portal";

function json(corpo: unknown, status = 200, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

const PEDIDO = {
  secao: "depois" as const,
  nome: "foto.jpg",
  tamanho: 10,
  tipo: "image/jpeg",
};
const sinal = new AbortController().signal;

describe("clienteDoPortal", () => {
  test("iniciar: POST em JSON na rota da loja e devolve a sessão", async () => {
    const fetchFalso = vi.fn(async () =>
      json({
        uploadUrl: "https://u/1",
        token: "t",
        nomeFinal: "foto.jpg",
        tamanhoDaParte: 327680,
      }),
    );
    const cliente = criarClienteDoPortal(fetchFalso as never);

    const r = await cliente.iniciar("loja/1", PEDIDO, sinal);

    expect(r).toEqual({
      uploadUrl: "https://u/1",
      token: "t",
      nomeFinal: "foto.jpg",
      tamanhoDaParte: 327680,
    });
    const [url, init] = fetchFalso.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/arquivos/lojas/loja%2F1/envios");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect(new Headers(init.headers).get("content-type")).toBe(
      "application/json",
    );
    expect(JSON.parse(init.body as string)).toEqual(PEDIDO);
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.signal?.aborted).toBe(false);
  });

  test("concluir e fechar usam as rotas certas", async () => {
    const fetchFalso = vi
      .fn()
      .mockResolvedValueOnce(json({ envioId: "e1", nome: "foto 1.jpg" }))
      .mockResolvedValueOnce(json({ avisado: true, quantidade: 2 }));
    const cliente = criarClienteDoPortal(fetchFalso as never);

    expect(
      await cliente.concluir("l1", { token: "t", itemId: "i" }, sinal),
    ).toEqual({ envioId: "e1", nome: "foto 1.jpg" });
    expect(await cliente.fechar("l1", ["e1", "e2"])).toEqual({
      avisado: true,
      quantidade: 2,
    });
    expect(fetchFalso.mock.calls[0][0]).toBe(
      "/arquivos/lojas/l1/envios/concluir",
    );
    expect(fetchFalso.mock.calls[1][0]).toBe(
      "/arquivos/lojas/l1/envios/fechar",
    );
    expect(fetchFalso.mock.calls[1][1].keepalive).toBe(true);
    expect(fetchFalso.mock.calls[1][1].signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(fetchFalso.mock.calls[1][1].body)).toEqual({
      envioIds: ["e1", "e2"],
    });
  });

  test.each([
    [401, /entre/i],
    [403, /recarregue/i],
    [404, /loja/i],
    [410, /expirou/i],
    [413, /grande/i],
    [415, /tente de novo/i],
    [502, /sharepoint/i],
    [503, /ainda não está disponível/i],
    [500, /tente de novo/i],
  ])("status %i vira uma mensagem em português", async (status, padrao) => {
    const cliente = criarClienteDoPortal((async () =>
      json({ erro: "texto do servidor" }, status)) as never);
    const erro = await cliente.iniciar("l", PEDIDO, sinal).catch((e) => e);
    expect(erro).toBeInstanceOf(ErroDoPortal);
    expect(erro.status).toBe(status);
    expect(erro.message).toMatch(padrao);
  });

  test("400, 409 e 422 mostram a mensagem do servidor, que já é para a pessoa", async () => {
    for (const status of [400, 409, 422]) {
      const cliente = criarClienteDoPortal((async () =>
        json({ erro: "A pasta não existe." }, status)) as never);
      const erro = await cliente.iniciar("l", PEDIDO, sinal).catch((e) => e);
      expect(erro.message).toBe("A pasta não existe.");
    }
  });

  test("429 guarda o tempo de espera e diz quanto", async () => {
    const cliente = criarClienteDoPortal((async () =>
      json({ erro: "x", tentarDeNovoEmMs: 600_000 }, 429)) as never);
    const erro = await cliente.iniciar("l", PEDIDO, sinal).catch((e) => e);
    expect(erro.status).toBe(429);
    expect(erro.tentarDeNovoEmMs).toBe(600_000);
    expect(erro.message).toMatch(/10 minutos/);
  });

  test("sem conexão: status 0 e mensagem de internet", async () => {
    const cliente = criarClienteDoPortal((async () => {
      throw new TypeError("Failed to fetch");
    }) as never);
    const erro = await cliente.iniciar("l", PEDIDO, sinal).catch((e) => e);
    expect(erro).toBeInstanceOf(ErroDoPortal);
    expect(erro.status).toBe(0);
    expect(erro.message).toMatch(/internet/i);
  });

  test("cancelamento passa como AbortError, sem virar ErroDoPortal", async () => {
    const cliente = criarClienteDoPortal((async () => {
      throw new DOMException("x", "AbortError");
    }) as never);
    const erro = await cliente.iniciar("l", PEDIDO, sinal).catch((e) => e);
    expect(erro.name).toBe("AbortError");
  });

  test("resposta 200 fora do formato é erro", async () => {
    const cliente = criarClienteDoPortal((async () =>
      json({ oi: 1 })) as never);
    await expect(cliente.iniciar("l", PEDIDO, sinal)).rejects.toBeInstanceOf(
      ErroDoPortal,
    );
    await expect(
      cliente.concluir("l", { token: "t", itemId: "i" }, sinal),
    ).rejects.toBeInstanceOf(ErroDoPortal);
  });

  describe("concluir tenta de novo (é idempotente)", () => {
    const dados = { token: "t", itemId: "i" };
    const ok = () => json({ envioId: "e1", nome: "a.jpg" });

    test.each([
      ["queda de rede", () => Promise.reject(new TypeError("x"))],
      ["5xx", () => Promise.resolve(json({}, 502))],
      ["429", () => Promise.resolve(json({ tentarDeNovoEmMs: 3000 }, 429))],
    ])("%s: tenta de novo e passa", async (_n, falha) => {
      const esperar = vi.fn(async () => {});
      const fetchFalso = vi
        .fn()
        .mockImplementationOnce(falha)
        .mockImplementationOnce(async () => ok());
      const cliente = criarClienteDoPortal(fetchFalso as never, esperar);
      expect(await cliente.concluir("l", dados, sinal)).toEqual({
        envioId: "e1",
        nome: "a.jpg",
      });
      expect(fetchFalso).toHaveBeenCalledTimes(2);
      expect(esperar).toHaveBeenCalledTimes(1);
    });

    test("desiste na terceira falha", async () => {
      const fetchFalso = vi.fn(async () => json({}, 503));
      const cliente = criarClienteDoPortal(fetchFalso as never, async () => {});
      await expect(cliente.concluir("l", dados, sinal)).rejects.toMatchObject({
        status: 503,
      });
      expect(fetchFalso).toHaveBeenCalledTimes(3);
    });

    test("não tenta de novo o que é definitivo", async () => {
      for (const status of [400, 401, 404, 409, 410, 422]) {
        const fetchFalso = vi.fn(async () => json({ erro: "x" }, status));
        const cliente = criarClienteDoPortal(
          fetchFalso as never,
          async () => {},
        );
        await expect(cliente.concluir("l", dados, sinal)).rejects.toMatchObject(
          { status },
        );
        expect(fetchFalso).toHaveBeenCalledTimes(1);
      }
    });

    test("cancelamento não tenta de novo", async () => {
      const fetchFalso = vi.fn(async () => {
        throw new DOMException("x", "AbortError");
      });
      const cliente = criarClienteDoPortal(fetchFalso as never, async () => {});
      await expect(cliente.concluir("l", dados, sinal)).rejects.toMatchObject({
        name: "AbortError",
      });
      expect(fetchFalso).toHaveBeenCalledTimes(1);
    });

    test("sem itemId, o corpo não leva o campo", async () => {
      const fetchFalso = vi.fn(async () => ok());
      const cliente = criarClienteDoPortal(fetchFalso as never);
      await cliente.concluir("l", { token: "t" }, sinal);
      const init = (
        fetchFalso.mock.calls[0] as unknown as [string, RequestInit]
      )[1];
      expect(JSON.parse(init.body as string)).toEqual({ token: "t" });
    });
  });

  describe("prazo do fetch", () => {
    /** Um fetch que nunca responde, mas respeita o sinal. */
    const pendurado = () =>
      vi.fn(
        (_url: unknown, init?: RequestInit) =>
          new Promise<Response>((_ok, falha) => {
            init?.signal?.addEventListener("abort", () =>
              falha(init.signal!.reason),
            );
          }),
      );

    test("iniciar: estourar o prazo vira erro transitório (status 0)", async () => {
      const cliente = criarClienteDoPortal(
        pendurado() as never,
        async () => {},
        20,
      );
      const erro = await cliente.iniciar("l", PEDIDO, sinal).catch((e) => e);
      expect(erro).toBeInstanceOf(ErroDoPortal);
      expect(erro.status).toBe(0);
    });

    test("concluir: estourar o prazo tenta de novo e passa", async () => {
      const f = pendurado();
      f.mockImplementationOnce(
        (_u: unknown, init?: RequestInit) =>
          new Promise<Response>((_ok, falha) => {
            init?.signal?.addEventListener("abort", () =>
              falha(init.signal!.reason),
            );
          }),
      );
      f.mockImplementationOnce(async () =>
        json({ envioId: "e1", nome: "a.jpg" }),
      );
      const cliente = criarClienteDoPortal(f as never, async () => {}, 20);
      const r = await cliente.concluir("l", { token: "t", itemId: "i" }, sinal);
      expect(r.envioId).toBe("e1");
      expect(f).toHaveBeenCalledTimes(2);
    });

    test("o cancelamento do usuário continua sendo AbortError, sem retry", async () => {
      const f = pendurado();
      const controle = new AbortController();
      const cliente = criarClienteDoPortal(f as never, async () => {}, 5000);
      const promessa = cliente.concluir(
        "l",
        { token: "t", itemId: "i" },
        controle.signal,
      );
      controle.abort();
      await expect(promessa).rejects.toMatchObject({ name: "AbortError" });
      expect(f).toHaveBeenCalledTimes(1);
    });

    test("o prazo padrão é de 30 s", async () => {
      expect(PRAZO_DO_PORTAL_MS).toBe(30_000);
    });
  });
});
