import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

// Mesmo código do #16, unificar depois do merge. Autoriza as rotas de cron:
// a hospedagem manda `Authorization: Bearer <CRON_SECRET>`.

/**
 * Compara em tempo constante: os dois lados viram um hash do mesmo tamanho
 * antes de `timingSafeEqual`, então o tamanho do segredo não vaza.
 */
export function segredoConfere(recebido: string, esperado: string): boolean {
  const a = createHash("sha256").update(recebido).digest();
  const b = createHash("sha256").update(esperado).digest();
  return timingSafeEqual(a, b);
}

export function tokenDoCabecalho(request: Request): string | null {
  const valor = request.headers.get("authorization");
  const partes = /^bearer\s+(\S+)$/i.exec(valor?.trim() ?? "");
  return partes ? partes[1] : null;
}
