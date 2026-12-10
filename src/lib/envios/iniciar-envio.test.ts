import { describe, expect, test } from "vitest";

import { ENVIOS_POR_HORA, iniciarEnvio } from "@/lib/envios/iniciar-envio";
import { TAMANHO_DA_PARTE, TAMANHO_MAXIMO } from "@/lib/envios/limites";
import { validadeDoTokenSegundos, verificarToken } from "@/lib/envios/token";
import {
  AGORA_DE_TESTE,
  SEGREDO_DE_TESTE,
  criarCenarioDoEnvio,
} from "@/testes/envios-em-memoria";

const req = new Request("https://portal.exemplo.com.br/x", { method: "POST" });
const FOTO = {
  secao: "depois",
  nome: "foto.jpg",
  tamanho: 2000,
  tipo: "image/jpeg",
};

describe("iniciarEnvio", () => {
  test("sem sessão: sem-sessao", async () => {
    const { deps, armazenamento } = criarCenarioDoEnvio({ logado: false });
    expect(await iniciarEnvio(deps, req, "loja-1", FOTO)).toEqual({
      tipo: "sem-sessao",
    });
    expect(armazenamento.pedidosDeSessao).toHaveLength(0);
  });

  test("loja alheia e loja inexistente dão exatamente a mesma resposta", async () => {
    const { deps } = criarCenarioDoEnvio();
    const alheia = await iniciarEnvio(deps, req, "loja-2", FOTO);
    const inexistente = await iniciarEnvio(deps, req, "nao-existe", FOTO);
    expect(alheia).toEqual({ tipo: "nao-encontrado" });
    expect(inexistente).toEqual(alheia);
  });

  test("cria a sessão na pasta que o servidor resolveu, com rename", async () => {
    const { deps, armazenamento } = criarCenarioDoEnvio();
    const r = await iniciarEnvio(deps, req, "loja-1", FOTO);

    expect(r.tipo).toBe("ok");
    expect(armazenamento.pedidosDeSessao).toEqual([
      {
        driveId: "drive-1",
        pastaItemId: "pasta-depois-1",
        nome: "foto.jpg",
        tamanho: 2000,
        conflito: "rename",
      },
    ]);
  });

  test("a seção antes cai na pasta de antes", async () => {
    const { deps, armazenamento } = criarCenarioDoEnvio();
    await iniciarEnvio(deps, req, "loja-1", { ...FOTO, secao: "antes" });
    expect(armazenamento.pedidosDeSessao[0].pastaItemId).toBe("pasta-antes-1");
  });

  test("devolve uploadUrl, token, nome final e tamanho da parte, e nada de caminho", async () => {
    const { deps } = criarCenarioDoEnvio();
    const r = await iniciarEnvio(deps, req, "loja-1", {
      ...FOTO,
      nome: 'Foto "boa"#1.JPG',
    });
    if (r.tipo !== "ok") throw new Error("esperava ok");

    expect(Object.keys(r).sort()).toEqual(
      ["nomeFinal", "tamanhoDaParte", "tipo", "token", "uploadUrl"].sort(),
    );
    expect(r.nomeFinal).toBe("Foto boa1.jpg");
    expect(r.tamanhoDaParte).toBe(TAMANHO_DA_PARTE);
    expect(r.uploadUrl).toMatch(/^https:\/\//);
    const json = JSON.stringify(r);
    expect(json).not.toContain("pasta-depois-1");
    expect(json).not.toContain("drive-1");

    const token = verificarToken(r.token, SEGREDO_DE_TESTE, AGORA_DE_TESTE);
    expect(token).toMatchObject({
      ok: true,
      payload: {
        associadoId: "assoc-1",
        lojaId: "loja-1",
        secao: "depois",
        pastaItemId: "pasta-depois-1",
        nomeFinal: "Foto boa1.jpg",
        tamanho: 2000,
        ext: "jpg",
      },
    });
  });

  test("ignora itemId, caminho e driveId que vierem no corpo", async () => {
    const { deps, armazenamento } = criarCenarioDoEnvio();
    const r = await iniciarEnvio(deps, req, "loja-1", {
      ...FOTO,
      itemId: "item-de-outro",
      pastaItemId: "pasta-de-outra-loja",
      driveId: "drive-de-outro",
      caminho: "/LOJAS/outra",
    } as never);
    expect(r.tipo).toBe("ok");
    expect(armazenamento.pedidosDeSessao[0]).toMatchObject({
      driveId: "drive-1",
      pastaItemId: "pasta-depois-1",
    });
  });

  test.each([
    ["seção desconhecida", { secao: "estudo" }],
    ["seção com caminho", { secao: "../Interno" }],
    ["extensão fora da lista", { nome: "virus.exe", tipo: "image/jpeg" }],
    ["dupla extensão perigosa", { nome: "foto.jpg.exe" }],
    ["MIME que não combina", { tipo: "video/mp4" }],
    ["0 byte", { tamanho: 0 }],
    ["acima do limite", { tamanho: TAMANHO_MAXIMO + 1 }],
    ["tamanho negativo", { tamanho: -1 }],
  ])("400: %s", async (_nome, mudanca) => {
    const { deps, armazenamento } = criarCenarioDoEnvio();
    const r = await iniciarEnvio(deps, req, "loja-1", {
      ...FOTO,
      ...mudanca,
    });
    expect(r.tipo).toBe("invalido");
    if (r.tipo === "invalido") expect(r.mensagem).toMatch(/\S/);
    expect(armazenamento.pedidosDeSessao).toHaveLength(0);
  });

  test("aceita exatamente o limite e HEIC sem MIME", async () => {
    const { deps } = criarCenarioDoEnvio();
    expect(
      (
        await iniciarEnvio(deps, req, "loja-1", {
          ...FOTO,
          tamanho: TAMANHO_MAXIMO,
        })
      ).tipo,
    ).toBe("ok");
    expect(
      (
        await iniciarEnvio(deps, req, "loja-1", {
          ...FOTO,
          nome: "IMG_1.HEIC",
          tipo: "",
        })
      ).tipo,
    ).toBe("ok");
  });

  test("a pasta da seção não existe: sem-pasta, e não cria nada", async () => {
    const { deps, armazenamento } = criarCenarioDoEnvio({
      pastas: {
        "loja-1": { antes: { driveId: "drive-1", pastaItemId: "pasta-a" } },
      },
    });
    expect(await iniciarEnvio(deps, req, "loja-1", FOTO)).toEqual({
      tipo: "sem-pasta",
    });
    expect(armazenamento.pedidosDeSessao).toHaveLength(0);
  });

  test("429 com tentarDeNovoEmMs depois do teto por associado", async () => {
    const { deps, limitador } = criarCenarioDoEnvio();
    for (let i = 0; i < ENVIOS_POR_HORA; i++) {
      expect((await iniciarEnvio(deps, req, "loja-1", FOTO)).tipo).toBe("ok");
    }
    const r = await iniciarEnvio(deps, req, "loja-1", FOTO);
    expect(r).toMatchObject({ tipo: "limite" });
    if (r.tipo === "limite") expect(r.tentarDeNovoEmMs).toBeGreaterThan(0);
    expect(new Set(limitador.chaves)).toEqual(new Set(["envio:assoc-1"]));
  });

  test("falha do Graph propaga o erro (a rota responde 502)", async () => {
    const { deps, armazenamento } = criarCenarioDoEnvio();
    armazenamento.falhaCom = new Error("https://graph/x?token=segredo");
    await expect(iniciarEnvio(deps, req, "loja-1", FOTO)).rejects.toThrow();
  });

  test.each([
    "http://upload.exemplo.sharepoint.com/x",
    "https://evil.exemplo.com/x",
    "https://sharepoint.com.evil.com/x",
    "https://usuario:senha@upload.exemplo.sharepoint.com/x",
    "javascript:alert(1)",
    "nao-e-url",
  ])("recusa uploadUrl que não é https do SharePoint: %s", async (url) => {
    const { deps, armazenamento } = criarCenarioDoEnvio();
    armazenamento.proximaUploadUrl = url;
    await expect(iniciarEnvio(deps, req, "loja-1", FOTO)).rejects.toThrow();
  });

  test("o token expira com a sessão do Graph, se ela vence antes de 12 h", async () => {
    const { deps, armazenamento } = criarCenarioDoEnvio();
    armazenamento.validadeDaSessaoMs = 30 * 60 * 1000;
    const r = await iniciarEnvio(deps, req, "loja-1", FOTO);
    if (r.tipo !== "ok") throw new Error("esperava ok");
    const t = verificarToken(r.token, SEGREDO_DE_TESTE, AGORA_DE_TESTE);
    if (!t.ok) throw new Error("token inválido");
    expect(t.payload.exp - t.payload.iat).toBe(30 * 60);
  });

  test("o token vale 12 h se a sessão do Graph dura mais", async () => {
    const { deps, armazenamento } = criarCenarioDoEnvio();
    armazenamento.validadeDaSessaoMs = 7 * 24 * 3_600_000;
    const r = await iniciarEnvio(deps, req, "loja-1", FOTO);
    if (r.tipo !== "ok") throw new Error("esperava ok");
    const t = verificarToken(r.token, SEGREDO_DE_TESTE, AGORA_DE_TESTE);
    if (!t.ok) throw new Error("token inválido");
    expect(t.payload.exp - t.payload.iat).toBe(validadeDoTokenSegundos());
  });

  test("../../x.jpg chega ao Graph como x.jpg", async () => {
    const { deps, armazenamento } = criarCenarioDoEnvio();
    const r = await iniciarEnvio(deps, req, "loja-1", {
      ...FOTO,
      nome: "../../x.jpg",
    });
    expect(r.tipo).toBe("ok");
    expect(armazenamento.pedidosDeSessao[0].nome).toBe("x.jpg");
    expect(armazenamento.pedidosDeSessao[0].pastaItemId).toBe("pasta-depois-1");
  });

  test.each([
    ["limite + 1", TAMANHO_MAXIMO + 1],
    ["NaN", Number.NaN],
    ["1.5", 1.5],
    ["Infinity", Number.POSITIVE_INFINITY],
  ])(
    "tamanho %s dá invalido, sem pedir sessão ao Graph",
    async (_n, tamanho) => {
      const { deps, armazenamento } = criarCenarioDoEnvio();
      const r = await iniciarEnvio(deps, req, "loja-1", { ...FOTO, tamanho });
      expect(r.tipo).toBe("invalido");
      expect(armazenamento.pedidosDeSessao).toHaveLength(0);
    },
  );
});
