import { describe, expect, test, vi } from "vitest";

import {
  ErroDeEnvio,
  ErroDeRede,
  MAXIMO_DE_TENTATIVAS,
  MULTIPLO_DA_PARTE,
  PRAZO_DA_CONSULTA_MS,
  PRAZO_DO_CANCELAMENTO_MS,
  SessaoExpirada,
  TAMANHO_DA_PARTE,
  enviarEmPartes,
  prazoDaParte,
  transporteXhr,
  type PedidoHttp,
  type RespostaHttp,
  type Transporte,
} from "@/lib/envio-cliente/enviar-em-partes";

type Esperar = (ms: number, sinal: AbortSignal) => Promise<void>;

const URL_DE_ENVIO =
  "https://upload.exemplo.sharepoint.com/sessao/abc?tempauth=T";
const PARTE = 3 * MULTIPLO_DA_PARTE; // 960 KiB: pequena para os testes
const TOTAL = 2 * PARTE + 100_000; // duas partes cheias e uma menor

type Falha =
  | "rede"
  | "recebeu-e-caiu"
  | { status: number; retryAfter?: string }
  | undefined;

type Registro = PedidoHttp & { bytes?: number };

function resposta(
  status: number,
  corpo: unknown = "",
  cabecalhos: Record<string, string> = {},
): RespostaHttp {
  return {
    status,
    corpo: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
    cabecalho: (n) => cabecalhos[n.toLowerCase()] ?? null,
  };
}

/** Um servidor de upload do Graph de mentira, com falhas combinadas. */
function criarServidor(
  total: number,
  falha: (pedido: Registro, n: number) => Falha = () => undefined,
  opcoes: { getFalha?: Falha } = {},
) {
  let esperado = 0;
  const pedidos: Registro[] = [];
  let numeroDoPut = 0;
  // Como o Graph de verdade: depois que o envio termina, a sessão some.
  let concluido = false;

  const transporte: Transporte = async (pedido) => {
    const registro: Registro = { ...pedido, bytes: pedido.corpo?.size };
    pedidos.push(registro);

    if (pedido.sinal.aborted) throw new DOMException("x", "AbortError");
    if (concluido) return resposta(404);

    if (pedido.metodo === "DELETE") return resposta(204);
    if (pedido.metodo === "GET") {
      const f = opcoes.getFalha;
      if (f === "rede") throw new ErroDeRede();
      if (f && typeof f === "object") return resposta(f.status);
      return resposta(200, {
        nextExpectedRanges: [`${esperado}-${total - 1}`],
      });
    }

    numeroDoPut++;
    const f = falha(registro, numeroDoPut);
    if (f === "rede") throw new ErroDeRede();
    if (f && f !== "recebeu-e-caiu") {
      return resposta(
        f.status,
        "",
        f.retryAfter ? { "retry-after": f.retryAfter } : {},
      );
    }

    const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(
      pedido.cabecalhos?.["Content-Range"] ?? "",
    );
    if (!m) return resposta(400);
    const [inicio, fim] = [Number(m[1]), Number(m[2])];
    if (inicio !== esperado) return resposta(416);
    esperado = fim + 1;
    if (esperado >= total) concluido = true;
    pedido.aoProgredirEnvio?.(pedido.corpo?.size ?? 0);
    if (f === "recebeu-e-caiu") throw new ErroDeRede();
    return esperado >= total
      ? resposta(201, { id: "item-9", name: "foto.jpg" })
      : resposta(202, { nextExpectedRanges: [`${esperado}-${total - 1}`] });
  };

  return {
    transporte,
    pedidos,
    puts: () => pedidos.filter((p) => p.metodo === "PUT"),
    gets: () => pedidos.filter((p) => p.metodo === "GET"),
    deletes: () => pedidos.filter((p) => p.metodo === "DELETE"),
  };
}

const arquivo = (tamanho: number) => new Blob([new Uint8Array(tamanho)]);
const semEspera = vi.fn<Esperar>(async () => {});

function enviar(
  servidor: ReturnType<typeof criarServidor>,
  extras: Partial<Parameters<typeof enviarEmPartes>[0]> = {},
  tamanho = TOTAL,
) {
  return enviarEmPartes({
    uploadUrl: URL_DE_ENVIO,
    arquivo: arquivo(tamanho),
    tamanhoDaParte: PARTE,
    sinal: new AbortController().signal,
    aoProgredir: () => {},
    transporte: servidor.transporte,
    esperar: semEspera,
    ...extras,
  });
}

