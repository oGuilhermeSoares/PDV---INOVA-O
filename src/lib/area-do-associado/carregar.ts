import "server-only";

import { urlDoArquivo } from "@/lib/acesso-a-arquivos/urls";
import { nomeDoErro } from "@/lib/acesso-a-arquivos/nome-do-erro";
import type {
  DependenciasDaArea,
  LojaDoAssociado,
} from "@/lib/area-do-associado/portas";
import { prepararSecoes } from "@/lib/area-do-associado/preparar-pastas";
import type { SecaoDaLoja } from "@/lib/loja";

// O que a tela da loja mostra (card #11). A regra de segurança: o associado vem
// SÓ da sessão; o id da loja que vem da URL é só um pedido, procurado entre as
// lojas desse associado. A pasta lida é a da loja encontrada, nunca a da URL.

export type AreaDoAssociado =
  | { tipo: "sem-sessao" }
  | { tipo: "nao-e-associado" }
  | { tipo: "sem-lojas" }
  /** Loja de outro associado ou que não existe: a mesma resposta, 404. */
  | { tipo: "loja-nao-encontrada" }
  | {
      tipo: "ok";
      loja: LojaDoAssociado;
      lojas: LojaDoAssociado[];
      secoes: SecaoDaLoja[];
      /** O SharePoint não respondeu: a tela mostra o aviso, sem seções. */
      erro: boolean;
    };

/** Quanto tempo esperar o SharePoint antes de mostrar o aviso de erro. */
export const TEMPO_DA_LEITURA_MS = 15_000;

const porNome = (a: LojaDoAssociado, b: LojaDoAssociado) =>
  a.nome.localeCompare(b.nome, "pt-BR", { numeric: true });

/**
 * Lê as pastas da loja com prazo, mesmo que a porta ignore o `AbortSignal`,
 * lance de forma síncrona ou devolva algo que não é Promise. O timer nasce e
 * morre aqui dentro: nenhuma saída deixa timer pendente nem rejeição solta.
 */
async function lerPastas(
  deps: DependenciasDaArea,
  loja: LojaDoAssociado,
): Promise<
  Awaited<ReturnType<DependenciasDaArea["conteudo"]["listarPastasDaLoja"]>>
> {
  const controle = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const esgotou = new Promise<never>((_, rejeitar) => {
      timer = setTimeout(() => {
        controle.abort();
        const erro = new Error("Tempo da leitura esgotado.");
        erro.name = "TempoEsgotado";
        rejeitar(erro);
      }, TEMPO_DA_LEITURA_MS);
    });
    // Se a leitura vencer, o prazo é cancelado e nunca rejeita; se perder, a
    // leitura tardia não pode virar rejeição solta.
    esgotou.catch(() => {});
    const leitura = Promise.resolve().then(() =>
      deps.conteudo.listarPastasDaLoja(loja.pasta, controle.signal),
    );
    leitura.catch(() => {});
    return await Promise.race([leitura, esgotou]);
  } finally {
    clearTimeout(timer);
    controle.abort();
  }
}

/**
 * Falha da sessão ou do banco (lojas do associado) sobe para o `error.tsx`.
 * Falha do SharePoint não: a tela abre com `erro: true`, e o log leva só o
 * nome do erro (nunca URL, token nem mensagem).
 */
export async function carregarAreaDoAssociado(
  deps: DependenciasDaArea,
  request: Request,
  lojaIdPedida?: string,
): Promise<AreaDoAssociado> {
  const sessao = await deps.sessao.ler(request);
  if (!sessao) return { tipo: "sem-sessao" };
  // Só "associado" com id em texto. Admin e qualquer outra forma não chegam ao
  // banco: no Prisma, `where: { associadoId: undefined }` devolveria tudo.
  if (
    sessao.tipo !== "associado" ||
    typeof sessao.associadoId !== "string" ||
    sessao.associadoId === ""
  ) {
    return { tipo: "nao-e-associado" };
  }

  const lojas = [
    ...(await deps.lojas.lojasDoAssociado(sessao.associadoId)),
  ].sort(porNome);
  if (lojas.length === 0) return { tipo: "sem-lojas" };

  const loja =
    lojaIdPedida === undefined
      ? lojas[0]
      : lojas.find((candidata) => candidata.id === lojaIdPedida);
  if (!loja) return { tipo: "loja-nao-encontrada" };

  let pastas;
  try {
    pastas = await lerPastas(deps, loja);
  } catch (e) {
    console.warn(
      JSON.stringify({
        origem: "area-do-associado",
        evento: "erro-ao-ler-a-loja",
        erro: nomeDoErro(e),
      }),
    );
    return { tipo: "ok", loja, lojas, secoes: [], erro: true };
  }
  // Fora do try: um bug nosso aqui vai ao error.tsx, não vira "SharePoint fora do ar".
  const secoes = prepararSecoes(pastas, (id) => urlDoArquivo(id, "ver"));
  return { tipo: "ok", loja, lojas, secoes, erro: false };
}
