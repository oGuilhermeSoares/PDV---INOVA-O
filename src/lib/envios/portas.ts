import "server-only";

import type { SecaoDeEnvio } from "@/lib/envios/secoes";

// As portas do envio de fotos e vídeos (card #20). O envio não conhece o Graph,
// a sessão nem o banco: tudo vem por estas portas, que os cards #3/#4 (Graph),
// #5 (banco), #10/#12 (login e permissão) e #21 (aviso) implementam de verdade.
// Hoje as fábricas de `dependencias.ts` lançam `DependenciasNaoConfiguradas` e
// as rotas respondem 503.

/** Faltam os cards que ligam o envio ao resto do portal: a rota responde 503. */
export class DependenciasNaoConfiguradas extends Error {
  constructor() {
    super("Envio de fotos e vídeos não configurado (#3, #4, #5, #10 e #21).");
    this.name = "DependenciasNaoConfiguradas";
  }
}

/**
 * O erro que o armazenamento (card #4) lança. `status` é o HTTP do Graph, se
 * houve resposta. A mensagem NUNCA deve ter URL nem token: ela pode ir para o log.
 */
export type ErroDoArmazenamento = Error & { status?: number };

export type LojaDoAssociado = {
  associadoId: string;
  id: string;
  nome: string;
};

/**
 * A sessão e a permissão (cards #10 e #12). "sem-sessao" é 401; `null` é loja
 * que não é do usuário (404, igual a loja que não existe).
 */
export type ChecagemDeAcessoDoEnvio = {
  lojaDoUsuario(
    req: Request,
    lojaId: string,
  ): Promise<LojaDoAssociado | null | "sem-sessao">;
};

export type PastaDaSecao = { pastaItemId: string; driveId: string };

export type SessaoDeEnvio = { uploadUrl: string; expiraEm: string };

export type ItemConferido = {
  id: string;
  nome: string;
  tamanho: number;
  pastaPaiId: string;
  /** ISO 8601. */
  criadoEm: string;
  /**
   * Foi criado pelo app do portal (o #4 compara `createdBy.application.id` com
   * o client id)? Só o que o app criou pode ser apagado ou aceito no concluir.
   */
  criadoPorApp: boolean;
};

/** O SharePoint (card #4). Só o servidor chama; o navegador nunca vê itemId. */
export type ArmazenamentoDeEnvios = {
  /** A pasta da seção na pasta da loja, ou `null` se não existe (nunca cria). */
  encontrarPastaDaSecao(
    lojaId: string,
    secao: SecaoDeEnvio,
    sinal?: AbortSignal,
  ): Promise<PastaDaSecao | null>;
  /** `conflito: "rename"`: o Graph renomeia em vez de sobrescrever. */
  criarSessaoDeEnvio(dados: {
    driveId: string;
    pastaItemId: string;
    nome: string;
    tamanho: number;
    conflito: "rename";
  }): Promise<SessaoDeEnvio>;
  conferirItem(driveId: string, itemId: string): Promise<ItemConferido | null>;
  /**
   * Itens da pasta criados desde `desde` com o `tamanho` dado (a conferência do
   * nome e de quem criou é do chamador). Serve para achar o arquivo quando a
   * resposta da última parte se perdeu e o navegador não tem o itemId.
   */
  procurarItemDoEnvio(
    driveId: string,
    pastaItemId: string,
    filtro: { nome: string; tamanho: number; desde: Date },
  ): Promise<ItemConferido[]>;
  lerInicio(
    driveId: string,
    itemId: string,
    bytes: number,
  ): Promise<Uint8Array>;
  apagarItem(driveId: string, itemId: string): Promise<void>;
  /** O `webUrl` da pasta, que a equipe abre com a conta dela. */
  linkDaPasta(driveId: string, pastaItemId: string): Promise<string>;
};

export type DadosDoRegistro = {
  associadoId: string;
  lojaId: string;
  secao: SecaoDeEnvio;
  driveId: string;
  pastaItemId: string;
  itemId: string;
  nome: string;
  tamanhoBytes: number;
  /** Um token grava um arquivo só. */
  jti: string;
  enviadoEm: Date;
};

export type EnvioRegistrado = Omit<DadosDoRegistro, "jti"> & {
  envioId: string;
};

export type ResultadoDoRegistro =
  | { tipo: "ok"; envioId: string }
  /** O item já foi registrado por outro associado. */
  | { tipo: "conflito" };

