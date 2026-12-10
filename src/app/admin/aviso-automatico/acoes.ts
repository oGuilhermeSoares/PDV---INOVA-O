"use server";

import {
  criarLeitorDeAssociados,
  criarLeitorDeSessaoDoAdmin,
  criarPreferenciasDeAviso,
} from "@/lib/aviso-automatico/dependencias";
import {
  criarAcaoDeInterruptor,
  type ResultadoDoInterruptor,
} from "@/lib/aviso-automatico/preferencia";

// A server action do interruptor "Aviso automático de material novo". As
// fábricas são chamadas a cada pedido: enquanto o #5/#6 não existem, elas
// lançam e a ação responde 503, sem derrubar a tela.

const acao = criarAcaoDeInterruptor({
  sessao: { ler: async () => criarLeitorDeSessaoDoAdmin().ler() },
  preferencias: {
    ler: async (associadoId) => criarPreferenciasDeAviso().ler(associadoId),
    gravar: async (associadoId, ligado, por, em) =>
      criarPreferenciasDeAviso().gravar(associadoId, ligado, por, em),
  },
  associados: {
    paraAviso: async (associadoId) =>
      criarLeitorDeAssociados().paraAviso(associadoId),
  },
  agora: () => new Date(),
});

export async function alterarAvisoAutomatico(
  associadoId: string,
  ligado: boolean,
): Promise<ResultadoDoInterruptor> {
  return acao(associadoId, ligado);
}
