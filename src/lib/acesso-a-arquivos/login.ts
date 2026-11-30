import { itemIdValido } from "@/lib/acesso-a-arquivos/item-id";

// O que fazer com quem pede um arquivo sem sessão (o card #10 faz o login).

/**
 * O pedido é uma navegação (o associado clicou no link ou abriu a aba)? Então
 * vale mandar para o login. `img` e `video` são subrecursos: lá, redirecionar
 * para uma página de login só carrega HTML na tag, e a resposta certa é 401.
 */
export function ehNavegacao(request: Request): boolean {
  const modo = request.headers.get("sec-fetch-mode");
  if (modo !== null) return modo === "navigate";
  return (request.headers.get("accept") ?? "").includes("text/html");
}

/** `/entrar?voltar=/arquivos/<id>/ver`: volta ao arquivo depois do login. */
export function urlDeLogin(itemId: string, acao: "ver" | "baixar"): string {
  const volta = `/arquivos/${encodeURIComponent(itemId)}/${acao}`;
  return `/entrar?voltar=${encodeURIComponent(volta)}`;
}

const VOLTAR_PERMITIDO = /^\/arquivos\/([^/?#\\]{1,400})\/(?:ver|baixar)$/;

/**
 * Valida o `voltar` da URL de login (o card #10 usa). Só aceita as rotas de
 * `ver` e `baixar` do próprio portal; qualquer outra coisa vira `null`, para
 * o login nunca mandar o usuário para fora (open redirect).
 */
export function voltarSeguro(valor: string | null | undefined): string | null {
  if (!valor) return null;
  const partes = VOLTAR_PERMITIDO.exec(valor);
  if (!partes?.[1]) return null;
  try {
    return itemIdValido(decodeURIComponent(partes[1])) ? valor : null;
  } catch {
    return null;
  }
}
