// As portas da importação de associados (card #15). A regra da importação não
// conhece o Graph, o banco nem o login: tudo vem por estas portas, que os
// cards #4 (pastas), #5/#7/#8 (cadastro), #6 (sessão) e #10 (limite de taxa)
// implementam. Hoje as fábricas de `dependencias.ts` lançam
// `DependenciasNaoConfiguradas`, e as ações respondem 503.

/** Faltam os cards que ligam a importação ao resto do portal: responde 503. */
export class DependenciasNaoConfiguradas extends Error {
  constructor() {
    super("Importação não configurada (#4, #5, #6, #8 e #10).");
    this.name = "DependenciasNaoConfiguradas";
  }
}

/** Uma restrição única do banco (CNPJ ou pasta) foi violada: nada foi gravado. */
export class ConflitoNaGravacao extends Error {
  constructor() {
    super("O cadastro mudou durante a gravação.");
    this.name = "ConflitoNaGravacao";
  }
}

/** Card #6. `null`: sem sessão de admin válida. */
export type LeitorDeSessaoDoAdmin = {
  ler(): Promise<{ adminId: string } | null>;
};

export type PastaDaLoja = { id: string; nome: string };

/** Card #4: as subpastas diretas de `SHAREPOINT_PASTA_LOJAS_ID` (LOJAS ATENDIDAS). */
export type ListaDePastasDasLojas = {
  listar(): Promise<PastaDaLoja[]>;
};

/** O que o cadastro já tem sobre os CNPJs, associados e pastas da planilha. */
export type CadastroConsultado = {
  /** CNPJ (normalizado) -> id do associado dono da loja. */
  cnpjs: Map<string, string>;
  /** Nome normalizado do associado -> id. */
  associados: Map<string, string>;
  /**
   * Id da pasta do SharePoint -> a loja a que está ligada: o associado dono e o
   * CNPJ (normalizado) dela. A pasta é única no banco.
   */
  pastas: Map<string, { associadoId: string; cnpj: string }>;
};

/** Cards #5, #7 e #8. Só consulta. */
export type CadastroExistente = {
  buscar(consulta: {
    cnpjs: string[];
    nomesNormalizados: string[];
    pastaIds: string[];
  }): Promise<CadastroConsultado>;
};

export type LojaDoPlano = {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string | null;
  cidade: string | null;
  pastaId: string;
  pastaNome: string;
  /** `false`: a loja já existe no cadastro; só falta o vínculo da pasta. */
  nova: boolean;
};

export type AssociadoDoPlano = {
  nome: string;
  nomeNormalizado: string;
  /** `null`: o associado ainda não existe e será criado. */
  existenteId: string | null;
  emails: string[];
  lojas: LojaDoPlano[];
};

export type PlanoDeGravacao = { associados: AssociadoDoPlano[] };

export type ResumoDaGravacao = {
  associadosCriados: number;
  lojasCriadas: number;
  emailsGravados: number;
  vinculosCriados: number;
};

/**
 * Cards #5, #7 e #8. Grava o plano numa transação só: tudo ou nada. Ignora o
 * que já existe (loja, e-mail, vínculo igual) e lança `ConflitoNaGravacao` se
 * uma restrição única do banco for violada: CNPJ de outro associado, ou pasta já
 * ligada a outro CNPJ (de outro associado ou do mesmo).
 */
export type GravadorDaImportacao = {
  gravar(plano: PlanoDeGravacao): Promise<ResumoDaGravacao>;
};

export type LimiteDeTaxa = { maximo: number; janelaMs: number };

/** Card #10, compartilhado com a entrada do associado. */
export type LimitadorDeTaxa = {
  consumir(
    chave: string,
    limite: LimiteDeTaxa,
  ): Promise<{ ok: boolean; tentarDeNovoEmMs?: number }>;
};

export type DependenciasDaImportacao = {
  sessao: LeitorDeSessaoDoAdmin;
  pastas: ListaDePastasDasLojas;
  cadastro: CadastroExistente;
  gravador: GravadorDaImportacao;
  limitador: LimitadorDeTaxa;
};
