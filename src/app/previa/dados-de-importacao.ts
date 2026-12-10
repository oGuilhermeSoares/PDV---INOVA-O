import type {
  DadosDaLinha,
  LinhaDaPrevia,
  MotivoDaLinha,
  Previa,
  SituacaoDaLinha,
} from "@/lib/importacao/tipos";
import type { RespostaDaConfirmacao } from "@/lib/importacao/importar";

// Dados de exemplo da tela de importação, só para a /previa: nomes e CNPJs
// inventados, sem nada de associado de verdade.

function linha(
  numero: number,
  situacao: SituacaoDaLinha,
  dados: Partial<DadosDaLinha> & Pick<DadosDaLinha, "associado" | "cnpj">,
  motivos: MotivoDaLinha[] = [],
): LinhaDaPrevia {
  return {
    numero,
    situacao,
    motivos,
    dados: {
      associadoChave: dados.associado.toLowerCase(),
      razaoSocial: `${dados.associado} Ltda`,
      nomeFantasia: "",
      cidade: "Maringá",
      emails: ["contato@exemplo.com.br"],
      pasta: dados.associado,
      pastaId: situacao === "erro" ? null : `pasta-${numero}`,
      pastaNome: situacao === "erro" ? null : dados.associado,
      associadoExistente: false,
      ...dados,
    },
  };
}

export const LINHAS_DA_PREVIA_DE_EXEMPLO: LinhaDaPrevia[] = [
  linha(2, "valida", {
    associado: "Farmácia da Maria",
    cnpj: "11222333000181",
    pasta: "Farmácia da Maria - Centro",
    pastaNome: "Farmácia da Maria - Centro",
  }),
  linha(3, "valida", {
    associado: "Farmácia da Maria",
    cnpj: "45723174000110",
    pasta: "farmacia da maria - zona 7",
    pastaNome: "Farmácia da Maria - Zona 7",
  }),
  linha(4, "valida", {
    associado: "Drogaria Jumalti",
    cnpj: "34028316000103",
  }),
  linha(5, "ja-existe", {
    associado: "Drogaria Popular",
    cnpj: "60701190000104",
    associadoExistente: true,
  }),
  linha(6, "erro", { associado: "Ana Lima", cnpj: "11222333000182" }, [
    {
      codigo: "cnpj-invalido",
      mensagem: "Os dígitos verificadores do CNPJ não conferem.",
    },
  ]),
  linha(
    7,
    "erro",
    {
      associado: "Pedro Rocha",
      cnpj: "00360305000104",
      pasta: "Drogaria Rocha",
    },
    [
      {
        codigo: "pasta-nao-encontrada",
        mensagem:
          'A pasta "Drogaria Rocha" não foi encontrada em LOJAS ATENDIDAS.',
      },
    ],
  ),
  linha(8, "erro", { associado: "Rui Alves", cnpj: "33000167000101" }, [
    {
      codigo: "cnpj-duplicado-na-planilha",
      mensagem: "Este CNPJ aparece em mais de uma linha da planilha.",
    },
  ]),
  linha(9, "erro", { associado: "Paulo Reis", cnpj: "33000167000101" }, [
    {
      codigo: "cnpj-duplicado-na-planilha",
      mensagem: "Este CNPJ aparece em mais de uma linha da planilha.",
    },
  ]),
];

export const PREVIA_DE_IMPORTACAO: Previa = {
  impressao: "0".repeat(64),
  linhas: LINHAS_DA_PREVIA_DE_EXEMPLO,
  resumo: {
    total: 8,
    validas: 3,
    comErro: 4,
    jaExistem: 1,
    associados: 2,
    lojasNovas: 3,
    porMotivo: {
      "cnpj-invalido": 1,
      "pasta-nao-encontrada": 1,
      "cnpj-duplicado-na-planilha": 2,
    },
  },
  associados: [
    { nome: "Farmácia da Maria", existente: false, linhas: [2, 3] },
    { nome: "Drogaria Jumalti", existente: false, linhas: [4] },
    { nome: "Drogaria Popular", existente: true, linhas: [5] },
  ],
  avisos: ['A coluna "Telefone" foi ignorada.'],
};

/** A prévia de uma planilha sem nenhum erro. */
export const PREVIA_SEM_ERROS: Previa = {
  ...PREVIA_DE_IMPORTACAO,
  linhas: LINHAS_DA_PREVIA_DE_EXEMPLO.slice(0, 3),
  resumo: {
    total: 3,
    validas: 3,
    comErro: 0,
    jaExistem: 0,
    associados: 2,
    lojasNovas: 3,
    porMotivo: {},
  },
  associados: PREVIA_DE_IMPORTACAO.associados.slice(0, 2),
  avisos: [],
};

/** A prévia de uma planilha em que nada pode ser gravado. */
export const PREVIA_SO_COM_ERROS: Previa = {
  ...PREVIA_DE_IMPORTACAO,
  linhas: LINHAS_DA_PREVIA_DE_EXEMPLO.slice(4),
  resumo: {
    total: 4,
    validas: 0,
    comErro: 4,
    jaExistem: 0,
    associados: 0,
    lojasNovas: 0,
    porMotivo: PREVIA_DE_IMPORTACAO.resumo.porMotivo,
  },
  associados: [],
  avisos: [],
};

export const CONCLUSAO_DE_EXEMPLO: Extract<
  RespostaDaConfirmacao,
  { status: 200 }
> = {
  status: 200,
  gravado: {
    associadosCriados: 2,
    lojasCriadas: 3,
    emailsGravados: 2,
    vinculosCriados: 3,
  },
  jaExistiam: 1,
  ignoradas: LINHAS_DA_PREVIA_DE_EXEMPLO.slice(4),
};
