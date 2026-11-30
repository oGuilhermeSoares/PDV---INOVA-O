import "server-only";

import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

import { ehSecaoDeEnvio, type SecaoDeEnvio } from "@/lib/envios/secoes";

// O token do envio: o que o servidor decidiu no "iniciar" (loja, seção, pasta,
// nome e tamanho), assinado com HMAC-SHA256. O "concluir" só confia nele, nunca
// no que o navegador diz. É assinado, não cifrado: tem só ids internos, sem
// segredo, e o navegador não consegue alterá-lo.

const VERSAO = 1;
const VALIDADE_SEGUNDOS = 12 * 60 * 60;

export type PayloadDoEnvio = {
  v: 1;
  associadoId: string;
  lojaId: string;
  secao: SecaoDeEnvio;
  driveId: string;
  pastaItemId: string;
  nomeFinal: string;
  tamanho: number;
  ext: string;
  jti: string;
  /** Segundos desde 1970: criado e expira. */
  iat: number;
  exp: number;
};

export type DadosDoToken = Omit<PayloadDoEnvio, "v" | "jti" | "iat" | "exp">;

export type ResultadoDoToken =
  | { ok: true; payload: PayloadDoEnvio }
  | { ok: false; motivo: "invalido" | "expirado" };

export function validadeDoTokenSegundos(): number {
  return VALIDADE_SEGUNDOS;
}

/**
 * O token vale 12 h, ou até a sessão de envio do Graph vencer, o que vier
 * primeiro: não adianta um token mais longo que a sessão.
 */
export function criarPayload(
  dados: DadosDoToken,
  agora: Date,
  sessaoExpiraEm?: Date,
): PayloadDoEnvio {
  const iat = Math.floor(agora.getTime() / 1000);
  let exp = iat + VALIDADE_SEGUNDOS;
  if (sessaoExpiraEm) {
    const daSessao = Math.floor(sessaoExpiraEm.getTime() / 1000);
    if (Number.isFinite(daSessao) && daSessao > iat) {
      exp = Math.min(exp, daSessao);
    }
  }
  return { v: VERSAO, ...dados, jti: randomUUID(), iat, exp };
}

function assinar(corpo: string, segredo: string): Buffer {
  return createHmac("sha256", segredo).update(corpo).digest();
}

export function assinarToken(payload: PayloadDoEnvio, segredo: string): string {
  const corpo = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  return `${corpo}.${assinar(corpo, segredo).toString("base64url")}`;
}

const texto = (v: unknown): v is string => typeof v === "string" && v !== "";
const inteiro = (v: unknown): v is number => Number.isInteger(v);

function ehPayload(valor: unknown): valor is PayloadDoEnvio {
  if (typeof valor !== "object" || valor === null) return false;
  const p = valor as Record<string, unknown>;
  return (
    p.v === VERSAO &&
    texto(p.associadoId) &&
    texto(p.lojaId) &&
    ehSecaoDeEnvio(p.secao) &&
    texto(p.driveId) &&
    texto(p.pastaItemId) &&
    texto(p.nomeFinal) &&
    inteiro(p.tamanho) &&
    texto(p.ext) &&
    texto(p.jti) &&
    inteiro(p.iat) &&
    inteiro(p.exp)
  );
}

export function verificarToken(
  token: string,
  segredo: string,
  agora: Date,
): ResultadoDoToken {
  const partes = token.split(".");
  if (partes.length !== 2 || !partes[0] || !partes[1]) {
    return { ok: false, motivo: "invalido" };
  }
  const [corpo, recebida] = partes;
  const esperada = assinar(corpo, segredo);
  const dada = Buffer.from(recebida, "base64url");
  if (dada.length !== esperada.length || !timingSafeEqual(dada, esperada)) {
    return { ok: false, motivo: "invalido" };
  }

  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(corpo, "base64url").toString("utf8"));
  } catch {
    return { ok: false, motivo: "invalido" };
  }
  if (!ehPayload(payload)) return { ok: false, motivo: "invalido" };
  if (Math.floor(agora.getTime() / 1000) >= payload.exp) {
    return { ok: false, motivo: "expirado" };
  }
  return { ok: true, payload };
}
