import { createHash } from "node:crypto";

import type { Previa } from "@/lib/importacao/tipos";

/**
 * A impressão da prévia (card #15): SHA-256 dos bytes do arquivo e do resultado
 * da prévia (cada linha, com o motivo e a pasta casada). A confirmação refaz a
 * análise e só grava se a impressão for a mesma; assim, uma planilha trocada,
 * uma pasta renomeada ou um CNPJ cadastrado no meio do caminho não passam.
 */
export function calcularImpressao(
  bytes: Uint8Array,
  previa: Omit<Previa, "impressao">,
): string {
  const arquivo = createHash("sha256").update(bytes).digest("hex");
  return createHash("sha256")
    .update(arquivo)
    .update("\n")
    .update(JSON.stringify(previa))
    .digest("hex");
}
