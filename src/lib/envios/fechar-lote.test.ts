import { describe, expect, test, vi } from "vitest";

import { concluirArquivo } from "@/lib/envios/concluir-arquivo";
import { VALIDADE_DA_RESERVA_MS } from "@/lib/envios/portas";
import {
  FECHAR_POR_HORA,
  fecharLote,
  LIMITE_DE_IDS_POR_LOTE,
} from "@/lib/envios/fechar-lote";
import { iniciarEnvio } from "@/lib/envios/iniciar-envio";
import {
  AGORA_DE_TESTE,
  BYTES_DE_JPEG,
  criarCenarioDoEnvio,
} from "@/testes/envios-em-memoria";

const req = new Request("https://portal.exemplo.com.br/x", { method: "POST" });

async function enviar(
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

describe("fecharLote", () => {
  test("manda um aviso só, com todos os arquivos, e marca como avisados", async () => {
    const c = criarCenarioDoEnvio();
    const ids = [await enviar(c, "a.jpg"), await enviar(c, "b.jpg")];

    const r = await fecharLote(c.deps, req, "loja-1", { envioIds: ids });

    expect(r).toEqual({ tipo: "ok", avisado: true, quantidade: 2 });
    expect(c.aviso.enviados).toHaveLength(1);
    expect(c.aviso.enviados[0]).toEqual({
      loja: "Drogaria Jumalti",
      secao: "Fotos depois",
      arquivos: [
        { nome: "a.jpg", tamanhoBytes: BYTES_DE_JPEG.length },
        { nome: "b.jpg", tamanhoBytes: BYTES_DE_JPEG.length },
      ],
      enviadoEm: AGORA_DE_TESTE,
      linkPasta: "https://exemplo.sharepoint.com/sites/pdv/pasta-depois-1",
    });
    expect(c.repositorio.registros.every((x) => x.avisado)).toBe(true);
    expect(c.repositorio.registros.some((x) => x.avisandoDesde)).toBe(false);
  });

  test("repetir o fechar não reenvia o aviso", async () => {
    const c = criarCenarioDoEnvio();
    const ids = [await enviar(c, "a.jpg")];
    await fecharLote(c.deps, req, "loja-1", { envioIds: ids });
    const r = await fecharLote(c.deps, req, "loja-1", { envioIds: ids });
    expect(r).toEqual({ tipo: "ok", avisado: false, quantidade: 0 });
    expect(c.aviso.enviados).toHaveLength(1);
  });

  test("dois fechar ao mesmo tempo mandam um aviso só (reserva atômica)", async () => {
    const c = criarCenarioDoEnvio();
    const ids = [await enviar(c, "a.jpg"), await enviar(c, "b.jpg")];

    const [a, b] = await Promise.all([
      fecharLote(c.deps, req, "loja-1", { envioIds: ids }),
      fecharLote(c.deps, req, "loja-1", { envioIds: ids }),
    ]);

    expect(c.aviso.enviados).toHaveLength(1);
    expect([a, b].filter((r) => r.tipo === "ok" && r.avisado)).toHaveLength(1);
    expect(
      [a, b].map((r) => (r.tipo === "ok" ? r.quantidade : -1)).sort(),
    ).toEqual([0, 2]);
  });

  test("só avisa os ids que conseguiu reservar", async () => {
    const c = criarCenarioDoEnvio();
    const ids = [await enviar(c, "a.jpg"), await enviar(c, "b.jpg")];
    // Outro fechar já reservou o primeiro.
    await c.repositorio.reservarParaAviso("assoc-1", [ids[0]], c.relogio.agora);

    const r = await fecharLote(c.deps, req, "loja-1", { envioIds: ids });

    expect(r).toEqual({ tipo: "ok", avisado: true, quantidade: 1 });
    expect(c.aviso.enviados[0].arquivos.map((a) => a.nome)).toEqual(["b.jpg"]);
  });

  test("ignora ids de outro associado e ids que não existem", async () => {
    const c = criarCenarioDoEnvio();
    const meu = await enviar(c, "a.jpg");
    c.repositorio.registros.push({
      envioId: "envio-de-outro",
      associadoId: "assoc-2",
      lojaId: "loja-1",
      secao: "depois",
      driveId: "drive-1",
      pastaItemId: "pasta-depois-1",
      itemId: "i-x",
      nome: "alheio.jpg",
      tamanhoBytes: 5,
      jti: "j-x",
      enviadoEm: AGORA_DE_TESTE,
      avisado: false,
      avisandoDesde: null,
    });

    const r = await fecharLote(c.deps, req, "loja-1", {
      envioIds: [meu, "envio-de-outro", "inventado"],
    });

    expect(r).toEqual({ tipo: "ok", avisado: true, quantidade: 1 });
    expect(c.aviso.enviados[0].arquivos).toEqual([
      { nome: "a.jpg", tamanhoBytes: BYTES_DE_JPEG.length },
    ]);
    const alheio = c.repositorio.registros.find(
      (x) => x.envioId === "envio-de-outro",
    );
    expect(alheio?.avisado).toBe(false);
    expect(alheio?.avisandoDesde).toBeNull();
  });

  test("só entram os envios da loja da rota", async () => {
    const c = criarCenarioDoEnvio();
    const id = await enviar(c, "a.jpg");
    const r = await fecharLote(c.deps, req, "loja-3", { envioIds: [id] });
    expect(r).toEqual({ tipo: "ok", avisado: false, quantidade: 0 });
    expect(c.aviso.enviados).toHaveLength(0);
    expect(c.repositorio.registros[0].avisandoDesde).toBeNull();
  });

  test("falha do aviso não derruba: avisado:false, libera a reserva, e dá para tentar de novo", async () => {
    const c = criarCenarioDoEnvio();
    const ids = [await enviar(c, "a.jpg")];
    c.aviso.falhaCom = new Error("smtp fora");

    const r = await fecharLote(c.deps, req, "loja-1", { envioIds: ids });
    expect(r).toEqual({ tipo: "ok", avisado: false, quantidade: 1 });
    expect(c.repositorio.registros[0].avisado).toBe(false);
    expect(c.repositorio.registros[0].avisandoDesde).toBeNull();

    c.aviso.falhaCom = null;
    const de_novo = await fecharLote(c.deps, req, "loja-1", { envioIds: ids });
    expect(de_novo).toEqual({ tipo: "ok", avisado: true, quantidade: 1 });
  });

  test("falha ao achar o link da pasta também não derruba e libera a reserva", async () => {
    const c = criarCenarioDoEnvio();
    const ids = [await enviar(c, "a.jpg")];
    c.armazenamento.falhaCom = new Error("graph fora");
    const r = await fecharLote(c.deps, req, "loja-1", { envioIds: ids });
    expect(r).toEqual({ tipo: "ok", avisado: false, quantidade: 1 });
    expect(c.repositorio.registros[0].avisandoDesde).toBeNull();
  });

  test("sem sessão: sem-sessao; loja alheia e inexistente: o mesmo nao-encontrado", async () => {
    const sem = criarCenarioDoEnvio({ logado: false });
    expect(
      await fecharLote(sem.deps, req, "loja-1", { envioIds: ["x"] }),
    ).toEqual({ tipo: "sem-sessao" });

    const c = criarCenarioDoEnvio();
    const alheia = await fecharLote(c.deps, req, "loja-2", { envioIds: ["x"] });
    expect(alheia).toEqual({ tipo: "nao-encontrado" });
    expect(await fecharLote(c.deps, req, "zz", { envioIds: ["x"] })).toEqual(
      alheia,
    );
  });

  test("recusa mais de 50 ids e lista vazia", async () => {
    const c = criarCenarioDoEnvio();
    expect(LIMITE_DE_IDS_POR_LOTE).toBe(50);
    const muitos = Array.from({ length: 51 }, (_, i) => `e-${i}`);
    expect(
      (await fecharLote(c.deps, req, "loja-1", { envioIds: muitos })).tipo,
    ).toBe("invalido");
    expect(
      (await fecharLote(c.deps, req, "loja-1", { envioIds: [] })).tipo,
    ).toBe("invalido");
  });

  test("ids repetidos contam uma vez", async () => {
    const c = criarCenarioDoEnvio();
    const id = await enviar(c, "a.jpg");
    const r = await fecharLote(c.deps, req, "loja-1", { envioIds: [id, id] });
    expect(r).toEqual({ tipo: "ok", avisado: true, quantidade: 1 });
    expect(c.aviso.enviados[0].arquivos).toHaveLength(1);
  });

  test("seções diferentes no mesmo fechar viram um aviso por seção", async () => {
    const c = criarCenarioDoEnvio();
    const ids = [
      await enviar(c, "a.jpg", "antes"),
      await enviar(c, "b.jpg", "depois"),
    ];
    const r = await fecharLote(c.deps, req, "loja-1", { envioIds: ids });
    expect(r).toEqual({ tipo: "ok", avisado: true, quantidade: 2 });
    expect(c.aviso.enviados.map((a) => a.secao).sort()).toEqual([
      "Fotos antes",
      "Fotos depois",
    ]);
  });

  test("se um aviso falha e o outro vai, avisado:false e só o que falhou volta à fila", async () => {
    const c = criarCenarioDoEnvio();
    const ids = [
      await enviar(c, "a.jpg", "antes"),
      await enviar(c, "b.jpg", "depois"),
    ];
    const original = c.aviso.avisar.bind(c.aviso);
    c.aviso.avisar = async (dados) => {
      if (dados.secao === "Fotos antes") throw new Error("smtp");
      return original(dados);
    };

    const r = await fecharLote(c.deps, req, "loja-1", { envioIds: ids });
    expect(r).toEqual({ tipo: "ok", avisado: false, quantidade: 2 });

    c.aviso.avisar = original;
    const de_novo = await fecharLote(c.deps, req, "loja-1", { envioIds: ids });
    expect(de_novo).toEqual({ tipo: "ok", avisado: true, quantidade: 1 });
    expect(c.aviso.enviados.map((a) => a.secao)).toEqual([
      "Fotos depois",
      "Fotos antes",
    ]);
  });

  test("429 depois do teto por associado, com chave própria", async () => {
    const c = criarCenarioDoEnvio();
    expect(FECHAR_POR_HORA).toBe(100);
    for (let i = 0; i < FECHAR_POR_HORA; i++) {
      await fecharLote(c.deps, req, "loja-1", { envioIds: ["x"] });
    }
    const r = await fecharLote(c.deps, req, "loja-1", { envioIds: ["x"] });
    expect(r.tipo).toBe("limite");
    expect(c.limitador.chaves).toContain("fechar:assoc-1");
  });

  describe("a reserva é um lease de 5 minutos", () => {
    const depoisDe = (
      c: ReturnType<typeof criarCenarioDoEnvio>,
      ms: number,
    ) => {
      c.relogio.agora = new Date(c.relogio.agora.getTime() + ms);
    };

    test("a validade é de 5 minutos", () => {
      expect(VALIDADE_DA_RESERVA_MS).toBe(5 * 60 * 1000);
    });

    test("reserva que ninguém liberou (a função morreu) volta à fila depois de vencer", async () => {
      const c = criarCenarioDoEnvio();
      const ids = [await enviar(c, "a.jpg")];
      // A função morreu depois de reservar e antes de avisar.
      await c.repositorio.reservarParaAviso("assoc-1", ids, c.relogio.agora);

      depoisDe(c, VALIDADE_DA_RESERVA_MS - 1000);
      expect(
        await fecharLote(c.deps, req, "loja-1", { envioIds: ids }),
      ).toEqual({
        tipo: "ok",
        avisado: false,
        quantidade: 0,
      });

      depoisDe(c, 2000);
      expect(
        await fecharLote(c.deps, req, "loja-1", { envioIds: ids }),
      ).toEqual({
        tipo: "ok",
        avisado: true,
        quantidade: 1,
      });
      expect(c.aviso.enviados).toHaveLength(1);
    });

    test("liberarReserva falhando é logado (só o nome) e o lease vencido resolve", async () => {
      const c = criarCenarioDoEnvio();
      const ids = [await enviar(c, "a.jpg")];
      c.aviso.falhaCom = new Error("smtp fora");
      const falha = new Error("https://x?token=SEGREDO");
      falha.name = "BancoFora";
      c.repositorio.falhas.liberarReserva = falha;
      const log = vi.spyOn(console, "error").mockImplementation(() => {});

      const r = await fecharLote(c.deps, req, "loja-1", { envioIds: ids });

      expect(r).toEqual({ tipo: "ok", avisado: false, quantidade: 1 });
      const logado = JSON.stringify(log.mock.calls);
      expect(logado).toContain("BancoFora");
      expect(logado).not.toMatch(/SEGREDO|https:/);
      expect(c.repositorio.registros[0].avisandoDesde).not.toBeNull();

      c.repositorio.falhas.liberarReserva = null;
      c.aviso.falhaCom = null;
      depoisDe(c, VALIDADE_DA_RESERVA_MS + 1);
      expect(
        await fecharLote(c.deps, req, "loja-1", { envioIds: ids }),
      ).toEqual({ tipo: "ok", avisado: true, quantidade: 1 });
      log.mockRestore();
    });

    test("marcarAvisados falhando depois do aviso: não libera a reserva (não duplica o e-mail) e registra o erro", async () => {
      const c = criarCenarioDoEnvio();
      const ids = [await enviar(c, "a.jpg")];
      const falha = new Error("conexão com https://x");
      falha.name = "BancoFora";
      c.repositorio.falhas.marcarAvisados = falha;
      const log = vi.spyOn(console, "error").mockImplementation(() => {});

      const r = await fecharLote(c.deps, req, "loja-1", { envioIds: ids });

      // O e-mail saiu: para quem chamou, o aviso foi dado.
      expect(r).toEqual({ tipo: "ok", avisado: true, quantidade: 1 });
      expect(c.aviso.enviados).toHaveLength(1);
      expect(c.repositorio.registros[0].avisandoDesde).not.toBeNull();
      expect(JSON.stringify(log.mock.calls)).toContain("BancoFora");
      expect(JSON.stringify(log.mock.calls)).not.toContain("https:");

      // Repetir logo não manda de novo.
      c.repositorio.falhas.marcarAvisados = null;
      await fecharLote(c.deps, req, "loja-1", { envioIds: ids });
      expect(c.aviso.enviados).toHaveLength(1);
      log.mockRestore();
    });
  });
});
