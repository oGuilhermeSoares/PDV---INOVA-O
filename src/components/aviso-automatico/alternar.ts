import type {
  AcaoDoInterruptor,
  ResultadoDoInterruptor,
} from "@/lib/aviso-automatico/preferencia";

// A lógica do clique no interruptor, fora do componente para ser testada sem
// navegador. O estado só muda depois que a ação responde.

export const MENSAGEM_GENERICA =
  "Não foi possível alterar o aviso. Tente de novo.";

export type EstadoDoAviso = {
  ligado: boolean;
  salvando: boolean;
  erro?: string;
  /** Quem alterou por último e quando (ISO); vazio se ninguém mexeu. */
  alteracao: { em: string | null; por: string | null };
};

export async function alternarAviso(
  estado: EstadoDoAviso,
  acao: AcaoDoInterruptor,
  associadoId: string,
): Promise<EstadoDoAviso> {
  // Duplo clique: já tem um pedido em andamento.
  if (estado.salvando) return estado;

  let resposta: ResultadoDoInterruptor;
  try {
    resposta = await acao(associadoId, !estado.ligado);
  } catch {
    return { ...estado, salvando: false, erro: MENSAGEM_GENERICA };
  }
  if (!resposta.ok) {
    return { ...estado, salvando: false, erro: resposta.erro };
  }
  return {
    ligado: resposta.ligado,
    salvando: false,
    erro: undefined,
    alteracao: { em: resposta.alteradoEm, por: resposta.alteradoPor },
  };
}
