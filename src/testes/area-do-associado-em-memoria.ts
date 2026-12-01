import type { PastaLigada } from "@/lib/acesso-a-arquivos/portas";
import type {
  LeitorDeConteudo,
  LojaDoAssociado,
  LojasDoAssociado,
} from "@/lib/area-do-associado/portas";
import type { PastaDaLoja } from "@/lib/loja";

// Dublês em memória da área do associado (card #11), só para os testes. As
// versões de verdade vêm dos cards #4, #5/#8 e #6/#10. A sessão reaproveita
// `criarLeitorDeSessaoEmMemoria` do card #12.

/** As lojas de cada associado; `falhar` simula o banco fora do ar. */
export function criarLojasEmMemoria(
  porAssociado: Record<string, LojaDoAssociado[]>,
): LojasDoAssociado & { falhar: boolean; consultas: string[] } {
  const lojas = {
    falhar: false,
    consultas: [] as string[],
    async lojasDoAssociado(associadoId: string) {
      lojas.consultas.push(associadoId);
      if (lojas.falhar) throw new Error("banco fora do ar");
      return porAssociado[associadoId] ?? [];
    },
  };
  return lojas;
}

/**
 * O conteúdo de cada pasta, indexado por `PastaLigada.itemId`. Registra as
 * pastas pedidas em `chamadas`; `falhar` simula o Graph fora do ar.
 */
export function criarLeitorDeConteudoEmMemoria(
  porPasta: Record<string, PastaDaLoja[]>,
): LeitorDeConteudo & { falhar: Error | null; chamadas: PastaLigada[] } {
  const leitor = {
    falhar: null as Error | null,
    chamadas: [] as PastaLigada[],
    async listarPastasDaLoja(pasta: PastaLigada) {
      leitor.chamadas.push(pasta);
      if (leitor.falhar) throw leitor.falhar;
      return porPasta[pasta.itemId] ?? [];
    },
  };
  return leitor;
}
