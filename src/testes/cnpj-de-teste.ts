import { validarCnpj } from "@/lib/cnpj";

/**
 * Um CNPJ válido (14 caracteres, normalizado) para os testes: completa os dois
 * dígitos verificadores de uma base de 12 caracteres. Sem base, usa o número
 * `n` com a filial 0001.
 */
export function cnpjDeTeste(n: number | string): string {
  const base = typeof n === "number" ? `${String(n).padStart(8, "0")}0001` : n;
  for (let dv = 0; dv < 100; dv++) {
    const candidato = `${base}${String(dv).padStart(2, "0")}`;
    if (validarCnpj(candidato).valido) return candidato;
  }
  throw new Error(`não existe CNPJ válido com a base ${base}`);
}