/**
 * Cada arquivo enviado (o card #5 guarda no banco ou nas listas do SharePoint).
 *
 * Contrato para o #5:
 * - `registrar`: unique em (`driveId`, `itemId`); só repete para o mesmo
 *   `associadoId`.
 * - `reivindicarToken`: unique em `jti` **e** unique em `itemId` (INSERT que
 *   falha na colisão, nunca "ler e depois gravar"). Um item nunca é ligado a
 *   dois tokens.
 * - `reservarParaAviso`: UPDATE condicional que devolve só as linhas que ele
 *   mesmo mudou. A reserva é um **lease**: guarda `avisandoDesde`, e uma
 *   reserva com mais de `VALIDADE_DA_RESERVA_MS` conta como livre
 *   (`WHERE avisado = false AND (avisando_desde IS NULL OR avisando_desde < agora - 5 min)`).
 */
export type RepositorioDeArquivosEnviados = {
  /** Idempotente por `driveId` + `itemId`, e só para quem registrou. */
  registrar(dados: DadosDoRegistro): Promise<ResultadoDoRegistro>;
  /**
   * Um token só serve a um item, em qualquer desfecho do concluir, e um item
   * só serve a um token. A primeira chamada grava `jti` ↔ `itemId` ("novo");
   * repetir o mesmo par é "repetido"; o token já usado em outro item é
   * "usado-por-outro"; o item já ligado a outro token é "item-ja-usado".
   */
  reivindicarToken(
    jti: string,
    itemId: string,
  ): Promise<"novo" | "repetido" | "usado-por-outro" | "item-ja-usado">;
  /** Dos `itemIds`, os que já estão ligados a um token que não é `jti`. */
  itensDeOutroToken(jti: string, itemIds: readonly string[]): Promise<string[]>;
  /** Só os ids do associado que não foram avisados nem têm reserva em vigor. */
  listarNaoAvisados(
    associadoId: string,
    envioIds: readonly string[],
    agora: Date,
  ): Promise<EnvioRegistrado[]>;
  /**
   * Atômico: grava o lease (`avisandoDesde = agora`) e devolve só os ids que
   * ESTA chamada reservou. Dois fechar ao mesmo tempo nunca reservam o mesmo
   * id; uma reserva vencida pode ser retomada.
   */
  reservarParaAviso(
    associadoId: string,
    envioIds: readonly string[],
    agora: Date,
  ): Promise<string[]>;
  /** O aviso falhou: devolve os ids à fila para um novo fechar. */
  liberarReserva(envioIds: readonly string[]): Promise<void>;
  marcarAvisados(envioIds: readonly string[]): Promise<void>;
};

/** Quanto dura a reserva do aviso: passou disso, quem morreu no meio perde a vez. */
export const VALIDADE_DA_RESERVA_MS = 5 * 60 * 1000;

export type RespostaDoLimite =
  { ok: true } | { ok: false; tentarDeNovoEmMs: number };

export type LimitadorDeTaxa = {
  tentar(
    chave: string,
    limite: number,
    janelaMs: number,
  ): Promise<RespostaDoLimite>;
};

/** O que o aviso para a equipe (card #21) diz sobre o lote. */
export type DadosDoAviso = {
  loja: string;
  secao: string;
  arquivos: { nome: string; tamanhoBytes: number }[];
  enviadoEm: Date;
  linkPasta: string;
};

/** O e-mail único do lote para a equipe (card #21). */
export type AvisoDoLote = {
  avisar(dados: DadosDoAviso): Promise<void>;
};

/** Um arquivo já enviado, como a tela do associado no admin o lê (card #21). */
export type ArquivoRecente = {
  envioId: string;
  lojaId: string;
  secao: SecaoDeEnvio;
  nome: string;
  tamanhoBytes: number;
  enviadoEm: Date;
  /** A equipe já foi avisada deste arquivo. */
  avisado: boolean;
  /**
   * O lote a que o arquivo pertence, quando o #5/#22 o gravarem. Presente, a
   * lista agrupa por ele; ausente, agrupa por loja, seção e janela de tempo.
   */
  loteId?: string;
};

/**
 * Só leitura. Contrato para o card #5 (banco): os arquivos do associado, do
 * mais recente para o mais antigo, no máximo `limite`. Ainda não há `loteId`:
 * quem agrupa em "envios" é `agruparEnvios`, por loja, seção e proximidade.
 */
export type HistoricoDeEnvios = {
  listarRecentes(
    associadoId: string,
    limite: number,
  ): Promise<ArquivoRecente[]>;
};

export type DependenciasDoEnvio = {
  checagem: ChecagemDeAcessoDoEnvio;
  armazenamento: ArmazenamentoDeEnvios;
  repositorio: RepositorioDeArquivosEnviados;
  limitador: LimitadorDeTaxa;
  aviso: AvisoDoLote;
  /** O `ENVIO_SEGREDO`, que assina os tokens. */
  segredo: string;
  /** A origem do portal (`APP_URL`), para a defesa de CSRF. */
  origemDoPortal: string;
  /** Os testes trocam por um relógio fixo. */
  agora?: () => Date;
};
