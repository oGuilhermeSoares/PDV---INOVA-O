import { describe, expect, test, vi } from "vitest";

import { ErroDoPortal } from "@/lib/envio-cliente/cliente-do-portal";
import {
  criarEnvioAoPortal,
  enviarArquivoAoPortal,
  type DependenciasDoEnvioCliente,
} from "@/lib/envio-cliente/enviar-arquivo";
import {
  ErroDeEnvio,
  SessaoExpirada,
} from "@/lib/envio-cliente/enviar-em-partes";
import type { Destino } from "@/lib/envio";

const DESTINO: Destino = { lojaId: "loja-1", momento: "depois" };
const arquivo = new File([new Uint8Array(100)], "Foto.JPG", {
  type: "image/jpeg",
});

function dependencias(
  extras: Partial<DependenciasDoEnvioCliente> = {},
): DependenciasDoEnvioCliente & {
  iniciar: ReturnType<typeof vi.fn>;
  concluir: ReturnType<typeof vi.fn>;
  fechar: ReturnType<typeof vi.fn>;
  enviarEmPartes: ReturnType<typeof vi.fn>;
} {
  let n = 0;
  const iniciar = vi.fn(async () => ({
    uploadUrl: `https://u/${++n}`,
    token: `t${n}`,
    nomeFinal: "Foto.jpg",
    tamanhoDaParte: 327680,
  }));
  const concluir = vi.fn(async () => ({ envioId: `e${n}`, nome: "Foto.jpg" }));
  const fechar = vi.fn(async () => ({ avisado: true, quantidade: 1 }));
  const enviarEmPartes = vi.fn(
    async (o: { aoProgredir: (f: number) => void }) => {
      o.aoProgredir(0.5);
      o.aoProgredir(1);
      return { itemId: "item-1" };
    },
  );
  return {
    cliente: { iniciar, concluir, fechar },
    enviarEmPartes,
    iniciar,
    concluir,
    fechar,
    ...extras,
  } as never;
}

const opcoes = () => ({
  aoProgredir: vi.fn(),
  sinal: new AbortController().signal,
});

describe("enviarArquivoAoPortal", () => {
  test("iniciar, partes e concluir, devolvendo o envioId", async () => {
    const d = dependencias();
    const o = opcoes();
    const id = await enviarArquivoAoPortal(arquivo, DESTINO, o, d);

    expect(id).toBe("e1");
    expect(d.iniciar).toHaveBeenCalledWith(
      "loja-1",
      { secao: "depois", nome: "Foto.JPG", tamanho: 100, tipo: "image/jpeg" },
      o.sinal,
    );
    expect(d.enviarEmPartes).toHaveBeenCalledWith(
      expect.objectContaining({
        uploadUrl: "https://u/1",
        arquivo,
        tamanhoDaParte: 327680,
        sinal: o.sinal,
      }),
    );
    expect(d.concluir).toHaveBeenCalledWith(
      "loja-1",
      { token: "t1", itemId: "item-1" },
      o.sinal,
    );
  });

  test("só chega a 100% depois do concluir", async () => {
    const d = dependencias();
    const o = opcoes();
    let progressoNoConcluir = 0;
    d.concluir.mockImplementation(async () => {
      progressoNoConcluir = Math.max(
        0,
        ...o.aoProgredir.mock.calls.map((c) => c[0] as number),
      );
      return { envioId: "e1", nome: "x" };
    });
    await enviarArquivoAoPortal(arquivo, DESTINO, o, d);
    expect(progressoNoConcluir).toBeLessThan(1);
    expect(o.aoProgredir).toHaveBeenLastCalledWith(1);
  });

  test("sessão expirada: recomeça uma vez com um novo iniciar", async () => {
    const d = dependencias();
    d.enviarEmPartes
      .mockRejectedValueOnce(new SessaoExpirada())
      .mockResolvedValueOnce({ itemId: "item-2" });

    const id = await enviarArquivoAoPortal(arquivo, DESTINO, opcoes(), d);

    expect(id).toBe("e2");
    expect(d.iniciar).toHaveBeenCalledTimes(2);
    expect(d.concluir).toHaveBeenCalledWith(
      "loja-1",
      { token: "t2", itemId: "item-2" },
      expect.anything(),
    );
  });

  test("sessão expirada duas vezes: desiste", async () => {
    const d = dependencias();
    d.enviarEmPartes.mockRejectedValue(new SessaoExpirada());
    await expect(
      enviarArquivoAoPortal(arquivo, DESTINO, opcoes(), d),
    ).rejects.toBeInstanceOf(SessaoExpirada);
    expect(d.iniciar).toHaveBeenCalledTimes(2);
    expect(d.concluir).not.toHaveBeenCalled();
  });

  test("outros erros sobem sem recomeçar", async () => {
    const d = dependencias();
    d.enviarEmPartes.mockRejectedValue(new ErroDeEnvio("caiu"));
    await expect(
      enviarArquivoAoPortal(arquivo, DESTINO, opcoes(), d),
    ).rejects.toBeInstanceOf(ErroDeEnvio);
    expect(d.iniciar).toHaveBeenCalledTimes(1);
  });

  test("erro do iniciar sobe e não manda nada", async () => {
    const d = dependencias();
    d.iniciar.mockRejectedValue(new ErroDoPortal("x", 401));
    await expect(
      enviarArquivoAoPortal(arquivo, DESTINO, opcoes(), d),
    ).rejects.toBeInstanceOf(ErroDoPortal);
    expect(d.enviarEmPartes).not.toHaveBeenCalled();
  });
});

