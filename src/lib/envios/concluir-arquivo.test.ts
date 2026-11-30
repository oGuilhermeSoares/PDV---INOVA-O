import { describe, expect, test } from "vitest";

import {
  CONCLUIR_POR_HORA,
  concluirArquivo,
} from "@/lib/envios/concluir-arquivo";
import { iniciarEnvio } from "@/lib/envios/iniciar-envio";
import { TAMANHO_MAXIMO } from "@/lib/envios/limites";
import {
  assinarToken,
  criarPayload,
  validadeDoTokenSegundos,
} from "@/lib/envios/token";
import {
  AGORA_DE_TESTE,
  BYTES_DE_EXECUTAVEL,
  BYTES_DE_JPEG,
  BYTES_DE_PNG,
  SEGREDO_DE_TESTE,
  criarCenarioDoEnvio,
} from "@/testes/envios-em-memoria";

const req = new Request("https://portal.exemplo.com.br/x", { method: "POST" });
const PEDIDO = {
  secao: "depois",
  nome: "foto.jpg",
  tamanho: BYTES_DE_JPEG.length,
  tipo: "image/jpeg",
};

async function comecar(cenario = criarCenarioDoEnvio(), pedido = PEDIDO) {
  const r = await iniciarEnvio(cenario.deps, req, "loja-1", pedido);
  if (r.tipo !== "ok") throw new Error("iniciar falhou");
  return { ...cenario, token: r.token, uploadUrl: r.uploadUrl };
}

type Cenario = Awaited<ReturnType<typeof comecar>>;
const concluir = (c: Cenario, itemId?: string, token = c.token) =>
  concluirArquivo(c.deps, req, "loja-1", { token, itemId });

