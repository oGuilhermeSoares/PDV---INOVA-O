import { describe, expect, test, vi } from "vitest";

import { concluirArquivo } from "@/lib/envios/concluir-arquivo";
import { criarAvisoDoLoteComEmail } from "@/lib/envios/avisar-equipe";
import { fecharLote } from "@/lib/envios/fechar-lote";
import { iniciarEnvio } from "@/lib/envios/iniciar-envio";
import type { DadosDoAviso } from "@/lib/envios/portas";
import {
  AGORA_DE_TESTE,
  BYTES_DE_JPEG,
  criarCenarioDoEnvio,
  criarEnviadorEmMemoria,
} from "@/testes/envios-em-memoria";

const CAIXA = "pdv.setor@farmaciasassociadas.com.br";
const LINK = "https://exemplo.sharepoint.com/sites/pdv/pasta-depois-1";
const req = new Request("https://portal.exemplo.com.br/x", { method: "POST" });

function dados(sobrescrever: Partial<DadosDoAviso> = {}): DadosDoAviso {
  return {
    loja: "Drogaria Jumalti",
    secao: "Fotos depois",
    arquivos: [{ nome: "a.jpg", tamanhoBytes: 1000 }],
    enviadoEm: AGORA_DE_TESTE,
    linkPasta: LINK,
    ...sobrescrever,
  };
}

function montar(opcoes: { caixaSetor?: string } = {}) {
  const enviador = criarEnviadorEmMemoria();
  const linhas: string[] = [];
  const aviso = criarAvisoDoLoteComEmail({
    enviador,
    caixaSetor: "caixaSetor" in opcoes ? opcoes.caixaSetor : CAIXA,
    registrar: (linha) => linhas.push(linha),
  });
  return { enviador, linhas, aviso };
}

describe("o aviso do lote por e-mail", () => {
  test("o e-mail que falha FAZ o aviso lançar (o #20 só libera a reserva se lançar)", async () => {
    const { enviador, aviso } = montar();
    enviador.falhaCom = new Error("Graph 503 https://graph/x?token=segredo");
    await expect(aviso.avisar(dados())).rejects.toThrow();
  });

  test("envia um e-mail à caixa do setor, com loja, seção e link da pasta", async () => {
    const { enviador, aviso } = montar();
    await aviso.avisar(dados());
    expect(enviador.enviados).toHaveLength(1);
    const [email] = enviador.enviados;
    expect(email.para).toEqual([CAIXA]);
    expect(email.assunto).toBe(
      "Drogaria Jumalti enviou 1 foto para Fotos depois",
    );
    expect(email.texto).toContain(LINK);
    expect(email.html).toContain(`href="${LINK}"`);
  });

  test("sem arquivos não envia nada e resolve", async () => {
    const { enviador, aviso } = montar();
    await expect(
      aviso.avisar(dados({ arquivos: [] })),
    ).resolves.toBeUndefined();
    expect(enviador.enviados).toHaveLength(0);
  });

  test.each([undefined, "", "   "])(
    "caixa do setor ausente (%j): lança CaixaDoSetorAusente, registra a falha e não chama o enviador",
    async (caixa) => {
      const { enviador, linhas, aviso } = montar({ caixaSetor: caixa });
      await expect(aviso.avisar(dados())).rejects.toMatchObject({
        name: "CaixaDoSetorAusente",
      });
      expect(enviador.enviados).toHaveLength(0);
      expect(linhas).toHaveLength(1);
      expect(JSON.parse(linhas[0])).toMatchObject({
        evento: "email_falhou",
        modelo: "aviso-envio-equipe",
        destinatarios: [],
        erro: "CaixaDoSetorAusente",
      });
    },
  );

  test("link que não é https do SharePoint lança, sem enviar", async () => {
    const { enviador, aviso } = montar();
    await expect(
      aviso.avisar(dados({ linkPasta: "https://malicioso.com/pasta" })),
    ).rejects.toThrow();
    await expect(
      aviso.avisar(dados({ linkPasta: "http://x.sharepoint.com/pasta" })),
    ).rejects.toThrow();
    expect(enviador.enviados).toHaveLength(0);
  });

  test("a falha vira UMA linha JSON, com destinatário mascarado e sem URL, token ou nome de arquivo", async () => {
    const { enviador, linhas, aviso } = montar();
    class ErroDoGraph extends Error {
      constructor() {
        super("falhou em https://graph.microsoft.com/x?token=segredo a.jpg");
        this.name = "ErroDoGraph";
      }
    }
    enviador.falhaCom = new ErroDoGraph();
    await aviso.avisar(dados()).catch(() => undefined);

    expect(linhas).toHaveLength(1);
    const registro = JSON.parse(linhas[0]);
    expect(registro).toEqual({
      evento: "email_falhou",
      modelo: "aviso-envio-equipe",
      destinatarios: ["pd***@farmaciasassociadas.com.br"],
      erro: "ErroDoGraph",
      em: expect.any(String),
    });
    expect(Number.isNaN(Date.parse(registro.em))).toBe(false);
    for (const proibido of ["https", "segredo", "a.jpg", CAIXA, "sharepoint"]) {
      expect(linhas[0]).not.toContain(proibido);
    }
  });

  test("o log padrão escreve no console.error", async () => {
    const espiao = vi.spyOn(console, "error").mockImplementation(() => {});
    const enviador = criarEnviadorEmMemoria();
    enviador.falhaCom = new Error("x");
    const aviso = criarAvisoDoLoteComEmail({ enviador, caixaSetor: CAIXA });
    await aviso.avisar(dados()).catch(() => undefined);
    expect(espiao).toHaveBeenCalledTimes(1);
    espiao.mockRestore();
  });
});

