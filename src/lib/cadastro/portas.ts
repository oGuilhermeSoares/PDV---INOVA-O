// As portas do cadastro de associados e lojas (card #7). A regra do cadastro
// não conhece o banco nem o login: tudo vem por estas portas, que os cards #5
// (banco) e #6 (sessão do admin) implementam. Hoje as fábricas de
// `dependencias.ts` lançam `DependenciasNaoConfiguradas`, e as ações respondem
// 503.

/** Faltam os cards que ligam o cadastro ao resto do portal: responde 503. */
export class DependenciasNaoConfiguradas extends Error {
  constructor() {
    super("Cadastro não configurado (#5 e #6).");
    this.name = "DependenciasNaoConfiguradas";
  }
}

/** O CNPJ já pertence a uma loja (a restrição única do banco foi violada). */
export class CnpjJaCadastrado extends Error {
  constructor(
    readonly cnpj: string,
    readonly associadoId: string,
    readonly associadoNome: string,
    readonly razaoSocial: string,
  ) {
    super("CNPJ já cadastrado.");
    this.name = "CnpjJaCadastrado";
  }
}

/** O associado ou a loja não existe (mais). */
export class RegistroNaoEncontrado extends Error {
  constructor() {
    super("Registro não encontrado.");
    this.name = "RegistroNaoEncontrado";
  }
}

/**
 * O associado ficaria sem nenhuma loja. O repositório lança este erro em
 * `removerLoja` quando a loja é a última do associado.
 */
export class UltimaLoja extends Error {
  constructor() {
    super("O associado precisa ter pelo menos uma loja.");
    this.name = "UltimaLoja";
  }
}

/** Card #6. `null`: sem sessão de admin válida. */
export type LeitorDeSessaoDoAdmin = {
  ler(): Promise<{ adminId: string } | null>;
};

export type NovaLoja = {
  /** Normalizado: sem pontuação e em maiúsculas. */
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string | null;
  cidade: string | null;
};

export type LojaCadastrada = NovaLoja & { id: string; associadoId: string };

export type AssociadoCadastrado = {
  id: string;
  nome: string;
  emails: string[];
  ativo: boolean;
  lojas: LojaCadastrada[];
  /** Card #8. Até lá, sempre `false`. */
  pastaLigada: boolean;
  /** Card #16. Até lá, sempre `null`. */
  ultimoAcessoEm: Date | null;
  criadoEm: Date;
  desativadoEm: Date | null;
};

/** A linha da lista: só a contagem de lojas. */
export type ResumoDoAssociado = Omit<AssociadoCadastrado, "lojas"> & {
  lojas: number;
};

/**
 * Card #5. Os métodos que gravam são atômicos: ou gravam tudo, ou nada. Os que
 * criam lojas lançam `CnpjJaCadastrado` se o CNPJ já existir, e os que mexem
 * num registro que sumiu lançam `RegistroNaoEncontrado`.
 */
export type RepositorioDoCadastro = {
  /**
   * Procura o texto em QUALQUER um destes (é um OU, não um E): o nome do
   * associado, a razão social e o nome fantasia de alguma loja dele (todos sem
   * acento nem diferença de maiúsculas), ou um pedaço do CNPJ normalizado de
   * alguma loja. Texto vazio lista todos. Um texto como "Maria" pode parecer um
   * pedaço de CNPJ e mesmo assim tem de achar pelo nome.
   *
   * Card #5: o texto vem da pessoa. Num LIKE ou `contains`, escape `%`, `_` e
   * `\` antes de usar, para que eles valham como letras comuns.
   */
  listar(busca: { texto: string }): Promise<ResumoDoAssociado[]>;
  obter(id: string): Promise<AssociadoCadastrado | null>;
  buscarLojaPorCnpj(cnpj: string): Promise<{
    lojaId: string;
    associadoId: string;
    associadoNome: string;
    razaoSocial: string;
  } | null>;
  /** Numa transação: o associado e todas as lojas, ou nada. */
  criarAssociado(dados: {
    nome: string;
    emails: string[];
    lojas: NovaLoja[];
  }): Promise<AssociadoCadastrado>;
  atualizarAssociado(
    id: string,
    dados: { nome: string; emails: string[] },
  ): Promise<void>;
  adicionarLoja(associadoId: string, loja: NovaLoja): Promise<LojaCadastrada>;
  /** O CNPJ não muda. */
  atualizarLoja(lojaId: string, dados: Omit<NovaLoja, "cnpj">): Promise<void>;
  /**
   * Remove a loja. Exigência para o card #5: conferir, DENTRO da transação,
   * que o associado continua com pelo menos uma loja, e lançar `UltimaLoja`
   * se não. A checagem de `criarCadastro` é só uma pré-checagem: duas remoções
   * ao mesmo tempo passam por ela, e só o banco impede que o associado fique
   * sem lojas.
   */
  removerLoja(lojaId: string): Promise<void>;
  definirAtivo(id: string, ativo: boolean): Promise<void>;
};

export type DependenciasDoCadastro = {
  sessao: LeitorDeSessaoDoAdmin;
  repositorio: RepositorioDoCadastro;
};
