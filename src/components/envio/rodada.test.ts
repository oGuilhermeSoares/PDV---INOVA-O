import { describe, expect, test, vi } from "vitest";

import {
  ENVIOS_SIMULTANEOS,
  mensagemDoErro,
  rodadaDeEnvio,
} from "@/components/envio/rodada";
import {
  MENSAGEM_DE_FALHA,
  filaDeEnvio,
  type AcaoDaFila,
  type ArquivoNaFila,
  type Destino,
  type EnviarArquivo,
} from "@/lib/envio";

const DESTINO: Destino = { lojaId: "jumalti", momento: "antes" };

/** Um envio que o teste solta na mão: `resolver(id)` ou `rejeitar(id, erro)`. */
function envioControlado() {
  const pendentes = new Map<
    string,
    { resolver: () => void; rejeitar: (erro: unknown) => void }
  >();
  let aoMesmoTempo = 0;
  let pico = 0;
  const enviar: EnviarArquivo = (arquivo, _destino, { sinal }) =>
    new Promise<void>((resolver, rejeitar) => {
      aoMesmoTempo++;
      pico = Math.max(pico, aoMesmoTempo);
      const fim = () => aoMesmoTempo--;
      pendentes.set(arquivo.name, {
        resolver: () => (fim(), resolver()),
        rejeitar: (erro) => (fim(), rejeitar(erro)),
      });
      sinal.addEventListener("abort", () => {
        fim();
        rejeitar(new DOMException("parado", "AbortError"));
      });
    });
  return {
    enviar,
    pendentes,
    pico: () => pico,
    rodando: () => [...pendentes.keys()],
  };
}

const esperar = () => new Promise((r) => setTimeout(r, 0));

function cenario(n: number) {
  const ids = Array.from({ length: n }, (_, i) => `f${i}`);
  let fila: ArquivoNaFila[] = ids.map((id) => ({
    id,
    chave: id,
    nome: `${id}.jpg`,
    tamanho: 1000,
    situacao: "pronto",
  }));
  const despachar = (acao: AcaoDaFila) => {
    fila = filaDeEnvio(fila, acao);
  };
  const arquivos = new Map(ids.map((id) => [id, new File(["x"], id)]));
  return {
    ids,
    despachar,
    arquivoDe: (id: string) => arquivos.get(id),
    fila: () => fila,
  };
}

/** Solta todos os pendentes, em ordem, até a rodada acabar. */
async function soltarTudo(
  envio: ReturnType<typeof envioControlado>,
  falhar: string[] = [],
) {
  for (let volta = 0; volta < 50; volta++) {
    await esperar();
    const atuais = [...envio.pendentes.entries()];
    if (atuais.length === 0) return;
    for (const [nome, { resolver, rejeitar }] of atuais) {
      envio.pendentes.delete(nome);
      if (falhar.includes(nome)) rejeitar(new Error(`Falhou ${nome}`));
      else resolver();
    }
  }
}

