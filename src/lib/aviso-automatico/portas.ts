import type { RegraDoLote } from "@/lib/aviso-automatico/lote";

// As portas do aviso automático (card #18). O domínio só conhece estes tipos;
// quem liga ao Graph (#4), às listas do SharePoint (#5/#22), ao e-mail (#9/#21)
// e ao acesso protegido (#12) são as fábricas de `dependencias.ts`.

/** Uma dependência ainda não ligada (cards #4, #5/#22, #6, #7, #9/#21, #12, #14). */
export class DependenciasNaoConfiguradas extends Error {}

/** Quanto tempo a reserva de um lote vale (cada lote guarda a sua, em `reservadoAte`). */
export const VALIDADE_DA_RESERVA_MS = 10 * 60_000;

/**
 * O e-mail PODE ter saído (tempo esgotado ou resposta perdida depois de aceito).
 * O enviador lança isto quando não dá para saber; o lote vira `incerto` e não
 * é reenviado. Qualquer outro erro significa "não saiu, com certeza".
 */
export class EnvioIncerto extends Error {}

/** A chave de um item para conjuntos e mapas: `driveId|itemId`. */
export const chaveDoItem = (driveId: string, itemId: string): string =>
  `${driveId}|${itemId}`;

export type MudancaDeItem = {
  itemId: string;
  driveId: string;
  nome: string;
  paiId: string | null;
  ehPasta: boolean;
  apagado: boolean;
  /** `createdDateTime` do item no SharePoint. */
  criadoEm: Date;
  /** Criado pelo app do portal (envio do associado, #20): não avisa. */
  criadoPorApp: boolean;
};

export type PaginaDeMudancas = {
  itens: MudancaDeItem[];
  /**
   * Link opaco para a próxima chamada. Nunca vai para log nem para a tela.
   * O portal só guarda e segue link `https://graph.microsoft.com/v1.0/drives/{driveId}/...`.
   */
  proximoLink: string;
  /** `true` quando não há mais mudanças a ler agora. */
  completo: boolean;
};

/** O link do delta expirou (HTTP 410 do Graph): é preciso enumerar de novo. */
export class ResyncNecessario extends Error {}

export type DetectorDeMudancas = {
  /**
   * CONTRATO DO ADAPTADOR (#4): recusar link fora de
   * `https://graph.microsoft.com/v1.0/drives/{driveId}/` e NUNCA mandar o
   * `Authorization` do Graph para outro host; descartar `remoteItem` (item de
   * outro drive ou de outro tenant) e qualquer item cujo `driveId` não seja o
   * do drive pedido. O portal também confere o link antes de usar e de guardar.
   *
   * `iniciar`: só pega o link de "agora" (token=latest), sem mudanças.
   * `link: null` sem `iniciar`: enumeração completa do drive (resync).
   * Lê até `maxPaginas` páginas do Graph por chamada. Lança `ResyncNecessario`
   * quando o link expirou.
   */
  buscarMudancas(
    driveId: string,
    link: string | null,
    opcoes: { iniciar: boolean; maxPaginas: number },
  ): Promise<PaginaDeMudancas>;
};

export type ArquivoNovo = {
  driveId: string;
  itemId: string;
  lojaId: string;
  nome: string;
  criadoEm: Date;
};

/**
 * `reservado`: alguém pegou o lote e ainda NÃO chamou o enviador (nenhum e-mail
 * saiu). `enviando`: o enviador está sendo chamado (o e-mail PODE ter saído).
 */
export type EstadoDoLote =
  | "aberto"
  | "reservado"
  | "enviando"
  | "enviado"
  | "falhou"
  | "descartado"
  | "incerto";

export type LoteDeAviso = {
  id: string;
  associadoId: string;
  estado: EstadoDoLote;
  /** Hora em que o cron viu o primeiro arquivo. */
  primeiroEm: Date;
  /** Hora em que o cron viu o último arquivo. */
  ultimoEm: Date;
  tentativas: number;
  /** Lote "aberto" com isto preenchido espera uma nova tentativa de envio. */
  proximaTentativaEm: Date | null;
  reservadoEm: Date | null;
  /** Até quando a reserva (ou o envio em curso) vale. Guardado POR LOTE. */
  reservadoAte: Date | null;
  arquivos: ArquivoNovo[];
};

/**
 * CONTRATO DO REPOSITÓRIO (o #5/#22 deve rodar `testarContratoDoRepositorio`,
 * de `src/testes/contrato-do-repositorio-de-avisos.ts`, contra a implementação
 * real).
 *
 * - `reservarParaEnvio` é condicional ao estado `aberto` E ao lote ainda estar
 *   vencido (`decidirFechamento` ou `proximaTentativaEm`), então um lote que
 *   ganhou arquivo no meio do caminho não fecha cedo.
 * - `marcarEnviando`, `marcarEnviado`, `devolverComFalha`, `marcarIncerto`,
 *   `liberarReserva` e `marcarDescartado` são condicionais ao estado esperado e
 *   devolvem `boolean`: `false` = outro já mudou o lote, não faça mais nada.
 * - A validade da reserva é guardada por lote (`reservadoAte`); nada é global.
 * - A unicidade (driveId, itemId) vale para todos os lotes, inclusive os
 *   enviados, descartados e falhados.
 */
