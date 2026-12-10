import {
  resolverLeitor,
  type FonteDoLeitor,
} from "@/lib/registro-de-acessos/historico";
import {
  formatarUltimoAcesso,
  type UltimoAcessoFormatado,
} from "@/lib/registro-de-acessos/ultimo-acesso";

/**
 * O último acesso de cada associado da lista do admin (card #7), com UMA
 * chamada ao leitor para todos os ids (sem consulta por linha). Vale o mais
 * recente entre login e arquivo aberto ou baixado. Se o leitor falha,
 * `indisponivel`: a lista não mostra "Nunca acessou" por engano.
 */
export async function carregarUltimosAcessos(
  fonte: FonteDoLeitor,
  associadoIds: string[],
  agora: Date = new Date(),
): Promise<{
  porAssociado: Record<string, UltimoAcessoFormatado>;
  indisponivel: boolean;
}> {
  const ids = [...new Set(associadoIds)];
  if (ids.length === 0) return { porAssociado: {}, indisponivel: false };
  try {
    const leitor = await resolverLeitor(fonte);
    const datas = await leitor.ultimoAcessoPorAssociado(ids);
    const porAssociado: Record<string, UltimoAcessoFormatado> = {};
    for (const id of ids) {
      porAssociado[id] = formatarUltimoAcesso(
        Object.hasOwn(datas, id) ? datas[id] : null,
        agora,
      );
    }
    return { porAssociado, indisponivel: false };
  } catch {
    return { porAssociado: {}, indisponivel: true };
  }
}
