import { createHash } from "node:crypto";

import { describe, expect, test, vi } from "vitest";

import {
  ErroDoPortal,
  type ClienteDoPortal,
} from "@/lib/envio-cliente/cliente-do-portal";
import {
  criarEnvioAoPortal,
  enviarArquivoAoPortal,
} from "@/lib/envio-cliente/enviar-arquivo";
import {
  ErroDeRede,
  enviarEmPartes,
  type Transporte,
} from "@/lib/envio-cliente/enviar-em-partes";
import { rodadaDeEnvio } from "@/components/envio/rodada";
import type { AcaoDaFila, Destino } from "@/lib/envio";
import { concluirArquivo } from "@/lib/envios/concluir-arquivo";
import { fecharLote } from "@/lib/envios/fechar-lote";
import { iniciarEnvio } from "@/lib/envios/iniciar-envio";
import {
  BYTES_DE_JPEG,
  criarCenarioDoEnvio,
  criarGraphDeUploadEmMemoria,
} from "@/testes/envios-em-memoria";

// O envio inteiro: o cliente de verdade, os casos de uso do servidor e o
// Graph em memória, que responde 404 à sessão depois de terminada.

const DESTINO: Destino = { lojaId: "loja-1", momento: "depois" };
const req = new Request("https://portal.exemplo.com.br/x", { method: "POST" });
const arquivo = () =>
  new File([BYTES_DE_JPEG], "foto.jpg", { type: "image/jpeg" });
const opcoes = () => ({
  aoProgredir: vi.fn(),
  sinal: new AbortController().signal,
});

function montar(transporteDe?: (graph: Transporte) => Transporte) {
  const c = criarCenarioDoEnvio();
  const graph = criarGraphDeUploadEmMemoria(c.armazenamento);
  const concluirDados: { token: string; itemId?: string }[] = [];

  const cliente: ClienteDoPortal = {
    async iniciar(lojaId, pedido) {
      const r = await iniciarEnvio(c.deps, req, lojaId, pedido);
      if (r.tipo !== "ok") throw new ErroDoPortal("falhou", 400);
      return {
        uploadUrl: r.uploadUrl,
        token: r.token,
        nomeFinal: r.nomeFinal,
        tamanhoDaParte: r.tamanhoDaParte,
      };
    },
    async concluir(lojaId, dados) {
      concluirDados.push(dados);
      const r = await concluirArquivo(c.deps, req, lojaId, dados);
      if (r.tipo === "ok") return { envioId: r.envioId, nome: r.nome };
      if (r.tipo === "nao-confirmado") throw new ErroDoPortal(r.mensagem, 409);
      throw new ErroDoPortal(`falhou: ${r.tipo}`, 400);
    },
    async fechar(lojaId, envioIds) {
      const r = await fecharLote(c.deps, req, lojaId, { envioIds });
      if (r.tipo !== "ok") throw new ErroDoPortal("falhou", 400);
      return { avisado: r.avisado, quantidade: r.quantidade };
    },
  };

  const transporte = transporteDe
    ? transporteDe(graph.transporte)
    : graph.transporte;
  const deps = {
    cliente,
    enviarEmPartes: (o: Parameters<typeof enviarEmPartes>[0]) =>
      enviarEmPartes({ ...o, transporte, esperar: async () => {} }),
  };
  return { c, graph, deps, concluirDados };
}

