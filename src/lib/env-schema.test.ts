import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "vitest";

import { envSchema, formatarErrosEnv } from "@/lib/env-schema";

const minimo = {
  DATABASE_URL: "postgresql://portal_pdv:portal_pdv@localhost:5432/portal_pdv",
  APP_URL: "http://localhost:3000",
  NODE_ENV: "development",
};

describe("envSchema", () => {
  test("aceita o mínimo obrigatório", () => {
    expect(envSchema.safeParse(minimo).success).toBe(true);
  });

  test("recusa DATABASE_URL ausente e informa o nome", () => {
    const semBanco: Partial<typeof minimo> = { ...minimo };
    delete semBanco.DATABASE_URL;
    const resultado = envSchema.safeParse(semBanco);

    expect(resultado.success).toBe(false);
    if (!resultado.success) {
      expect(formatarErrosEnv(resultado.error.issues)).toContain(
        "DATABASE_URL",
      );
    }
  });

  test("recusa DATABASE_URL vazia", () => {
    const resultado = envSchema.safeParse({ ...minimo, DATABASE_URL: "" });

    expect(resultado.success).toBe(false);
  });

  test("EMAIL_CAIXA_SETOR é opcional, mas precisa ser um e-mail quando vem", () => {
    expect(envSchema.safeParse(minimo).success).toBe(true);
    expect(
      envSchema.safeParse({ ...minimo, EMAIL_CAIXA_SETOR: "pdv@x.com.br" })
        .success,
    ).toBe(true);
    expect(
      envSchema.safeParse({ ...minimo, EMAIL_CAIXA_SETOR: "nao-e-email" })
        .success,
    ).toBe(false);
  });

  test("trata opcional vazia como ausente", () => {
    const resultado = envSchema.safeParse({ ...minimo, ENTRA_CLIENT_ID: "" });

    expect(resultado.success).toBe(true);
    if (resultado.success) {
      expect(resultado.data.ENTRA_CLIENT_ID).toBeUndefined();
    }
  });

  test("recusa AUTH_SECRET curto", () => {
    const resultado = envSchema.safeParse({ ...minimo, AUTH_SECRET: "curto" });

    expect(resultado.success).toBe(false);
  });

  test("recusa ENVIO_SEGREDO curto e aceita ausente", () => {
    expect(
      envSchema.safeParse({ ...minimo, ENVIO_SEGREDO: "curto" }).success,
    ).toBe(false);
    expect(envSchema.safeParse(minimo).success).toBe(true);
    expect(
      envSchema.safeParse({ ...minimo, ENVIO_SEGREDO: "e".repeat(32) }).success,
    ).toBe(true);
  });

  test("REGISTRO_ACESSOS_MESES e CRON_SECRET são opcionais", () => {
    const resultado = envSchema.safeParse(minimo);
    expect(resultado.success).toBe(true);
    if (resultado.success) {
      expect(resultado.data.REGISTRO_ACESSOS_MESES).toBeUndefined();
      expect(resultado.data.CRON_SECRET).toBeUndefined();
    }
  });

  test("REGISTRO_ACESSOS_MESES vira número de 1 a 60", () => {
    const com = (valor: string) =>
      envSchema.safeParse({ ...minimo, REGISTRO_ACESSOS_MESES: valor });
    const ok = com("12");
    expect(ok.success && ok.data.REGISTRO_ACESSOS_MESES).toBe(12);
    expect(com("1").success).toBe(true);
    expect(com("60").success).toBe(true);
    for (const ruim of ["0", "61", "-1", "1.5", "doze"]) {
      expect(com(ruim).success, ruim).toBe(false);
    }
  });

  test("REGISTRO_ACESSOS_MESES vazio conta como ausente", () => {
    const resultado = envSchema.safeParse({
      ...minimo,
      REGISTRO_ACESSOS_MESES: "",
    });
    expect(resultado.success).toBe(true);
  });

  test("CRON_SECRET exige 32 caracteres ou mais, sem espaço", () => {
    const com = (valor: string) =>
      envSchema.safeParse({ ...minimo, CRON_SECRET: valor }).success;
    expect(com("curto")).toBe(false);
    expect(com("x".repeat(16))).toBe(false);
    expect(com("x".repeat(31))).toBe(false);
    expect(com(`${"a".repeat(20)} ${"b".repeat(20)}`)).toBe(false);
    expect(com("a".repeat(32))).toBe(true);
    expect(com("0123456789abcdef".repeat(4))).toBe(true);
  });

  test("as variáveis do aviso automático são opcionais", () => {
    const resultado = envSchema.safeParse(minimo);
    expect(resultado.success).toBe(true);
    if (resultado.success) {
      expect(resultado.data.AVISO_AUTOMATICO_DESTINO).toBeUndefined();
      expect(resultado.data.AVISO_AUTOMATICO_SILENCIO_MINUTOS).toBeUndefined();
      expect(
        resultado.data.AVISO_AUTOMATICO_ESPERA_MAXIMA_MINUTOS,
      ).toBeUndefined();
    }
  });

  test("AVISO_AUTOMATICO_DESTINO aceita só associado, equipe ou desligado", () => {
    const com = (valor: string) =>
      envSchema.safeParse({ ...minimo, AVISO_AUTOMATICO_DESTINO: valor })
        .success;
    for (const ok of ["associado", "equipe", "desligado"]) {
      expect(com(ok), ok).toBe(true);
    }
    for (const ruim of ["Equipe", "todos", "ligado", "1"]) {
      expect(com(ruim), ruim).toBe(false);
    }
    expect(com("")).toBe(true);
  });

  test("AVISO_AUTOMATICO_SILENCIO_MINUTOS é um inteiro de 5 a 1440", () => {
    const com = (valor: string) =>
      envSchema.safeParse({
        ...minimo,
        AVISO_AUTOMATICO_SILENCIO_MINUTOS: valor,
      });
    const ok = com("60");
    expect(ok.success && ok.data.AVISO_AUTOMATICO_SILENCIO_MINUTOS).toBe(60);
    expect(com("5").success).toBe(true);
    expect(com("1440").success).toBe(true);
    for (const ruim of ["4", "1441", "0", "-5", "1.5", "uma hora"]) {
      expect(com(ruim).success, ruim).toBe(false);
    }
  });

  test("AVISO_AUTOMATICO_ESPERA_MAXIMA_MINUTOS é um inteiro de 60 a 2880", () => {
    const com = (valor: string) =>
      envSchema.safeParse({
        ...minimo,
        AVISO_AUTOMATICO_ESPERA_MAXIMA_MINUTOS: valor,
      });
    const ok = com("480");
    expect(ok.success && ok.data.AVISO_AUTOMATICO_ESPERA_MAXIMA_MINUTOS).toBe(
      480,
    );
    expect(com("60").success).toBe(true);
    expect(com("2880").success).toBe(true);
    for (const ruim of ["59", "2881", "-60", "90.5", "oito horas"]) {
      expect(com(ruim).success, ruim).toBe(false);
    }
  });

  test("as variáveis de minutos só aceitam inteiro decimal", () => {
    const com = (chave: string, valor: string) =>
      envSchema.safeParse({ ...minimo, [chave]: valor }).success;
    for (const ruim of ["1e3", "0x3C", "6e1", "+60", " 6 0", "60.0"]) {
      expect(com("AVISO_AUTOMATICO_SILENCIO_MINUTOS", ruim), ruim).toBe(false);
    }
    for (const ruim of ["1e3", "0x78", "+480", "480.0"]) {
      expect(com("AVISO_AUTOMATICO_ESPERA_MAXIMA_MINUTOS", ruim), ruim).toBe(
        false,
      );
    }
  });

  test("variável do aviso só com espaços conta como ausente", () => {
    for (const chave of [
      "AVISO_AUTOMATICO_DESTINO",
      "AVISO_AUTOMATICO_SILENCIO_MINUTOS",
      "AVISO_AUTOMATICO_ESPERA_MAXIMA_MINUTOS",
    ]) {
      const r = envSchema.safeParse({ ...minimo, [chave]: "   " });
      expect(r.success, chave).toBe(true);
      expect(
        (r.success && (r.data as Record<string, unknown>)[chave]) ?? undefined,
      ).toBeUndefined();
    }
  });

  test(".env.example tem exatamente as chaves do schema", () => {
    const exemplo = readFileSync(join(process.cwd(), ".env.example"), "utf8");
    const chavesExemplo = exemplo
      .split(/\r?\n/)
      .map((linha) => linha.match(/^([A-Z][A-Z0-9_]*)=/)?.[1])
      .filter((chave): chave is string => Boolean(chave))
      .sort();

    expect(chavesExemplo).toEqual(Object.keys(envSchema.shape).sort());
  });
});
