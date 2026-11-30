import type { TamanhoDeMiniatura } from "@/lib/acesso-a-arquivos/miniatura";

// Os endereços protegidos de um arquivo (card #12). Módulo puro: as telas
// (inclusive as de cliente) montam o link por aqui, e nunca apontam para o
// SharePoint.

export type AcaoDoArquivo = "ver" | "baixar" | "miniatura";

/** `/arquivos/<id>/ver`, `/baixar` ou `/miniatura?tamanho=...`. */
export function urlDoArquivo(
  itemId: string,
  acao: AcaoDoArquivo,
  tamanho?: TamanhoDeMiniatura,
): string {
  const base = `/arquivos/${encodeURIComponent(itemId)}/${acao}`;
  return acao === "miniatura" && tamanho ? `${base}?tamanho=${tamanho}` : base;
}