describe("constantes", () => {
  test("a parte padrão é de 10 MiB e múltipla de 320 KiB", () => {
    expect(TAMANHO_DA_PARTE).toBe(10 * 1024 * 1024);
    expect(TAMANHO_DA_PARTE % MULTIPLO_DA_PARTE).toBe(0);
    expect(MAXIMO_DE_TENTATIVAS).toBe(3);
  });
});

describe("enviarEmPartes", () => {
  test("manda em partes múltiplas de 320 KiB, a última menor, com Content-Range e sem Authorization", async () => {
    const s = criarServidor(TOTAL);
    const r = await enviar(s);

    expect(r).toEqual({ itemId: "item-9" });
    const puts = s.puts();
    expect(puts.map((p) => p.cabecalhos?.["Content-Range"])).toEqual([
      `bytes 0-${PARTE - 1}/${TOTAL}`,
      `bytes ${PARTE}-${2 * PARTE - 1}/${TOTAL}`,
      `bytes ${2 * PARTE}-${TOTAL - 1}/${TOTAL}`,
    ]);
    expect(puts.map((p) => p.bytes)).toEqual([PARTE, PARTE, 100_000]);
    expect(PARTE % MULTIPLO_DA_PARTE).toBe(0);
    for (const p of s.pedidos) {
      const nomes = Object.keys(p.cabecalhos ?? {}).map((n) => n.toLowerCase());
      expect(nomes).not.toContain("authorization");
      expect(p.url).toBe(URL_DE_ENVIO);
    }
  });

  test("um arquivo menor que a parte vai em um PUT só", async () => {
    const s = criarServidor(5000);
    await enviar(s, {}, 5000);
    expect(s.puts().map((p) => p.cabecalhos?.["Content-Range"])).toEqual([
      "bytes 0-4999/5000",
    ]);
  });

  test("o progresso só sobe, soma o que está em andamento e termina em 1", async () => {
    const s = criarServidor(TOTAL);
    const base = s.transporte;
    // Cada PUT avisa a metade e depois o todo; o primeiro PUT da parte 2 cai
    // no meio, e o reenvio recomeça do zero (o bruto volta atrás).
    let quedas = 0;
    const transporte: Transporte = async (p) => {
      if (p.metodo === "PUT") {
        p.aoProgredirEnvio?.(Math.floor((p.corpo?.size ?? 0) / 2));
        if (
          p.cabecalhos?.["Content-Range"].startsWith(`bytes ${PARTE}-`) &&
          quedas++ === 0
        ) {
          throw new ErroDeRede();
        }
      }
      return base(p);
    };
    const fracoes: number[] = [];
    await enviar(s, { transporte, aoProgredir: (f) => fracoes.push(f) });

    for (let i = 1; i < fracoes.length; i++) {
      expect(fracoes[i]).toBeGreaterThanOrEqual(fracoes[i - 1]);
    }
    expect(fracoes.at(-1)).toBe(1);
    expect(fracoes.every((f) => f >= 0 && f <= 1)).toBe(true);
    // Em andamento conta: depois de metade da parte 1, já passou de 0.
    expect(fracoes.some((f) => f > 0 && f < PARTE / TOTAL)).toBe(true);
  });

  test("queda de rede: consulta o nextExpectedRanges e reenvia a parte que o servidor não recebeu", async () => {
    const s = criarServidor(TOTAL, (_p, n) => (n === 2 ? "rede" : undefined));
    await enviar(s);

    expect(s.puts()).toHaveLength(4); // 1, 2 (caiu), 2 de novo, 3
    expect(s.gets()).toHaveLength(1);
    expect(s.puts()[2].cabecalhos?.["Content-Range"]).toBe(
      s.puts()[1].cabecalhos?.["Content-Range"],
    );
  });

  test("queda depois do servidor receber a parte: retoma sem reenviar", async () => {
    const s = criarServidor(TOTAL, (_p, n) =>
      n === 2 ? "recebeu-e-caiu" : undefined,
    );
    const r = await enviar(s);

    expect(r.itemId).toBe("item-9");
    expect(s.puts()).toHaveLength(3); // a parte 2 não foi reenviada
    expect(s.puts()[2].cabecalhos?.["Content-Range"]).toBe(
      `bytes ${2 * PARTE}-${TOTAL - 1}/${TOTAL}`,
    );
  });

  test("se o GET também falha, reenvia a mesma parte", async () => {
    const s = criarServidor(TOTAL, (_p, n) => (n === 1 ? "rede" : undefined), {
      getFalha: "rede",
    });
    await enviar(s);
    expect(s.puts()[1].cabecalhos?.["Content-Range"]).toBe(
      s.puts()[0].cabecalhos?.["Content-Range"],
    );
  });

  test("5xx com Retry-After: espera o que o servidor pediu e tenta de novo", async () => {
    const esperar = vi.fn<Esperar>(async () => {});
    const s = criarServidor(TOTAL, (_p, n) =>
      n === 1 ? { status: 503, retryAfter: "2" } : undefined,
    );
    await enviar(s, { esperar });
    expect(esperar).toHaveBeenCalledWith(2000, expect.anything());
    expect(s.puts()).toHaveLength(4);
  });

  test("sem Retry-After, o backoff cresce a cada tentativa", async () => {
    const esperar = vi.fn<Esperar>(async () => {});
    const s = criarServidor(TOTAL, (_p, n) =>
      n <= 2 ? { status: 500 } : undefined,
    );
    await enviar(s, { esperar });
    const [a, b] = esperar.mock.calls.map((c) => c[0] as number);
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
  });

  test("esgotar as tentativas da parte rejeita", async () => {
    const s = criarServidor(TOTAL, () => "rede");
    await expect(enviar(s)).rejects.toBeInstanceOf(ErroDeEnvio);
    expect(s.puts()).toHaveLength(MAXIMO_DE_TENTATIVAS);
  });

  test("o contador de tentativas volta a zero quando a parte passa", async () => {
    // Falha uma vez em cada parte: nenhuma passa de 2 tentativas.
    const vistas = new Set<string>();
    const s = criarServidor(TOTAL, (p) => {
      const faixa = p.cabecalhos?.["Content-Range"] ?? "";
      if (vistas.has(faixa)) return undefined;
      vistas.add(faixa);
      return { status: 502 };
    });
    await expect(enviar(s)).resolves.toEqual({ itemId: "item-9" });
  });

  test("404 no PUT: sessão expirada", async () => {
    const s = criarServidor(TOTAL, () => ({ status: 404 }));
    await expect(enviar(s)).rejects.toBeInstanceOf(SessaoExpirada);
    expect(s.puts()).toHaveLength(1);
  });

  test("410 no GET de retomada: sessão expirada", async () => {
    const s = criarServidor(TOTAL, (_p, n) => (n === 1 ? "rede" : undefined), {
      getFalha: { status: 410 },
    });
    await expect(enviar(s)).rejects.toBeInstanceOf(SessaoExpirada);
  });

  test("4xx definitivo não tenta de novo", async () => {
    const s = criarServidor(TOTAL, () => ({ status: 400 }));
    await expect(enviar(s)).rejects.toBeInstanceOf(ErroDeEnvio);
    expect(s.puts()).toHaveLength(1);
  });

  test("a última resposta sem o id do item é erro", async () => {
    const s = criarServidor(10);
    const transporte: Transporte = async (p) => {
      const r = await s.transporte(p);
      return p.metodo === "PUT" ? { ...r, corpo: "{}" } : r;
    };
    await expect(enviar(s, { transporte }, 10)).rejects.toBeInstanceOf(
      ErroDeEnvio,
    );
  });

  test("cancelar aborta o envio em andamento e tenta apagar a sessão", async () => {
    const controle = new AbortController();
    const s = criarServidor(TOTAL);
    const base = s.transporte;
    let abortouNoPut = false;
    const transporte: Transporte = (p) => {
      if (p.metodo === "PUT") {
        return new Promise((_ok, falha) => {
          p.sinal.addEventListener("abort", () => {
            abortouNoPut = true;
            falha(new DOMException("x", "AbortError"));
          });
          controle.abort();
        });
      }
      return base(p);
    };

    await expect(
      enviar(s, { transporte, sinal: controle.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });

    expect(abortouNoPut).toBe(true);
    expect(s.deletes()).toHaveLength(1);
    expect(s.deletes()[0].url).toBe(URL_DE_ENVIO);
  });

  test("falha no DELETE do cancelamento não muda o resultado", async () => {
    const controle = new AbortController();
    const transporte: Transporte = async (p) => {
      if (p.metodo === "DELETE") throw new ErroDeRede();
      controle.abort();
      throw new DOMException("x", "AbortError");
    };
    await expect(
      enviar(criarServidor(TOTAL), { transporte, sinal: controle.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
  });

  test("já abortado antes de começar: não manda nada", async () => {
    const controle = new AbortController();
    controle.abort();
    const s = criarServidor(TOTAL);
    await expect(enviar(s, { sinal: controle.signal })).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(s.puts()).toHaveLength(0);
  });

  test("cada PUT tem um prazo proporcional ao tamanho, com mínimo; GET e DELETE têm o seu", async () => {
    expect(prazoDaParte(1)).toBe(60_000);
    expect(prazoDaParte(TAMANHO_DA_PARTE)).toBe(
      Math.ceil((TAMANHO_DA_PARTE / 50_000) * 1000),
    );
    expect(prazoDaParte(TAMANHO_DA_PARTE)).toBeGreaterThan(200_000);
    const s = criarServidor(TOTAL, (_p, n) => (n === 1 ? "rede" : undefined));
    await enviar(s);
    expect(s.puts().every((p) => (p.prazoMs ?? 0) >= 60_000)).toBe(true);
    expect(s.gets()[0].prazoMs).toBe(PRAZO_DA_CONSULTA_MS);
  });

  test("o cancelamento não espera o DELETE: a tela não trava", async () => {
    const controle = new AbortController();
    let prazoDoDelete: number | undefined;
    const transporte: Transporte = (p) => {
      if (p.metodo === "DELETE") {
        prazoDoDelete = p.prazoMs;
        return new Promise(() => {}); // nunca responde
      }
      controle.abort();
      return Promise.reject(new DOMException("x", "AbortError"));
    };
    const s = criarServidor(TOTAL);
    await expect(
      enviar(s, { transporte, sinal: controle.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(prazoDoDelete).toBe(PRAZO_DO_CANCELAMENTO_MS);
  });

  test("a última parte aceita mas sem resposta: a sessão some e devolve itemId nulo para o portal procurar", async () => {
    const s = criarServidor(TOTAL, (_p, n) =>
      n === 3 ? "recebeu-e-caiu" : undefined,
    );
    const r = await enviar(s);
    expect(r).toEqual({ itemId: null });
    expect(s.puts()).toHaveLength(3);
    expect(s.gets()).toHaveLength(1);
  });

  test("sessão que some antes da última parte continua sendo sessão expirada", async () => {
    const s = criarServidor(TOTAL, (_p, n) => (n === 2 ? "rede" : undefined), {
      getFalha: { status: 404 },
    });
    await expect(enviar(s)).rejects.toBeInstanceOf(SessaoExpirada);
  });

  test("arquivo de 0 B: erro, sem NaN no progresso", async () => {
    const s = criarServidor(0);
    const fracoes: number[] = [];
    await expect(
      enviar(s, { aoProgredir: (f) => fracoes.push(f) }, 0),
    ).rejects.toBeInstanceOf(ErroDeEnvio);
    expect(fracoes.every(Number.isFinite)).toBe(true);
    expect(s.pedidos).toHaveLength(0);
  });

  test.each([
    "http://upload.exemplo.sharepoint.com/x",
    "https://evil.exemplo.com/x",
    "https://sharepoint.com.evil.com/x",
    "https://u:p@upload.exemplo.sharepoint.com/x",
    "nao-e-url",
  ])(
    "não manda nada para um endereço que não é https do SharePoint: %s",
    async (url) => {
      const s = criarServidor(TOTAL);
      await expect(enviar(s, { uploadUrl: url })).rejects.toBeInstanceOf(
        ErroDeEnvio,
      );
      expect(s.pedidos).toHaveLength(0);
    },
  );

  test("a uploadUrl nunca vai para o log", async () => {
    const espioes = [
      vi.spyOn(console, "log"),
      vi.spyOn(console, "warn"),
      vi.spyOn(console, "error"),
    ];
    const s = criarServidor(TOTAL, (_p, n) => (n === 1 ? "rede" : undefined));
    await enviar(s);
    for (const e of espioes) {
      expect(JSON.stringify(e.mock.calls)).not.toContain("tempauth");
      e.mockRestore();
    }
  });
});

describe("transporteXhr", () => {
  class XhrFalso {
    static ultimo: XhrFalso;
    metodo = "";
    url = "";
    cabecalhos: Record<string, string> = {};
    enviado: unknown;
    abortado = false;
    status = 0;
    timeout = 0;
    withCredentials = false;
    responseText = "";
    upload = new EventTarget();
    private ouvintes = new Map<string, () => void>();
    constructor() {
      XhrFalso.ultimo = this;
    }
    open(m: string, u: string) {
      this.metodo = m;
      this.url = u;
    }
    setRequestHeader(n: string, v: string) {
      this.cabecalhos[n] = v;
    }
    addEventListener(tipo: string, f: () => void) {
      this.ouvintes.set(tipo, f);
    }
    getResponseHeader(n: string) {
      return n.toLowerCase() === "retry-after" ? "7" : null;
    }
    send(corpo?: unknown) {
      this.enviado = corpo;
    }
    abort() {
      this.abortado = true;
      this.ouvintes.get("abort")?.();
    }
    emitir(tipo: string) {
      this.ouvintes.get(tipo)?.();
    }
  }

  test("faz o pedido, relata o progresso e devolve status, corpo e cabeçalhos", async () => {
    vi.stubGlobal("XMLHttpRequest", XhrFalso);
    try {
      const progresso: number[] = [];
      const corpo = new Blob(["abc"]);
      const promessa = transporteXhr({
        metodo: "PUT",
        url: URL_DE_ENVIO,
        cabecalhos: { "Content-Range": "bytes 0-2/3" },
        corpo,
        aoProgredirEnvio: (b) => progresso.push(b),
        sinal: new AbortController().signal,
      });
      const xhr = XhrFalso.ultimo;
      expect(xhr.metodo).toBe("PUT");
      expect(xhr.url).toBe(URL_DE_ENVIO);
      expect(xhr.cabecalhos).toEqual({ "Content-Range": "bytes 0-2/3" });
      expect(xhr.enviado).toBe(corpo);

      const evento = new Event("progress") as Event & { loaded: number };
      Object.assign(evento, { loaded: 2, lengthComputable: true });
      xhr.upload.dispatchEvent(evento);
      xhr.status = 201;
      xhr.responseText = '{"id":"x"}';
      xhr.emitir("load");

      const r = await promessa;
      expect(progresso).toEqual([2]);
      expect(r.status).toBe(201);
      expect(r.corpo).toBe('{"id":"x"}');
      expect(r.cabecalho("Retry-After")).toBe("7");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test("não manda Authorization nem credenciais (a uploadUrl já autoriza)", async () => {
    vi.stubGlobal("XMLHttpRequest", XhrFalso);
    try {
      void transporteXhr({
        metodo: "PUT",
        url: URL_DE_ENVIO,
        cabecalhos: { "Content-Range": "bytes 0-0/1" },
        corpo: new Blob(["a"]),
        sinal: new AbortController().signal,
      });
      const xhr = XhrFalso.ultimo;
      expect(xhr.withCredentials).toBe(false);
      expect(
        Object.keys(xhr.cabecalhos).map((n) => n.toLowerCase()),
      ).not.toContain("authorization");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test("o prazo vira o timeout do XHR, e estourar vira ErroDeRede", async () => {
    vi.stubGlobal("XMLHttpRequest", XhrFalso);
    try {
      const promessa = transporteXhr({
        metodo: "PUT",
        url: URL_DE_ENVIO,
        corpo: new Blob(["a"]),
        prazoMs: 61_000,
        sinal: new AbortController().signal,
      });
      expect(XhrFalso.ultimo.timeout).toBe(61_000);
      XhrFalso.ultimo.emitir("timeout");
      await expect(promessa).rejects.toBeInstanceOf(ErroDeRede);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test("erro de rede vira ErroDeRede e abortar chama xhr.abort()", async () => {
    vi.stubGlobal("XMLHttpRequest", XhrFalso);
    try {
      const falha = transporteXhr({
        metodo: "GET",
        url: URL_DE_ENVIO,
        sinal: new AbortController().signal,
      });
      XhrFalso.ultimo.emitir("error");
      await expect(falha).rejects.toBeInstanceOf(ErroDeRede);

      const controle = new AbortController();
      const abortado = transporteXhr({
        metodo: "PUT",
        url: URL_DE_ENVIO,
        corpo: new Blob(["a"]),
        sinal: controle.signal,
      });
      controle.abort();
      await expect(abortado).rejects.toMatchObject({ name: "AbortError" });
      expect(XhrFalso.ultimo.abortado).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
