// A pasta "Interno" (rascunhos da equipe) nunca aparece para o associado. Este
// critério é único: a checagem de acesso (card #12) e a montagem das seções da
// loja (card #11) usam a mesma função. Módulo puro, sem `server-only`.

/**
 * Só letras e números, sem maiúsculas, acentos, caracteres invisíveis nem
 * formas de largura total: "Interno ", "Interno.", "_Interno", "Inter" +
 * U+200B + "no" e "Ｉｎｔｅｒｎｏ" = "interno". "Internos" e "Interno (2)"
 * continuam diferentes de "interno".
 */
export function chave(nome: string): string {
  return nome
    .normalize("NFKD")
    .replace(/[\p{Diacritic}\p{Default_Ignorable_Code_Point}]/gu, "")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase();
}

export const ehInterno = (nome: string): boolean => chave(nome) === "interno";
