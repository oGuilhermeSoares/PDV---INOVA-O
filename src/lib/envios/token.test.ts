import { describe, expect, test } from "vitest";

import {
  assinarToken,
  criarPayload,
  validadeDoTokenSegundos,
  verificarToken,
} from "@/lib/envios/token";

const SEGREDO = "s".repeat(40);
const AGORA = new Date("2026-11-27T12:00:00Z");
const AGORA_DE_TESTE_MS = AGORA.getTime();

const dados = {
  associadoId: "assoc-1",
  lojaId: "loja-1",
  secao: "depois" as const,
  driveId: "drive-1",
  pastaItemId: "pasta-1",
  nomeFinal: "foto.jpg",
  tamanho: 1234,
  ext: "jpg",
};

describe("token do envio", () => {
  test("assina e verifica", () => {
    const payload = criarPayload(dados, AGORA);
    const token = assinarToken(payload, SEGREDO);
    const r = verificarToken(token, SEGREDO, AGORA);
    expect(r).toEqual({ ok: true, payload });
    expect(payload.v).toBe(1);
    expect(payload.exp - payload.iat).toBe(validadeDoTokenSegundos());
    expect(payload.jti).toMatch(/\S{8,}/);
  });

  test("a expiração é a menor entre a sessão e as 12 h", () => {
    const iat = Math.floor(AGORA_DE_TESTE_MS / 1000);
    const curta = criarPayload(
      dados,
      AGORA,
      new Date(AGORA.getTime() + 600_000),
    );
    expect(curta.exp).toBe(iat + 600);
    const longa = criarPayload(
      dados,
      AGORA,
      new Date(AGORA.getTime() + 999_999_999),
    );
    expect(longa.exp - longa.iat).toBe(validadeDoTokenSegundos());
    // Uma data inválida ou já vencida não encurta o token a zero.
    expect(criarPayload(dados, AGORA, new Date("x")).exp - iat).toBe(
      validadeDoTokenSegundos(),
    );
  });

  test("cada token tem um jti próprio", () => {
    expect(criarPayload(dados, AGORA).jti).not.toBe(
      criarPayload(dados, AGORA).jti,
    );
  });

  test("recusa assinatura errada, segredo errado e lixo", () => {
    const token = assinarToken(criarPayload(dados, AGORA), SEGREDO);
    expect(verificarToken(token, "x".repeat(40), AGORA)).toEqual({
      ok: false,
      motivo: "invalido",
    });
    for (const lixo of ["", "abc", "a.b.c", ".", "a."]) {
      expect(verificarToken(lixo, SEGREDO, AGORA).ok).toBe(false);
    }
  });

  test("recusa payload adulterado mantendo a assinatura", () => {
    const token = assinarToken(criarPayload(dados, AGORA), SEGREDO);
    const [corpo, assinatura] = token.split(".");
    const adulterado = JSON.parse(
      Buffer.from(corpo, "base64url").toString("utf8"),
    );
    adulterado.lojaId = "loja-2";
    const novo = `${Buffer.from(JSON.stringify(adulterado)).toString("base64url")}.${assinatura}`;
    expect(verificarToken(novo, SEGREDO, AGORA).ok).toBe(false);
  });

  test("recusa token expirado", () => {
    const token = assinarToken(criarPayload(dados, AGORA), SEGREDO);
    const depois = new Date(
      AGORA.getTime() + (validadeDoTokenSegundos() + 1) * 1000,
    );
    expect(verificarToken(token, SEGREDO, depois)).toEqual({
      ok: false,
      motivo: "expirado",
    });
  });

  test("recusa versão desconhecida, mesmo bem assinada", () => {
    const payload = { ...criarPayload(dados, AGORA), v: 2 };
    const token = assinarToken(payload as never, SEGREDO);
    expect(verificarToken(token, SEGREDO, AGORA)).toEqual({
      ok: false,
      motivo: "invalido",
    });
  });

  test("recusa payload bem assinado mas com campos faltando", () => {
    const sem: Record<string, unknown> = { ...criarPayload(dados, AGORA) };
    delete sem.nomeFinal;
    const token = assinarToken(sem as never, SEGREDO);
    expect(verificarToken(token, SEGREDO, AGORA).ok).toBe(false);
  });
});