export type RepositorioDeAvisos = {
  lerCursor(
    driveId: string,
  ): Promise<{ link: string; atualizadoEm: Date } | null>;
  /** Compare-and-set: só avança se o cursor ainda for o `esperado`. */
  avancarCursor(
    driveId: string,
    esperado: string | null,
    novo: { link: string; atualizadoEm: Date },
  ): Promise<boolean>;
  /**
   * Idempotente por (driveId, itemId) em qualquer lote: o arquivo que já
   * entrou num lote não entra de novo. Usa o lote aberto do associado ou abre
   * um (com `primeiroEm` = `vistoEm`). Só mexe em `ultimoEm` se entrou algo.
   */
  adicionarAoLote(a: {
    associadoId: string;
    vistoEm: Date;
    arquivos: ArquivoNovo[];
  }): Promise<void>;
  /** Uma consulta para a página toda: quais destes itens estão em lote ABERTO (chaves `chaveDoItem`). */
  itensEmLotesAbertos(
    chaves: { driveId: string; itemId: string }[],
  ): Promise<Set<string>>;
  /** Tira de lote aberto. Se o lote ficar sem arquivos, é descartado na hora (`sem-arquivos`). */
  removerDoLote(driveId: string, itemId: string): Promise<void>;
  renomearNoLote(driveId: string, itemId: string, nome: string): Promise<void>;
  /**
   * Abertos que fecham agora (`decidirFechamento`) ou cuja nova tentativa
   * venceu; `reservado` e `enviando` com `reservadoAte` vencido.
   */
  lotesVencidos(agora: Date, regra: RegraDoLote): Promise<LoteDeAviso[]>;
  /** Atômico: só um chamador recebe o lote (`aberto` e vencido vira `reservado`). Não conta tentativa. */
  reservarParaEnvio(
    loteId: string,
    agora: Date,
    opcoes: { validadeMs: number; regra: RegraDoLote },
  ): Promise<LoteDeAviso | null>;
  /** `reservado` -> `aberto`, sem contar tentativa: nenhum e-mail saiu. */
  liberarReserva(loteId: string): Promise<boolean>;
  /** `reservado` -> `enviando`, logo antes de chamar o enviador. Soma 1 em `tentativas`. */
  marcarEnviando(
    loteId: string,
    agora: Date,
    validadeMs: number,
  ): Promise<boolean>;
  /** `enviando` -> `enviado`. */
  marcarEnviado(loteId: string, em: Date): Promise<boolean>;
  /** `enviando` -> `falhou` (`proxima` nula) ou de volta a `aberto`, à espera. */
  devolverComFalha(loteId: string, proxima: Date | null): Promise<boolean>;
  /** `aberto` ou `reservado` -> `descartado`. */
  marcarDescartado(
    loteId: string,
    motivo:
      "desligado" | "sem-destinatario" | "sem-arquivos" | "associado-inativo",
  ): Promise<boolean>;
  /** `enviando` -> `incerto`: o e-mail pode ter saído, a equipe confirma. */
  marcarIncerto(loteId: string): Promise<boolean>;
  /** Para o interruptor mostrar o que está pendente. */
  loteAbertoDe?(associadoId: string): Promise<LoteDeAviso | null>;
};

export type PreferenciasDeAviso = {
  /** `null` = nunca alterado = ligado. */
  ler(
    associadoId: string,
  ): Promise<{ ligado: boolean; alteradoEm: Date; alteradoPor: string } | null>;
  // `alteradoPor` é o nome de exibição de quem alterou (não o id).
  gravar(
    associadoId: string,
    ligado: boolean,
    por: string,
    em: Date,
  ): Promise<void>;
};

export type LeitorDeAssociados = {
  paraAviso(associadoId: string): Promise<{
    id: string;
    nome: string;
    ativo: boolean;
    emails: string[];
    lojas: { id: string; nome: string }[];
  } | null>;
};

export type PastasDasLojas = {
  todas(): Promise<
    { associadoId: string; lojaId: string; driveId: string; itemId: string }[]
  >;
};

export type Visibilidade = {
  /** O associado enxerga o item? (mesma regra do #12, `Interno` incluído.) */
  associadoVeOItem(
    associadoId: string,
    driveId: string,
    itemId: string,
  ): Promise<boolean>;
  /**
   * A cadeia do item até a raiz, começando nele mesmo. `null` quando o item
   * não existe mais.
   */
  ancestraisDe(
    driveId: string,
    itemId: string,
  ): Promise<{ id: string; nome: string }[] | null>;
};

export type AvisoDeNovidades = {
  loteId: string;
  associado: { id: string; nome: string; emails: string[] };
  lojas: {
    id: string;
    nome: string;
    arquivos: number;
    nomesDeArquivos: string[];
  }[];
  primeiroEm: Date;
  ultimoEm: Date;
};

/** As duas funções LANÇAM quando o e-mail não sai. */
export type EnviadorDeAvisos = {
  avisarAssociado(aviso: AvisoDeNovidades): Promise<void>;
  avisarEquipe(aviso: AvisoDeNovidades): Promise<void>;
};

/** Contrato com o #14: `AvisoEnviado` com `origem: automatico` e chave `lote:{id}`. */
export type RegistroDeAvisosEnviados = {
  registrarAutomatico(r: {
    associadoId: string;
    loteId: string;
    destino: "associado" | "equipe";
    em: Date;
  }): Promise<void>;
};

/**
 * O mínimo da sessão do admin (unificar com o #6). `nome` é o nome de exibição
 * que a sessão traz, e é ele que fica em `alteradoPor` e aparece na tela.
 * `ler()` devolve `null` para sem sessão E para sessão de associado.
 */
export type LeitorDeSessaoDoAdmin = {
  ler(): Promise<{ adminId: string; nome: string } | null>;
};
