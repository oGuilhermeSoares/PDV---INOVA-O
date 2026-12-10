import type {
  AncestralDoItem,
  ArmazenamentoDeLeitura,
  DependenciasDeAcesso,
  ItemDoArmazenamento,
  LeitorDeSessao,
  MiniaturaDoGraph,
  PastaLigada,
  Sessao,
  TamanhoDoGraph,
  VinculoDePastas,
} from "@/lib/acesso-a-arquivos/portas";
import { criarSituacaoEmMemoria } from "@/testes/situacao-do-associado-em-memoria";

// Dublês em memória do acesso aos arquivos (card #12), só para os testes. As
// versões de verdade vêm dos cards #4, #5, #6 e #10.

export const DRIVE = "drive-do-portal";
export const PASTA_LOJAS = "pasta-lojas";
/** O link do Graph dos testes: nenhum teste pode achá-lo fora do `Location`. */
export const LINK_DO_GRAPH =
  "https://graph-teste.example/download?tempauth=SEGREDO-123";

export type ItemDeTeste = {
  id: string;
  nome: string;
  paiId: string | null;
  ehPasta?: boolean;
  apagado?: boolean;
  driveId?: string;
  downloadUrl?: string;
};

export type MiniaturaDeTeste = { contentType: string; bytes: Uint8Array };

/** Lê a sessão do cabeçalho `x-teste-sessao`: "admin" ou "associado:<id>". */
export function criarLeitorDeSessaoEmMemoria(): LeitorDeSessao & {
  falhar: boolean;
} {
  const leitor = {
    falhar: false,
    async ler(request: Request): Promise<Sessao | null> {
      if (leitor.falhar) throw new Error("sessão fora do ar");
      const valor = request.headers.get("x-teste-sessao");
      if (valor === "admin") return { tipo: "admin" };
      if (valor?.startsWith("associado:")) {
        return { tipo: "associado", associadoId: valor.slice(10) };
      }
      return null;
    },
  };
  return leitor;
}

export function criarVinculoEmMemoria(
  pastas: Record<string, PastaLigada[]>,
): VinculoDePastas & { falhar: boolean } {
  const vinculo = {
    falhar: false,
    async pastasDoAssociado(associadoId: string) {
      if (vinculo.falhar) throw new Error("banco fora do ar");
      return pastas[associadoId] ?? [];
    },
  };
  return vinculo;
}

export function criarArmazenamentoEmMemoria(
  itens: ItemDeTeste[],
  miniaturas: Record<string, MiniaturaDeTeste | undefined> = {},
): ArmazenamentoDeLeitura & { falhar: Error | null; chamadas: string[] } {
  const porId = new Map(itens.map((i) => [i.id, i]));
  const completo = (i: ItemDeTeste): ItemDoArmazenamento => ({
    id: i.id,
    driveId: i.driveId ?? DRIVE,
    nome: i.nome,
    ehPasta: i.ehPasta ?? false,
    apagado: i.apagado ?? false,
    paiId: i.paiId,
    downloadUrl: i.downloadUrl,
  });

  const armazenamento = {
    falhar: null as Error | null,
    chamadas: [] as string[],
    async obterItem(_driveId: string, itemId: string) {
      armazenamento.chamadas.push(`obterItem:${itemId}`);
      if (armazenamento.falhar) throw armazenamento.falhar;
      const item = porId.get(itemId);
      return item ? completo(item) : null;
    },
    async ancestrais(
      driveId: string,
      itemId: string,
      limite: number,
    ): Promise<AncestralDoItem[] | null> {
      armazenamento.chamadas.push(`ancestrais:${itemId}`);
      if (armazenamento.falhar) throw armazenamento.falhar;
      const item = porId.get(itemId);
      // O item precisa estar no drive pedido; os ancestrais seguem com o
      // próprio driveId (uma cadeia que cruza de drive é problema de quem lê).
      if (!item || (item.driveId ?? DRIVE) !== driveId) return null;
      const lista: AncestralDoItem[] = [];
      let paiId = item.paiId;
      while (paiId && lista.length < limite) {
        const pai = porId.get(paiId);
        if (!pai) break;
        lista.push({
          id: pai.id,
          driveId: pai.driveId ?? DRIVE,
          nome: pai.nome,
        });
        paiId = pai.paiId;
      }
      return lista;
    },
    async baixarMiniatura(
      _driveId: string,
      itemId: string,
      tamanho: TamanhoDoGraph,
    ): Promise<MiniaturaDoGraph | null> {
      armazenamento.chamadas.push(`miniatura:${itemId}:${tamanho}`);
      if (armazenamento.falhar) throw armazenamento.falhar;
      const m = miniaturas[itemId];
      if (!m) return null;
      return {
        contentType: m.contentType,
        corpo: new Response(m.bytes as BodyInit).body!,
      };
    },
  };
  return armazenamento;
}

