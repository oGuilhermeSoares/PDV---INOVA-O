import { ehInterno } from "@/lib/acesso-a-arquivos/interno";
import type { MudancaDeItem } from "@/lib/aviso-automatico/portas";

// O que conta como "arquivo novo" (card #18): só o arquivo CRIADO. Editar,
// renomear fora do lote e mover para dentro da pasta não avisam.

const normalizar = (texto: string): string =>
  texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toLowerCase();

/** Arquivos que o sistema ou o Office criam sozinhos: nunca avisam. */
export function ehArquivoDeSistema(nome: string): boolean {
  const n = normalizar(nome);
  return (
    n.startsWith("~$") ||
    n.startsWith(".~lock.") ||
    n === "thumbs.db" ||
    n === "desktop.ini" ||
    n === ".ds_store" ||
    n.startsWith("._") ||
    n.endsWith(".tmp")
  );
}

/**
 * A pasta `Interno` é só da equipe, em qualquer nível. É a MESMA regra do #12
 * (`acesso-a-arquivos/interno`): o aviso nunca pode citar o que o associado
 * não consegue abrir.
 */
export const ehPastaInterna = ehInterno;

export type ClasseDaMudanca = "novo" | "apagado" | "renomeado" | "ignorar";

/**
 * - `novo`: arquivo criado depois do último delta (menos a margem, porque o
 *   relógio do SharePoint e o do cron não batem).
 * - `apagado`: sai do lote.
 * - `renomeado`: arquivo mais antigo que mudou (renome, edição, movimento).
 *   Não avisa; só atualiza o nome (ou tira do lote) se já estiver num lote.
 * - `ignorar`: pasta, arquivo de sistema ou enviado pelo associado.
 */
export function classificarMudanca(
  mudanca: MudancaDeItem,
  opcoes: { desde: Date; margemMs: number },
): ClasseDaMudanca {
  if (mudanca.apagado) return "apagado";
  if (mudanca.ehPasta) return "ignorar";
  if (mudanca.criadoPorApp) return "ignorar";
  if (ehArquivoDeSistema(mudanca.nome)) return "ignorar";
  const limite = opcoes.desde.getTime() - opcoes.margemMs;
  return mudanca.criadoEm.getTime() >= limite ? "novo" : "renomeado";
}
