import "server-only";

import { chave } from "@/lib/loja";

// A tabela única que liga a seção do envio à pasta da loja no SharePoint.
// Se a Camila decidir por uma pasta "Enviadas pelo associado", é só trocar
// aqui (veja docs/cards/20-envio-fotos-videos.md). O `chave` vem de `loja.ts`,
// que tem a sua própria tabela (`CONHECIDAS`); unificar as duas fica para depois
// do merge do #17.

export type SecaoDeEnvio = "antes" | "depois";

type Regra = { pasta: string; titulo: string };

const SECOES: Record<SecaoDeEnvio, Regra> = {
  antes: { pasta: "Fotos antes", titulo: "Fotos antes" },
  depois: { pasta: "Fotos Depois", titulo: "Fotos depois" },
};

/** Derivada de `SECOES`: não há segunda tabela para esquecer de trocar. */
export const PASTA_DA_SECAO = Object.fromEntries(
  Object.entries(SECOES).map(([secao, { pasta }]) => [secao, pasta]),
) as Record<SecaoDeEnvio, string>;

export function ehSecaoDeEnvio(valor: unknown): valor is SecaoDeEnvio {
  return typeof valor === "string" && Object.hasOwn(SECOES, valor);
}

/** O mesmo critério da tela da loja: sem acento, caixa nem espaço nas pontas. */
export function pastaDaSecaoCorresponde(
  nomeDaPasta: string,
  secao: SecaoDeEnvio,
): boolean {
  return chave(nomeDaPasta) === chave(SECOES[secao].pasta);
}

/** O nome da seção no aviso que a equipe recebe. */
export function tituloDaSecao(secao: SecaoDeEnvio): string {
  return SECOES[secao].titulo;
}
