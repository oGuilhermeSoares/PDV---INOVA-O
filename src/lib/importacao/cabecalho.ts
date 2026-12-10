import { normalizarNomeDePasta } from "@/lib/importacao/normalizar";
import { PlanilhaRecusada, type Celula } from "@/lib/importacao/tipos";

// O cabeçalho da planilha (card #15): a linha 1 é obrigatória, e as colunas são
// reconhecidas pelo nome (sem acento, sem diferença de maiúsculas) e por
// sinônimos, em qualquer ordem.

export type CampoDaPlanilha =
  | "associado"
  | "cnpj"
  | "razaoSocial"
  | "nomeFantasia"
  | "cidade"
  | "emails"
  | "pasta";

export type MapaDeColunas = Record<CampoDaPlanilha, number | null>;

type Definicao = {
  rotulo: string;
  obrigatorio: boolean;
  /** Já normalizados com `normalizarNomeDePasta` ("e-mails" vira "e mails"). */
  sinonimos: string[];
};

/** O rótulo é o do modelo; a ordem é a das colunas do modelo. */
export const CAMPOS: Record<CampoDaPlanilha, Definicao> = {
  associado: {
    rotulo: "Nome do associado",
    obrigatorio: true,
    sinonimos: ["nome do associado", "associado", "nome associado", "nome"],
  },
  cnpj: {
    rotulo: "CNPJ",
    obrigatorio: true,
    sinonimos: ["cnpj", "cnpj da loja", "cnpj loja"],
  },
  razaoSocial: {
    rotulo: "Razão social",
    obrigatorio: true,
    sinonimos: ["razao social", "razao"],
  },
  nomeFantasia: {
    rotulo: "Nome fantasia",
    obrigatorio: false,
    sinonimos: ["nome fantasia", "fantasia"],
  },
  cidade: {
    rotulo: "Cidade",
    obrigatorio: false,
    sinonimos: ["cidade", "municipio"],
  },
  emails: {
    rotulo: "E-mails",
    obrigatorio: true,
    sinonimos: ["e mails", "e mail", "emails", "email"],
  },
  pasta: {
    rotulo: "Pasta no SharePoint",
    obrigatorio: true,
    sinonimos: [
      "pasta no sharepoint",
      "pasta",
      "nome da pasta",
      "pasta sharepoint",
      "nome da pasta no sharepoint",
    ],
  },
};

const CAMPOS_EM_ORDEM = Object.keys(CAMPOS) as CampoDaPlanilha[];

export function mapearCabecalho(cabecalho: Celula[]): {
  colunas: MapaDeColunas;
  /** O nome das colunas que a importação não usa (desconhecidas ou repetidas). */
  ignoradas: string[];
} {
  const colunas = Object.fromEntries(
    CAMPOS_EM_ORDEM.map((campo) => [campo, null]),
  ) as MapaDeColunas;
  const ignoradas: string[] = [];

  cabecalho.forEach((celula, indice) => {
    if (typeof celula !== "string") {
      throw new PlanilhaRecusada(
        "cabecalho",
        `A coluna ${indice + 1} da linha 1 não tem um nome em texto. A linha 1 precisa ser o cabeçalho.`,
      );
    }
    if (celula === "") return;

    const nome = normalizarNomeDePasta(celula);
    const campo = CAMPOS_EM_ORDEM.find((c) =>
      CAMPOS[c].sinonimos.includes(nome),
    );
    if (campo && colunas[campo] === null) colunas[campo] = indice;
    else ignoradas.push(celula);
  });

  const faltando = CAMPOS_EM_ORDEM.filter(
    (campo) => CAMPOS[campo].obrigatorio && colunas[campo] === null,
  ).map((campo) => CAMPOS[campo].rotulo);
  if (faltando.length > 0) {
    throw new PlanilhaRecusada(
      "colunas-faltando",
      `Faltam colunas na linha 1: ${faltando.join(", ")}. Use o modelo para conferir os nomes.`,
    );
  }

  return { colunas, ignoradas };
}
