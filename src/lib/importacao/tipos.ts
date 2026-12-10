// Os tipos que cruzam a leitura da planilha, a validação e a tela (card #15).
// Tudo o que a Server Action devolve é JSON simples: nada de Map nem de Date.

/** O que a planilha trouxe numa célula, antes de saber de qual coluna ela é. */
export type Celula =
  | string
  /** Número de uma célula numérica do .xlsx, como o arquivo o guardou. */
  | { numero: string }
  | { ilegivel: "notacao-cientifica" | "tipo" | "longa" };

/** A linha 0 é o cabeçalho; a linha `i` é a linha `i + 1` da planilha. */
export type Matriz = Celula[][];

export type CodigoDaRecusa =
  | "extensao"
  | "conteudo"
  | "tamanho"
  | "linhas"
  | "colunas"
  | "zip"
  | "dimensao"
  | "ilegivel"
  | "vazia"
  | "cabecalho"
  | "colunas-faltando";

/** A planilha inteira foi recusada. A mensagem é para o admin, em pt-BR. */
export class PlanilhaRecusada extends Error {
  constructor(
    readonly codigo: CodigoDaRecusa,
    mensagem: string,
  ) {
    super(mensagem);
    this.name = "PlanilhaRecusada";
  }
}

export type CodigoDoMotivo =
  | "cnpj-invalido"
  | "cnpj-duplicado-na-planilha"
  | "cnpj-ja-cadastrado"
  | "campo-obrigatorio"
  | "email-invalido"
  | "pasta-nao-encontrada"
  | "pasta-ambigua"
  | "pasta-repetida"
  | "pasta-de-outro-associado"
  | "pasta-de-outra-loja"
  | "celula-ilegivel";

export type MotivoDaLinha = { codigo: CodigoDoMotivo; mensagem: string };

export type SituacaoDaLinha = "valida" | "erro" | "ja-existe";

export type DadosDaLinha = {
  associado: string;
  /** O nome sem acento nem diferença de maiúsculas: agrupa as lojas. */
  associadoChave: string;
  /** Normalizado quando é válido; senão, o que veio na planilha. */
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string;
  cidade: string;
  emails: string[];
  pasta: string;
  pastaId: string | null;
  pastaNome: string | null;
  associadoExistente: boolean;
};

export type LinhaDaPrevia = {
  /** O número da linha na planilha (o cabeçalho é a linha 1). */
  numero: number;
  situacao: SituacaoDaLinha;
  motivos: MotivoDaLinha[];
  dados: DadosDaLinha;
};

export type ResumoDaPrevia = {
  total: number;
  validas: number;
  comErro: number;
  jaExistem: number;
  associados: number;
  lojasNovas: number;
  /** Quantas linhas têm cada motivo (uma linha conta uma vez por motivo). */
  porMotivo: Partial<Record<CodigoDoMotivo, number>>;
};

/** Um associado e as linhas dele que seriam gravadas, para conferir o agrupamento. */
export type GrupoDaPrevia = {
  nome: string;
  existente: boolean;
  linhas: number[];
};

export type Previa = {
  /** SHA-256 dos bytes do arquivo mais o resultado da prévia. */
  impressao: string;
  linhas: LinhaDaPrevia[];
  resumo: ResumoDaPrevia;
  associados: GrupoDaPrevia[];
  /** Avisos que não impedem a importação, como colunas ignoradas. */
  avisos: string[];
};