describe("rodadaDeEnvio", () => {
  test("envia no máximo três de cada vez, na ordem da escolha", async () => {
    expect(ENVIOS_SIMULTANEOS).toBe(3);
    const envio = envioControlado();
    const c = cenario(7);
    const rodada = rodadaDeEnvio({
      ...c,
      enviar: envio.enviar,
      destino: DESTINO,
      sinal: new AbortController().signal,
      aoFalhar: () => {},
    });

    await esperar();
    expect(envio.rodando()).toEqual(["f0", "f1", "f2"]);
    expect(c.fila().filter((a) => a.situacao === "enviando")).toHaveLength(3);
    expect(c.fila().filter((a) => a.situacao === "pronto")).toHaveLength(4);

    // Um termina, o próximo da fila entra no lugar.
    envio.pendentes.get("f1")!.resolver();
    envio.pendentes.delete("f1");
    await esperar();
    expect(envio.rodando()).toEqual(["f0", "f2", "f3"]);

    await soltarTudo(envio);
    expect(await rodada).toEqual({ enviados: 7, falhas: 0, parou: false });
    expect(envio.pico()).toBe(3);
    expect(c.fila().every((a) => a.situacao === "enviado")).toBe(true);
  });

  test("cada barra anda por conta própria", async () => {
    const c = cenario(2);
    const enviar: EnviarArquivo = async (arquivo, _d, { aoProgredir }) => {
      aoProgredir(arquivo.name === "f0" ? 0.25 : 0.75);
      await new Promise(() => {});
    };
    void rodadaDeEnvio({
      ...c,
      enviar,
      destino: DESTINO,
      sinal: new AbortController().signal,
      aoFalhar: () => {},
    });
    await esperar();
    expect(
      c.fila().map((a) => (a.situacao === "enviando" ? a.progresso : null)),
    ).toEqual([0.25, 0.75]);
  });

  test("fecha o lote uma vez no fim, com o destino", async () => {
    const envio = envioControlado();
    const fechar = vi.fn(async () => {});
    const rodada = rodadaDeEnvio({
      ...cenario(5),
      enviar: envio.enviar,
      fechar,
      destino: DESTINO,
      sinal: new AbortController().signal,
      aoFalhar: () => {},
    });
    await esperar();
    expect(fechar).not.toHaveBeenCalled();
    await soltarTudo(envio);
    await rodada;
    expect(fechar).toHaveBeenCalledTimes(1);
    expect(fechar).toHaveBeenCalledWith(DESTINO);
  });

  test("falha de um não para os outros, e leva a mensagem do erro", async () => {
    const envio = envioControlado();
    const aoFalhar = vi.fn();
    const fechar = vi.fn(async () => {});
    const c = cenario(4);
    const rodada = rodadaDeEnvio({
      ...c,
      enviar: envio.enviar,
      fechar,
      destino: DESTINO,
      sinal: new AbortController().signal,
      aoFalhar,
    });
    await soltarTudo(envio, ["f1"]);
    expect(await rodada).toEqual({ enviados: 3, falhas: 1, parou: false });
    expect(aoFalhar).toHaveBeenCalledExactlyOnceWith("f1", "Falhou f1");
    expect(c.fila().map((a) => a.situacao)).toEqual([
      "enviado",
      "falhou",
      "enviado",
      "enviado",
    ]);
    expect(fechar).toHaveBeenCalledTimes(1);
  });

  test("o Tentar de novo é outra rodada: manda só o que falhou e fecha de novo", async () => {
    const envio = envioControlado();
    const fechar = vi.fn(async () => {});
    const c = cenario(3);
    const base = {
      arquivoDe: c.arquivoDe,
      despachar: c.despachar,
      enviar: envio.enviar,
      fechar,
      destino: DESTINO,
      aoFalhar: () => {},
    };
    const primeira = rodadaDeEnvio({
      ...base,
      ids: c.ids,
      sinal: new AbortController().signal,
    });
    await soltarTudo(envio, ["f2"]);
    await primeira;

    c.despachar({ tipo: "recomecou" });
    const segunda = rodadaDeEnvio({
      ...base,
      ids: ["f2"],
      sinal: new AbortController().signal,
    });
    await esperar();
    expect(envio.rodando()).toEqual(["f2"]);
    await soltarTudo(envio);
    expect(await segunda).toEqual({ enviados: 1, falhas: 0, parou: false });
    expect(fechar).toHaveBeenCalledTimes(2);
    expect(c.fila().every((a) => a.situacao === "enviado")).toBe(true);
  });

  test("sem nenhum enviado, não fecha", async () => {
    const envio = envioControlado();
    const fechar = vi.fn(async () => {});
    const rodada = rodadaDeEnvio({
      ...cenario(2),
      enviar: envio.enviar,
      fechar,
      destino: DESTINO,
      sinal: new AbortController().signal,
      aoFalhar: () => {},
    });
    await soltarTudo(envio, ["f0", "f1"]);
    expect(await rodada).toEqual({ enviados: 0, falhas: 2, parou: false });
    expect(fechar).not.toHaveBeenCalled();
  });

  test("falha do fechar não vira falha de arquivo", async () => {
    const envio = envioControlado();
    const aoFalhar = vi.fn();
    const c = cenario(2);
    const rodada = rodadaDeEnvio({
      ...c,
      enviar: envio.enviar,
      fechar: async () => {
        throw new Error("portal fora");
      },
      destino: DESTINO,
      sinal: new AbortController().signal,
      aoFalhar,
    });
    await soltarTudo(envio);
    expect(await rodada).toEqual({ enviados: 2, falhas: 0, parou: false });
    expect(aoFalhar).not.toHaveBeenCalled();
    expect(c.fila().every((a) => a.situacao === "enviado")).toBe(true);
  });

  test("ao sair, ninguém novo começa e os que subiam voltam à fila", async () => {
    const envio = envioControlado();
    const controlador = new AbortController();
    const aoFalhar = vi.fn();
    const c = cenario(5);
    const rodada = rodadaDeEnvio({
      ...c,
      enviar: envio.enviar,
      destino: DESTINO,
      sinal: controlador.signal,
      aoFalhar,
    });
    await esperar();
    envio.pendentes.get("f0")!.resolver();
    envio.pendentes.delete("f0");
    await esperar();
    controlador.abort();

    expect(await rodada).toEqual({ enviados: 1, falhas: 0, parou: true });
    expect(aoFalhar).not.toHaveBeenCalled();
    expect(c.fila().map((a) => a.situacao)).toEqual([
      "enviado",
      "pronto",
      "pronto",
      "pronto",
      "pronto",
    ]);
  });
});

describe("mensagemDoErro", () => {
  test("a frase do Error vai para a tela", () => {
    expect(mensagemDoErro(new Error("  A sessão de envio expirou.  "))).toBe(
      "A sessão de envio expirou.",
    );
  });

  test("erro do navegador, sem texto ou que nem é Error vira a padrão", () => {
    expect(mensagemDoErro(new TypeError("Failed to fetch"))).toBe(
      MENSAGEM_DE_FALHA,
    );
    expect(mensagemDoErro(new DOMException("x", "NetworkError"))).toBe(
      MENSAGEM_DE_FALHA,
    );
    expect(mensagemDoErro(new Error(""))).toBe(MENSAGEM_DE_FALHA);
    expect(mensagemDoErro("falhou")).toBe(MENSAGEM_DE_FALHA);
  });
});
