import { normalizarNomeDePasta } from "@/lib/importacao/normalizar";
import type { PastaDaLoja } from "@/lib/importacao/portas";

// Casa o nome da pasta da planilha com as subpastas de LOJAS ATENDIDAS (card
// #15). A comparação é exata sobre o nome normalizado, tolerando acento,
// maiúsculas e separadores. Não há casamento parcial: "Drogaria" não casa com
// "Drogaria Jumalti".

export type ResultadoDoCasamento =
  | { tipo: "casada"; pasta: PastaDaLoja }
  | { tipo: "nao-encontrada" }
  /** Duas ou mais subpastas têm o mesmo nome normalizado. */
  | { tipo: "ambigua"; quantas: number };

export function criarCasador(
  pastas: PastaDaLoja[],
): (nome: string) => ResultadoDoCasamento {
  const porNome = new Map<string, PastaDaLoja[]>();
  for (const pasta of pastas) {
    const chave = normalizarNomeDePasta(pasta.nome);
    porNome.set(chave, [...(porNome.get(chave) ?? []), pasta]);
  }

  return (nome) => {
    const chave = normalizarNomeDePasta(nome);
    const achadas = chave === "" ? undefined : porNome.get(chave);
    if (!achadas) return { tipo: "nao-encontrada" };
    if (achadas.length > 1) return { tipo: "ambigua", quantas: achadas.length };
    return { tipo: "casada", pasta: achadas[0] };
  };
}
