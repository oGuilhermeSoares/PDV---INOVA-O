// As portas do registro de acessos (card #16). O registro não conhece o banco:
// o card #5 implementa estas portas (hoje as fábricas de `dependencias.ts`
// lançam `DependenciasNaoConfiguradas`). Nada aqui guarda IP nem user-agent.

/** O que o associado fez com um arquivo: abriu (ver) ou baixou. */
export type AcaoSobreArquivo = "abriu" | "baixou";

export type EntradaDeLogin = {
  associadoId: string;
  /** O CNPJ digitado no formulário, só com os caracteres do CNPJ. */
  cnpjUsado: string;
  em: Date;
};

export type EntradaDeArquivo = {
  associadoId: string;
  lojaId?: string;
  itemId: string;
  nome: string;
  acao: AcaoSobreArquivo;
  em: Date;
};

export type GravadorDeAcessos = {
  gravarLogin(entrada: EntradaDeLogin): Promise<void>;
  gravarArquivo(entrada: EntradaDeArquivo): Promise<void>;
  /** Já existe esse acesso do associado ao item, a partir de `desde`? */
  existeArquivoDesde(
    associadoId: string,
    itemId: string,
    acao: AcaoSobreArquivo,
    desde: Date,
  ): Promise<boolean>;
};

export type RegistroDeAcesso =
  | { tipo: "login"; id: string; em: Date; cnpjUsado: string }
  | {
      tipo: "arquivo";
      id: string;
      em: Date;
      itemId: string;
      nome: string;
      acao: AcaoSobreArquivo;
      lojaId?: string;
    };

export type LeitorDeAcessos = {
  /** O acesso mais recente (login ou arquivo) de cada associado; `null` se nunca. */
  ultimoAcessoPorAssociado(
    associadoIds: string[],
  ): Promise<Record<string, Date | null>>;
  /** Do mais recente para o mais antigo, no máximo `limite`. */
  historico(associadoId: string, limite: number): Promise<RegistroDeAcesso[]>;
};

export type LimpadorDeAcessos = {
  /** Apaga os registros anteriores a `data` e devolve quantos eram. */
  apagarAnterioresA(data: Date): Promise<number>;
};
