/** Escapa texto para entrar com segurança no HTML do e-mail. */
export function escaparHtml(valor: string): string {
  return valor
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Escapa o texto e transforma quebras de linha em `<br>`. */
export function paragrafoHtml(valor: string): string {
  return escaparHtml(valor.trim()).replace(/\r?\n/g, "<br>");
}

/**
 * Mascara um e-mail para exibir ou registrar sem expor o endereço inteiro.
 * `joao.silva@gmail.com` → `jo***@gmail.com`.
 */
export function mascararEmail(email: string): string {
  const arroba = email.lastIndexOf("@");
  if (arroba <= 0) return "***";
  const usuario = email.slice(0, arroba);
  const dominio = email.slice(arroba + 1);
  // Usuário de 1 caractere não mostra nada dele: seria o endereço inteiro.
  const visivel =
    usuario.length === 1
      ? ""
      : usuario.length === 2
        ? usuario.slice(0, 1)
        : usuario.slice(0, 2);
  return `${visivel}***@${dominio}`;
}

// Quebras de linha, controles (C0 e C1), separadores de linha do Unicode e os
// caracteres de direção do texto (U+202A-U+202E, U+2066-U+2069), que forjam
// linhas ou disfarçam o que o texto diz.
const PERIGOSOS =
  /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g;

/**
 * Deixa um texto vindo do associado numa linha só, segura para o assunto e
 * para o texto simples: perigosos viram espaço, e os espaços se juntam.
 */
export function linhaSimples(valor: string): string {
  return valor.replace(PERIGOSOS, " ").replace(/\s+/g, " ").trim();
}

/** Corta em `maximo` caracteres, com "…" no fim se cortou. */
export function cortar(valor: string, maximo: number): string {
  const letras = Array.from(valor);
  if (letras.length <= maximo) return valor;
  return `${letras
    .slice(0, maximo - 1)
    .join("")
    .trimEnd()}…`;
}