describe("o aviso ligado ao fechar do #20", () => {
  async function enviarArquivo(
    c: ReturnType<typeof criarCenarioDoEnvio>,
    nome: string,
    secao = "depois",
  ) {
    const i = await iniciarEnvio(c.deps, req, "loja-1", {
      secao,
      nome,
      tamanho: BYTES_DE_JPEG.length,
      tipo: "image/jpeg",
    });
    if (i.tipo !== "ok") throw new Error("iniciar falhou");
    const itemId = c.armazenamento.simularEnvio(i.uploadUrl, BYTES_DE_JPEG);
    const r = await concluirArquivo(c.deps, req, "loja-1", {
      token: i.token,
      itemId,
    });
    if (r.tipo !== "ok") throw new Error("concluir falhou");
    return r.envioId;
  }

  function cenario() {
    const c = criarCenarioDoEnvio();
    const enviador = criarEnviadorEmMemoria();
    c.deps.aviso = criarAvisoDoLoteComEmail({
      enviador,
      caixaSetor: CAIXA,
      registrar: () => {},
    });
    return { c, enviador };
  }

  test("10 fotos geram 1 aviso, com '10 fotos' no assunto e no texto", async () => {
    const { c, enviador } = cenario();
    const ids: string[] = [];
    for (let n = 1; n <= 10; n++) {
      ids.push(await enviarArquivo(c, `foto-${n}.jpg`));
    }

    const r = await fecharLote(c.deps, req, "loja-1", { envioIds: ids });

    expect(r).toEqual({ tipo: "ok", avisado: true, quantidade: 10 });
    expect(enviador.enviados).toHaveLength(1);
    expect(enviador.enviados[0].assunto).toContain("10 fotos");
    expect(enviador.enviados[0].texto).toContain("10 fotos");
  });

  test("o link do e-mail é o da pasta da seção certa", async () => {
    const { c, enviador } = cenario();
    const antes = await enviarArquivo(c, "a.jpg", "antes");
    await fecharLote(c.deps, req, "loja-1", { envioIds: [antes] });
    expect(enviador.enviados[0].texto).toContain("pasta-antes-1");
    expect(enviador.enviados[0].texto).not.toContain("pasta-depois-1");
    expect(enviador.enviados[0].assunto).toContain("Fotos antes");
  });

  test("falha do e-mail: responde ok com avisado:false, os arquivos ficam e a reserva volta; o segundo fechar reenvia", async () => {
    const { c, enviador } = cenario();
    const ids = [
      await enviarArquivo(c, "a.jpg"),
      await enviarArquivo(c, "b.jpg"),
    ];
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});

    enviador.falhaCom = new Error("fora do ar");
    const r1 = await fecharLote(c.deps, req, "loja-1", { envioIds: ids });

    expect(r1).toEqual({ tipo: "ok", avisado: false, quantidade: 2 });
    expect(c.repositorio.registros).toHaveLength(2);
    expect(c.repositorio.registros.every((x) => !x.avisado)).toBe(true);
    expect(c.repositorio.registros.every((x) => x.avisandoDesde === null)).toBe(
      true,
    );
    expect(c.armazenamento.itens.size).toBe(2);
    expect(c.armazenamento.apagados).toEqual([]);

    enviador.falhaCom = null;
    const r2 = await fecharLote(c.deps, req, "loja-1", { envioIds: ids });

    expect(r2).toEqual({ tipo: "ok", avisado: true, quantidade: 2 });
    expect(enviador.enviados).toHaveLength(1);
    expect(c.repositorio.registros.every((x) => x.avisado)).toBe(true);
    erro.mockRestore();
  });
});