describe("criarEnvioAoPortal", () => {
  test("enviar guarda o envioId por loja, e fechar manda os da loja e limpa", async () => {
    const d = dependencias();
    const { enviar, fechar } = criarEnvioAoPortal(d);

    await enviar(arquivo, DESTINO, opcoes());
    await enviar(arquivo, { lojaId: "loja-2", momento: "antes" }, opcoes());
    await fechar(DESTINO);

    expect(d.fechar).toHaveBeenCalledTimes(1);
    expect(d.fechar).toHaveBeenCalledWith("loja-1", ["e1"]);

    await fechar(DESTINO);
    expect(d.fechar).toHaveBeenCalledTimes(1); // nada novo para fechar
    await fechar({ lojaId: "loja-2", momento: "antes" });
    expect(d.fechar).toHaveBeenLastCalledWith("loja-2", ["e2"]);
  });

  test("falha do fechar nunca lança, e os ids ficam para a próxima", async () => {
    const d = dependencias();
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { enviar, fechar } = criarEnvioAoPortal(d);
    await enviar(arquivo, DESTINO, opcoes());

    d.fechar.mockRejectedValueOnce(new ErroDoPortal("segredo https://x", 502));
    await expect(fechar(DESTINO)).resolves.toBeUndefined();
    expect(JSON.stringify(aviso.mock.calls)).not.toContain("https://x");
    expect(aviso).toHaveBeenCalled();

    await fechar(DESTINO);
    expect(d.fechar).toHaveBeenCalledTimes(2);
    expect(d.fechar).toHaveBeenLastCalledWith("loja-1", ["e1"]);
    aviso.mockRestore();
  });

  test("enviar rejeita com um Error simples e frase em português", async () => {
    const casos: [Error, RegExp][] = [
      [new ErroDoPortal("Loja não encontrada.", 404), /Loja não encontrada/],
      [new ErroDeEnvio("x https://u"), /conexão caiu/],
      [new SessaoExpirada(), /expirou/],
      [new TypeError("Failed to fetch"), /Tente de novo/],
    ];
    for (const [causa, frase] of casos) {
      const d = dependencias();
      d.enviarEmPartes.mockRejectedValue(causa);
      const erro = await criarEnvioAoPortal(d)
        .enviar(arquivo, DESTINO, opcoes())
        .catch((e) => e);
      expect(erro.constructor).toBe(Error);
      expect(erro.name).toBe("Error");
      expect(erro.message).toMatch(frase);
      expect(erro.message).not.toContain("https://");
    }
  });

  test("cancelar mantém o AbortError", async () => {
    const d = dependencias();
    const controle = new AbortController();
    controle.abort();
    d.enviarEmPartes.mockRejectedValue(new DOMException("x", "AbortError"));
    const erro = await criarEnvioAoPortal(d)
      .enviar(arquivo, DESTINO, {
        aoProgredir: () => {},
        sinal: controle.signal,
      })
      .catch((e) => e);
    expect(erro.name).toBe("AbortError");
  });

  test("aviso que não saiu (avisado:false com arquivos) mantém os ids; o próximo fechar reenvia", async () => {
    const d = dependencias();
    const { enviar, fechar } = criarEnvioAoPortal(d);
    await enviar(arquivo, DESTINO, opcoes());

    d.fechar.mockResolvedValueOnce({ avisado: false, quantidade: 1 });
    await fechar(DESTINO);
    expect(d.fechar).toHaveBeenCalledTimes(1);

    await fechar(DESTINO);
    expect(d.fechar).toHaveBeenCalledTimes(2);
    expect(d.fechar).toHaveBeenLastCalledWith("loja-1", ["e1"]);

    await fechar(DESTINO); // avisado:true no segundo: agora limpou
    expect(d.fechar).toHaveBeenCalledTimes(2);
  });

  test("avisado:false com quantidade 0 (já avisado antes) limpa os ids", async () => {
    const d = dependencias();
    const { enviar, fechar } = criarEnvioAoPortal(d);
    await enviar(arquivo, DESTINO, opcoes());

    d.fechar.mockResolvedValueOnce({ avisado: false, quantidade: 0 });
    await fechar(DESTINO);
    await fechar(DESTINO);
    expect(d.fechar).toHaveBeenCalledTimes(1);
  });

  test("com aviso pendente, um bloco que falhou não impede o resto de esperar", async () => {
    const d = dependencias();
    let n = 0;
    d.concluir.mockImplementation(async () => ({
      envioId: `x${++n}`,
      nome: "a",
    }));
    const { enviar, fechar } = criarEnvioAoPortal(d);
    for (let i = 0; i < 60; i++) await enviar(arquivo, DESTINO, opcoes());

    d.fechar.mockResolvedValueOnce({ avisado: false, quantidade: 50 });
    await fechar(DESTINO);
    expect(d.fechar).toHaveBeenCalledTimes(1); // parou no primeiro bloco

    await fechar(DESTINO);
    expect(d.fechar.mock.calls.map((c) => (c[1] as string[]).length)).toEqual([
      50, 50, 10,
    ]);
  });

  test("fechar sem nada enviado não chama o portal", async () => {
    const d = dependencias();
    await criarEnvioAoPortal(d).fechar(DESTINO);
    expect(d.fechar).not.toHaveBeenCalled();
  });

  test("um envio que termina durante o fechar não é perdido", async () => {
    const d = dependencias();
    const { enviar, fechar } = criarEnvioAoPortal(d);
    await enviar(arquivo, DESTINO, opcoes());

    let solta!: () => void;
    d.fechar.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          solta = () => resolve({ avisado: true, quantidade: 1 });
        }),
    );
    const fechando = fechar(DESTINO);
    await enviar(arquivo, DESTINO, opcoes()); // chega enquanto fecha
    solta();
    await fechando;

    await fechar(DESTINO);
    expect(d.fechar).toHaveBeenLastCalledWith("loja-1", ["e2"]);
  });

  test("manda em blocos de 50 ids", async () => {
    const d = dependencias();
    let n = 0;
    d.concluir.mockImplementation(async () => ({
      envioId: `x${++n}`,
      nome: "a",
    }));
    const { enviar, fechar } = criarEnvioAoPortal(d);
    for (let i = 0; i < 120; i++) await enviar(arquivo, DESTINO, opcoes());
    await fechar(DESTINO);
    expect(d.fechar.mock.calls.map((c) => (c[1] as string[]).length)).toEqual([
      50, 50, 20,
    ]);
  });

  test("um envio que falha não deixa id para trás", async () => {
    const d = dependencias();
    d.enviarEmPartes.mockRejectedValueOnce(new ErroDeEnvio("caiu"));
    const { enviar, fechar } = criarEnvioAoPortal(d);
    await expect(enviar(arquivo, DESTINO, opcoes())).rejects.toThrow(
      /conexão caiu/,
    );
    await fechar(DESTINO);
    expect(d.fechar).not.toHaveBeenCalled();
  });
});