describe("o envio inteiro, do cliente ao servidor", () => {
  test("caminho feliz: um item, registrado, com o itemId do Graph", async () => {
    const { c, deps, concluirDados } = montar();
    const envioId = await enviarArquivoAoPortal(
      arquivo(),
      DESTINO,
      opcoes(),
      deps,
    );
    expect(envioId).toBe("envio-1");
    expect(concluirDados[0].itemId).toMatch(/^item-/);
    expect(c.repositorio.registros).toHaveLength(1);
  });

  test("última parte aceita e resposta perdida: não recomeça, conclui sem itemId e não duplica", async () => {
    const { c, graph, deps, concluirDados } = montar();
    graph.perderRespostaDaUltimaParte = true;

    const envioId = await enviarArquivoAoPortal(
      arquivo(),
      DESTINO,
      opcoes(),
      deps,
    );

    expect(envioId).toBe("envio-1");
    expect(concluirDados).toHaveLength(1);
    expect(concluirDados[0].itemId).toBeUndefined();
    expect(c.armazenamento.pedidosDeSessao).toHaveLength(1); // sem novo iniciar
    expect(c.armazenamento.itens.size).toBe(1); // sem cópia renomeada
    expect(c.repositorio.registros).toHaveLength(1);
    expect(c.repositorio.registros[0].nome).toBe("foto.jpg");
  });

  test("a sessão sumiu e o arquivo não está na pasta: mensagem clara para conferir", async () => {
    // O Graph "perde" tudo: a última parte cai e a sessão responde 404.
    const { c, deps } = montar(() => async (pedido) => {
      if (pedido.metodo === "PUT") throw new ErroDeRede();
      return {
        status: 404,
        corpo: "",
        cabecalho: () => null,
      };
    });
    const { enviar } = criarEnvioAoPortal(deps);

    const erro = await enviar(arquivo(), DESTINO, opcoes()).catch((e) => e);

    expect(erro.constructor).toBe(Error);
    expect(erro.message).toBe(
      "Não deu para confirmar se o arquivo chegou. Confira na pasta antes de enviar de novo.",
    );
    expect(c.armazenamento.itens.size).toBe(0);
    expect(c.armazenamento.apagados).toEqual([]);
  });

  test("duas fotos iguais, resposta perdida na segunda: acha só a nova, sem confundir com a primeira", async () => {
    const um = montar();
    await enviarArquivoAoPortal(arquivo(), DESTINO, opcoes(), um.deps);
    um.graph.perderRespostaDaUltimaParte = true;

    const envioId = await enviarArquivoAoPortal(
      arquivo(),
      DESTINO,
      opcoes(),
      um.deps,
    );

    expect(envioId).toBe("envio-2");
    expect(um.c.repositorio.registros.map((r) => r.nome)).toEqual([
      "foto.jpg",
      "foto 1.jpg",
    ]);
    expect(um.c.armazenamento.itens.size).toBe(2);
  });

  test("o conteúdo que chega ao Graph é idêntico ao enviado, com queda no meio", async () => {
    // ~25 MiB: três partes de 10 MiB, 10 MiB e 5 MiB.
    const tamanho = 25 * 1024 * 1024;
    const bytes = new Uint8Array(tamanho);
    bytes.set(BYTES_DE_JPEG);
    for (let i = BYTES_DE_JPEG.length; i < tamanho; i++) {
      bytes[i] = (i * 2654435761) >>> 24;
    }
    const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

    let puts = 0;
    const { c, deps } = montar((graph) => async (pedido) => {
      if (pedido.metodo === "PUT" && ++puts === 2) throw new ErroDeRede();
      return graph(pedido);
    });
    const fracoes: number[] = [];

    const envioId = await enviarArquivoAoPortal(
      new File([bytes], "grande.jpg", { type: "image/jpeg" }),
      DESTINO,
      {
        aoProgredir: (f) => fracoes.push(f),
        sinal: new AbortController().signal,
      },
      deps,
    );

    expect(envioId).toBe("envio-1");
    expect(puts).toBe(4); // 3 partes + o reenvio da 2ª
    const [item] = [...c.armazenamento.itens.values()];
    expect(item.tamanho).toBe(tamanho);
    expect(sha(item.conteudo)).toBe(sha(bytes));
    for (let i = 1; i < fracoes.length; i++) {
      expect(fracoes[i]).toBeGreaterThanOrEqual(fracoes[i - 1]);
    }
    expect(fracoes.at(-1)).toBe(1);
  }, 30_000);

  test("11 arquivos pela rodada de 3, cada um na pasta certa e com 1 registro", async () => {
    let emAndamento = 0;
    let maximo = 0;
    const { c, deps } = montar((graph) => async (pedido) => {
      emAndamento++;
      maximo = Math.max(maximo, emAndamento);
      try {
        await new Promise((r) => setTimeout(r, 1));
        return await graph(pedido);
      } finally {
        emAndamento--;
      }
    });
    const { enviar, fechar } = criarEnvioAoPortal(deps);
    const arquivos = new Map(
      Array.from({ length: 11 }, (_, i) => [
        `a${i}`,
        new File([BYTES_DE_JPEG], `foto-${i}.jpg`, { type: "image/jpeg" }),
      ]),
    );
    const acoes: AcaoDaFila[] = [];

    const r = await rodadaDeEnvio({
      ids: [...arquivos.keys()],
      arquivoDe: (id) => arquivos.get(id),
      enviar,
      fechar,
      destino: DESTINO,
      sinal: new AbortController().signal,
      despachar: (a) => acoes.push(a),
      aoFalhar: () => {},
    });

    expect(r).toEqual({ enviados: 11, falhas: 0, parou: false });
    expect(maximo).toBeLessThanOrEqual(3);
    const itens = [...c.armazenamento.itens.values()];
    expect(itens).toHaveLength(11);
    expect(itens.every((i) => i.pastaPaiId === "pasta-depois-1")).toBe(true);
    expect(c.repositorio.registros).toHaveLength(11);
    expect(new Set(c.repositorio.registros.map((x) => x.itemId)).size).toBe(11);
    expect(c.repositorio.registros.map((x) => x.nome).sort()).toEqual(
      Array.from({ length: 11 }, (_, i) => `foto-${i}.jpg`).sort(),
    );
    expect(c.aviso.enviados).toHaveLength(1);
    expect(c.aviso.enviados[0].arquivos).toHaveLength(11);
    expect(acoes.filter((a) => a.tipo === "terminou")).toHaveLength(11);
  });
});