describe("concluirArquivo", () => {
  test("registra o arquivo e devolve envioId e o nome que ficou no SharePoint", async () => {
    const c = await comecar();
    const itemId = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG);

    expect(await concluir(c, itemId)).toEqual({
      tipo: "ok",
      envioId: "envio-1",
      nome: "foto.jpg",
    });
    expect(c.repositorio.registros[0]).toMatchObject({
      associadoId: "assoc-1",
      lojaId: "loja-1",
      secao: "depois",
      itemId,
      nome: "foto.jpg",
      tamanhoBytes: BYTES_DE_JPEG.length,
    });
  });

  test("concluir repetido é idempotente", async () => {
    const c = await comecar();
    const itemId = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG);
    const a = await concluir(c, itemId);
    const b = await concluir(c, itemId);
    expect(b).toEqual(a);
    expect(c.repositorio.registros).toHaveLength(1);
  });

  test("um token não registra um segundo item", async () => {
    const c = await comecar();
    const um = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG);
    const dois = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG);
    await concluir(c, um);
    expect((await concluir(c, dois)).tipo).toBe("token-invalido");
    expect(c.repositorio.registros).toHaveLength(1);
  });

  test("dois arquivos com o mesmo nome viram dois itens, sem sobrescrever", async () => {
    const c = await comecar();
    const outro = await iniciarEnvio(c.deps, req, "loja-1", PEDIDO);
    if (outro.tipo !== "ok") throw new Error("iniciar falhou");

    const i1 = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG);
    const i2 = c.armazenamento.simularEnvio(outro.uploadUrl, BYTES_DE_JPEG);
    const r1 = await concluir(c, i1);
    const r2 = await concluir(c, i2, outro.token);

    expect(i1).not.toBe(i2);
    expect(r1).toMatchObject({ tipo: "ok", nome: "foto.jpg" });
    expect(r2).toMatchObject({ tipo: "ok", nome: "foto 1.jpg" });
    expect(c.repositorio.registros).toHaveLength(2);
  });

  test("sem sessão: sem-sessao; loja alheia e inexistente: o mesmo nao-encontrado", async () => {
    const c = await comecar();
    const itemId = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG);
    const dados = { token: c.token, itemId };

    const sem = criarCenarioDoEnvio({ logado: false });
    expect(await concluirArquivo(sem.deps, req, "loja-1", dados)).toEqual({
      tipo: "sem-sessao",
    });
    const alheia = await concluirArquivo(c.deps, req, "loja-2", dados);
    const inexistente = await concluirArquivo(c.deps, req, "xx", dados);
    expect(alheia).toEqual({ tipo: "nao-encontrado" });
    expect(inexistente).toEqual(alheia);
  });

  test("token adulterado ou lixo: token-invalido", async () => {
    const c = await comecar();
    const itemId = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG);
    for (const token of [`${c.token}x`, "lixo", c.token.split(".")[0]]) {
      expect(await concluir(c, itemId, token)).toEqual({
        tipo: "token-invalido",
      });
    }
  });

  test("token expirado: token-expirado", async () => {
    const c = await comecar();
    const itemId = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG);
    c.relogio.agora = new Date(
      AGORA_DE_TESTE.getTime() + (validadeDoTokenSegundos() + 1) * 1000,
    );
    expect(await concluir(c, itemId)).toEqual({ tipo: "token-expirado" });
  });

  test("token de outro associado ou de outra loja é recusado", async () => {
    const c = await comecar();
    const itemId = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG);
    const base = {
      associadoId: "assoc-1",
      lojaId: "loja-1",
      secao: "depois" as const,
      driveId: "drive-1",
      pastaItemId: "pasta-depois-1",
      nomeFinal: "foto.jpg",
      tamanho: BYTES_DE_JPEG.length,
      ext: "jpg",
    };
    const de = (mudanca: Partial<typeof base>) =>
      assinarToken(
        criarPayload({ ...base, ...mudanca }, AGORA_DE_TESTE),
        SEGREDO_DE_TESTE,
      );

    for (const token of [
      de({ associadoId: "assoc-2" }),
      de({ lojaId: "loja-3" }),
    ]) {
      expect(await concluir(c, itemId, token)).toEqual({
        tipo: "token-invalido",
      });
    }
    expect(c.repositorio.registros).toHaveLength(0);
  });

  describe("item que não é deste envio: 409, igual a inexistente, sem apagar", () => {
    test("item que não existe", async () => {
      const c = await comecar();
      expect(await concluir(c, "nao-existe")).toEqual({
        tipo: "item-nao-encontrado",
      });
    });

    test("item de outra pasta", async () => {
      const c = await comecar();
      const itemId = c.armazenamento.criarItemSolto({
        pastaPaiId: "pasta-de-outra-loja",
        nome: "foto.jpg",
        conteudo: BYTES_DE_JPEG,
        criadoEm: AGORA_DE_TESTE,
        criadoPorApp: true,
      });
      expect(await concluir(c, itemId)).toEqual({
        tipo: "item-nao-encontrado",
      });
      expect(c.armazenamento.apagados).toEqual([]);
      expect(c.repositorio.registros).toHaveLength(0);
    });

    test("item criado antes do token (já existia na pasta)", async () => {
      const c = await comecar();
      const itemId = c.armazenamento.criarItemSolto({
        pastaPaiId: "pasta-depois-1",
        nome: "foto.jpg",
        conteudo: BYTES_DE_JPEG,
        criadoEm: new Date(AGORA_DE_TESTE.getTime() - 60 * 60 * 1000),
        criadoPorApp: true,
      });
      expect(await concluir(c, itemId)).toEqual({
        tipo: "item-nao-encontrado",
      });
      expect(c.armazenamento.apagados).toEqual([]);
    });

    test("não gasta o token", async () => {
      const c = await comecar();
      await concluir(c, "nao-existe");
      const itemId = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG);
      expect((await concluir(c, itemId)).tipo).toBe("ok");
    });
  });

  describe("arquivo do app que não confere é apagado e recusado", () => {
    test("tamanho diferente do token", async () => {
      const c = await comecar();
      const itemId = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG, {
        tamanho: BYTES_DE_JPEG.length + 1,
      });
      const r = await concluir(c, itemId);
      expect(r).toMatchObject({ tipo: "arquivo-recusado", removido: true });
      expect(c.armazenamento.apagados).toEqual([itemId]);
      expect(c.repositorio.registros).toHaveLength(0);
    });

    test("assinatura inválida (um executável com nome de foto)", async () => {
      const c = await comecar(criarCenarioDoEnvio(), {
        ...PEDIDO,
        tamanho: BYTES_DE_EXECUTAVEL.length,
      });
      const itemId = c.armazenamento.simularEnvio(
        c.uploadUrl,
        BYTES_DE_EXECUTAVEL,
      );
      const r = await concluir(c, itemId);
      expect(r).toMatchObject({ tipo: "arquivo-recusado", removido: true });
      expect(c.armazenamento.apagados).toEqual([itemId]);
      expect(c.repositorio.registros).toHaveLength(0);
    });

    test("PNG com nome de JPG", async () => {
      const c = await comecar();
      const itemId = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_PNG);
      expect((await concluir(c, itemId)).tipo).toBe("arquivo-recusado");
      expect(c.armazenamento.apagados).toEqual([itemId]);
    });

    test("acima do limite", async () => {
      const c = await comecar();
      const token = assinarToken(
        criarPayload(
          {
            associadoId: "assoc-1",
            lojaId: "loja-1",
            secao: "depois",
            driveId: "drive-1",
            pastaItemId: "pasta-depois-1",
            nomeFinal: "foto.jpg",
            tamanho: TAMANHO_MAXIMO + 1,
            ext: "jpg",
          },
          AGORA_DE_TESTE,
        ),
        SEGREDO_DE_TESTE,
      );
      const itemId = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG, {
        tamanho: TAMANHO_MAXIMO + 1,
      });
      const r = await concluir(c, itemId, token);
      expect(r.tipo).toBe("arquivo-recusado");
      expect(c.armazenamento.apagados).toEqual([itemId]);
    });

    test("falha ao apagar não vira sucesso nem derruba", async () => {
      const c = await comecar();
      const itemId = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG, {
        tamanho: 1,
      });
      c.armazenamento.apagarItem = async () => {
        throw new Error("graph fora");
      };
      expect((await concluir(c, itemId)).tipo).toBe("arquivo-recusado");
    });

    test("a mensagem de 'removido' é diferente da de 'só recusado'", async () => {
      const c = await comecar();
      const apagado = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG, {
        tamanho: 1,
      });
      const removido = await concluir(c, apagado);

      const d = await comecar();
      const naoApagado = d.armazenamento.simularEnvio(
        d.uploadUrl,
        BYTES_DE_JPEG,
        { tamanho: 1, criadoPorApp: false },
      );
      const preservado = await concluir(d, naoApagado);

      if (
        removido.tipo !== "arquivo-recusado" ||
        preservado.tipo !== "arquivo-recusado"
      ) {
        throw new Error("esperava recusa");
      }
      expect(removido.removido).toBe(true);
      expect(preservado.removido).toBe(false);
      expect(removido.mensagem).toMatch(/removido/);
      expect(preservado.mensagem).not.toMatch(/removido/);
      expect(preservado.mensagem).not.toBe(removido.mensagem);
    });
  });

  describe("nunca apaga o que não é do app", () => {
    test("arquivo da equipe com o nome certo mas criado por pessoa", async () => {
      const c = await comecar();
      const itemId = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG, {
        criadoPorApp: false,
      });
      const r = await concluir(c, itemId);
      expect(r).toMatchObject({ tipo: "arquivo-recusado", removido: false });
      expect(c.armazenamento.apagados).toEqual([]);
      expect(c.armazenamento.itens.has(itemId)).toBe(true);
      expect(c.repositorio.registros).toHaveLength(0);
    });

    test("item do app com nome que não é o do envio (extensão trocada)", async () => {
      const c = await comecar();
      const itemId = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG, {
        nome: "foto.png",
      });
      const r = await concluir(c, itemId);
      expect(r).toMatchObject({ tipo: "arquivo-recusado", removido: false });
      expect(c.armazenamento.apagados).toEqual([]);
    });

    test("PoC do security: a equipe cria aprovada.jpg e planta.png depois; dois concluir com o mesmo token não apagam nada", async () => {
      const c = await comecar();
      const criarDaEquipe = (nome: string, bytes: Uint8Array) =>
        c.armazenamento.criarItemSolto({
          pastaPaiId: "pasta-depois-1",
          nome,
          conteudo: bytes,
          criadoEm: new Date(AGORA_DE_TESTE.getTime() + 1000),
        });
      const aprovada = criarDaEquipe("aprovada.jpg", BYTES_DE_JPEG);
      const planta = criarDaEquipe("planta.png", BYTES_DE_PNG);

      const r1 = await concluir(c, aprovada);
      const r2 = await concluir(c, planta);

      expect(r1.tipo).toBe("arquivo-recusado");
      expect(r2.tipo).toBe("token-invalido");
      expect(c.armazenamento.apagados).toEqual([]);
      expect(c.armazenamento.itens.has(aprovada)).toBe(true);
      expect(c.armazenamento.itens.has(planta)).toBe(true);
      expect(c.repositorio.registros).toHaveLength(0);
    });
  });

  describe("o token só serve para um item, em qualquer desfecho", () => {
    test("depois de uma recusa, outro item com o mesmo token não passa", async () => {
      const c = await comecar();
      const ruim = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG, {
        tamanho: 1,
      });
      expect((await concluir(c, ruim)).tipo).toBe("arquivo-recusado");

      const bom = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG);
      expect((await concluir(c, bom)).tipo).toBe("token-invalido");
      expect(c.armazenamento.apagados).toEqual([ruim]);
    });

    test("depois de um sucesso, outro item com o mesmo token não passa", async () => {
      const c = await comecar();
      const bom = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG);
      expect((await concluir(c, bom)).tipo).toBe("ok");
      const outro = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG, {
        tamanho: 1,
      });
      expect((await concluir(c, outro)).tipo).toBe("token-invalido");
      expect(c.armazenamento.apagados).toEqual([]);
    });
  });

  describe("sem itemId (a resposta da última parte se perdeu)", () => {
    test("acha o único item do app com o tamanho e o nome do token", async () => {
      const c = await comecar();
      const itemId = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG);
      expect(await concluir(c)).toEqual({
        tipo: "ok",
        envioId: "envio-1",
        nome: "foto.jpg",
      });
      expect(c.repositorio.registros[0].itemId).toBe(itemId);
    });

    test.each(["foto 1.jpg", "foto (1).jpg", "FOTO 12.JPG"])(
      "aceita a variação de rename %s",
      async (nome) => {
        const c = await comecar();
        c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG, { nome });
        expect((await concluir(c)).tipo).toBe("ok");
      },
    );

    test("nenhum candidato: pede para conferir na pasta", async () => {
      const c = await comecar();
      const r = await concluir(c);
      expect(r).toMatchObject({ tipo: "nao-confirmado" });
      if (r.tipo === "nao-confirmado") {
        expect(r.mensagem).toBe(
          "Não deu para confirmar se o arquivo chegou. Confira na pasta antes de enviar de novo.",
        );
      }
    });

    test("dois candidatos: ambíguo, não registra", async () => {
      const c = await comecar();
      c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG);
      c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG);
      expect((await concluir(c)).tipo).toBe("nao-confirmado");
      expect(c.repositorio.registros).toHaveLength(0);
    });

    test("ignora arquivo da equipe, de outro nome ou de outro tamanho", async () => {
      const c = await comecar();
      c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG, {
        criadoPorApp: false,
      });
      c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG, {
        nome: "outra.jpg",
      });
      c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG, { tamanho: 99 });
      expect((await concluir(c)).tipo).toBe("nao-confirmado");
      expect(c.armazenamento.apagados).toEqual([]);
    });

    test("ignora o que foi criado antes do token", async () => {
      const c = await comecar();
      c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG, {
        criadoEm: new Date(AGORA_DE_TESTE.getTime() - 3_600_000),
      });
      expect((await concluir(c)).tipo).toBe("nao-confirmado");
    });
  });

  test("aceita criadoEm um pouco antes do iat (relógios diferentes)", async () => {
    const c = await comecar();
    const itemId = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG, {
      criadoEm: new Date(AGORA_DE_TESTE.getTime() - 60 * 1000),
    });
    expect((await concluir(c, itemId)).tipo).toBe("ok");
  });

  describe("item que já pertence a outro envio", () => {
    test("token novo com o itemId de um envio anterior é recusado (409), sem apagar", async () => {
      const c = await comecar();
      const itemA = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG);
      expect((await concluir(c, itemA)).tipo).toBe("ok");

      // Segundo envio do mesmo arquivo, logo depois; o upload não terminou.
      const b = await iniciarEnvio(c.deps, req, "loja-1", PEDIDO);
      if (b.tipo !== "ok") throw new Error("iniciar falhou");

      const r = await concluir(c, itemA, b.token);

      expect(r).toEqual({ tipo: "item-usado" });
      expect(c.armazenamento.apagados).toEqual([]);
      expect(c.armazenamento.itens.has(itemA)).toBe(true);
      expect(c.repositorio.registros).toHaveLength(1);
    });

    test("sem itemId, descarta o item que outro token já levou: não marca sucesso falso", async () => {
      const c = await comecar();
      const itemA = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG);
      await concluir(c, itemA);

      const b = await iniciarEnvio(c.deps, req, "loja-1", PEDIDO);
      if (b.tipo !== "ok") throw new Error("iniciar falhou");
      // O segundo upload nunca terminou: só existe o item do primeiro.
      const r = await concluir(c, undefined, b.token);

      expect(r.tipo).toBe("nao-confirmado");
      expect(c.repositorio.registros).toHaveLength(1);
    });

    test("sem itemId, com o item do primeiro e o do segundo, acha só o do segundo", async () => {
      const c = await comecar();
      const itemA = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG);
      await concluir(c, itemA);

      const b = await iniciarEnvio(c.deps, req, "loja-1", PEDIDO);
      if (b.tipo !== "ok") throw new Error("iniciar falhou");
      const itemB = c.armazenamento.simularEnvio(b.uploadUrl, BYTES_DE_JPEG);

      const r = await concluir(c, undefined, b.token);
      expect(r).toMatchObject({ tipo: "ok", nome: "foto 1.jpg" });
      expect(c.repositorio.registros.map((x) => x.itemId)).toEqual([
        itemA,
        itemB,
      ]);
    });

    test("repetir o concluir sem itemId depois de sucesso devolve o mesmo envio", async () => {
      const c = await comecar();
      c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG);
      const a = await concluir(c);
      const b = await concluir(c);
      expect(a.tipo).toBe("ok");
      expect(b).toEqual(a);
    });
  });

  test("429 depois do teto por associado, com chave própria", async () => {
    const c = await comecar();
    for (let i = 0; i < CONCLUIR_POR_HORA; i++) await concluir(c, "x");
    const r = await concluir(c, "x");
    expect(r.tipo).toBe("limite");
    expect(c.limitador.chaves).toContain("concluir:assoc-1");
    expect(CONCLUIR_POR_HORA).toBe(300);
  });

  test("falha do Graph propaga o erro (a rota responde 502)", async () => {
    const c = await comecar();
    const itemId = c.armazenamento.simularEnvio(c.uploadUrl, BYTES_DE_JPEG);
    c.armazenamento.falhaCom = new Error("https://graph/x");
    await expect(concluir(c, itemId)).rejects.toThrow();
  });
});