/**
 * Duas lojas e uma pasta de fora, para os testes de pertencimento:
 *
 *   pasta-lojas
 *     loja-a: a-relatorio.pdf, a-foto.jpg, Interno/a-segredo.docx
 *     loja-b: b-relatorio.pdf
 *   fora-da-raiz/fora.pdf (no mesmo drive, mas fora da raiz das lojas)
 *
 * `assoc-a` é ligado a `loja-a`, e `assoc-b` a `loja-b`.
 */
export function criarCenarioDeAcesso(extras: ItemDeTeste[] = []) {
  const itens: ItemDeTeste[] = [
    { id: "raiz", nome: "Raiz", paiId: null, ehPasta: true },
    { id: PASTA_LOJAS, nome: "Lojas", paiId: "raiz", ehPasta: true },
    {
      id: "loja-a",
      nome: "Loja A - Cidade",
      paiId: PASTA_LOJAS,
      ehPasta: true,
    },
    {
      id: "loja-b",
      nome: "Loja B - Cidade",
      paiId: PASTA_LOJAS,
      ehPasta: true,
    },
    {
      id: "a-relatorio",
      nome: "Relatório.pdf",
      paiId: "loja-a",
      downloadUrl: LINK_DO_GRAPH,
    },
    {
      id: "a-foto",
      nome: "Foto.jpg",
      paiId: "loja-a",
      downloadUrl: LINK_DO_GRAPH,
    },
    { id: "a-interno", nome: "Interno", paiId: "loja-a", ehPasta: true },
    {
      id: "a-segredo",
      nome: "Rascunho.docx",
      paiId: "a-interno",
      downloadUrl: LINK_DO_GRAPH,
    },
    {
      id: "b-relatorio",
      nome: "Relatório B.pdf",
      paiId: "loja-b",
      downloadUrl: LINK_DO_GRAPH,
    },
    { id: "fora-da-raiz", nome: "Fora", paiId: "raiz", ehPasta: true },
    {
      id: "fora",
      nome: "Fora.pdf",
      paiId: "fora-da-raiz",
      downloadUrl: LINK_DO_GRAPH,
    },
    ...extras,
  ];
  const sessao = criarLeitorDeSessaoEmMemoria();
  const vinculo = criarVinculoEmMemoria({
    "assoc-a": [{ itemId: "loja-a", driveId: DRIVE }],
    "assoc-b": [{ itemId: "loja-b", driveId: DRIVE }],
  });
  const armazenamento = criarArmazenamentoEmMemoria(itens, {
    "a-foto": { contentType: "image/jpeg", bytes: new Uint8Array([1, 2, 3]) },
  });
  // O cadastro conhecido: quem não está nele é negado (falha fechada).
  const situacao = criarSituacaoEmMemoria(
    [],
    ["assoc-a", "assoc-b", "assoc-c", "multi", "ninguem"],
  );
  const deps: DependenciasDeAcesso = {
    sessao,
    situacao,
    vinculo,
    armazenamento,
    driveId: DRIVE,
    pastaLojasId: PASTA_LOJAS,
  };
  return { deps, sessao, situacao, vinculo, armazenamento };
}

/** Um GET com a sessão pedida (`undefined`: sem sessão). */
export function pedido(
  caminho: string,
  sessao?: string,
  cabecalhos: Record<string, string> = {},
): Request {
  return new Request(`http://localhost${caminho}`, {
    headers: { ...(sessao ? { "x-teste-sessao": sessao } : {}), ...cabecalhos },
  });
}
