import "server-only";

import { headers } from "next/headers";

import { DependenciasNaoConfiguradas } from "@/lib/acesso-a-arquivos/portas";
import {
  carregarAreaDoAssociado,
  type AreaDoAssociado,
} from "@/lib/area-do-associado/carregar";
import { obterDependenciasDaArea } from "@/lib/area-do-associado/dependencias";

/**
 * Liga as páginas da loja ao `carregarAreaDoAssociado`. A sessão lê a
 * requisição (`LeitorDeSessao.ler(request)`): num Server Component não há
 * `Request`, então ela é montada com os cabeçalhos do pedido (os cookies vão
 * neles). Sem os cards #4, #5/#8 e #6/#10, devolve "indisponivel" em vez de
 * quebrar a página.
 */
export async function carregarParaAPagina(
  lojaIdPedida?: string,
): Promise<AreaDoAssociado | { tipo: "indisponivel" }> {
  try {
    // Os cabeçalhos primeiro: ler `headers()` é o que torna a página dinâmica.
    // Se as dependências falhassem antes, o build guardaria "indisponível"
    // como página estática.
    const cabecalhos = await headers();
    const deps = await obterDependenciasDaArea();
    const request = new Request("http://portal.local/", {
      headers: cabecalhos,
    });
    return await carregarAreaDoAssociado(deps, request, lojaIdPedida);
  } catch (e) {
    if (e instanceof DependenciasNaoConfiguradas) {
      return { tipo: "indisponivel" };
    }
    throw e;
  }
}
