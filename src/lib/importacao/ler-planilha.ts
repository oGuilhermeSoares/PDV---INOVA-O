import {
  CARACTERES_MAXIMOS_POR_CELULA,
  COLUNAS_MAXIMAS,
  LINHAS_MAXIMAS,
  TAMANHO_MAXIMO_DO_ARQUIVO,
} from "@/lib/importacao/limites";
import { lerCsv } from "@/lib/importacao/ler-csv";
import { lerXlsx } from "@/lib/importacao/ler-xlsx";
import {
  PlanilhaRecusada,
  type Celula,
  type Matriz,
} from "@/lib/importacao/tipos";

// A porta de entrada da leitura (card #15): confere a extensão e os bytes do
// arquivo e os limites da planilha, e devolve a matriz de células. Quem chama
// recebe `PlanilhaRecusada` com a mensagem para o admin.

export type ArquivoEnviado = { nome: string; bytes: Uint8Array };

const ASSINATURA_DO_ZIP = [0x50, 0x4b, 0x03, 0x04];

function extensaoDe(nome: string): "xlsx" | "csv" {
  const minusculo = nome.toLowerCase();
  if (minusculo.endsWith(".xlsx")) return "xlsx";
  if (minusculo.endsWith(".csv")) return "csv";
  throw new PlanilhaRecusada("extensao", "Envie uma planilha .xlsx ou .csv.");
}

function ehZip(bytes: Uint8Array): boolean {
  return ASSINATURA_DO_ZIP.every((byte, i) => bytes[i] === byte);
}

function conferirConteudo(extensao: "xlsx" | "csv", bytes: Uint8Array): void {
  const coerente =
    extensao === "xlsx" ? ehZip(bytes) : !ehZip(bytes) && !bytes.includes(0);
  if (!coerente) {
    throw new PlanilhaRecusada(
      "conteudo",
      `O conteúdo do arquivo não é um ${extensao === "xlsx" ? ".xlsx" : ".csv"} de verdade. Exporte a planilha de novo.`,
    );
  }
}

function aparar(celula: Celula): Celula {
  if (typeof celula !== "string") return celula;
  const texto = celula.trim();
  return texto.length > CARACTERES_MAXIMOS_POR_CELULA
    ? { ilegivel: "longa" }
    : texto;
}

function linhaEmBranco(linha: Celula[]): boolean {
  return linha.every((celula) => celula === "");
}

export type PlanilhaLida = {
  matriz: Matriz;
  /** Avisos que não impedem a importação, como as abas que não foram lidas. */
  avisos: string[];
};

export async function lerPlanilha(
  arquivo: ArquivoEnviado,
): Promise<PlanilhaLida> {
  const extensao = extensaoDe(arquivo.nome);
  if (arquivo.bytes.byteLength > TAMANHO_MAXIMO_DO_ARQUIVO) {
    throw new PlanilhaRecusada(
      "tamanho",
      `O arquivo passa de ${TAMANHO_MAXIMO_DO_ARQUIVO / 1024} KB. Divida a planilha em arquivos menores.`,
    );
  }
  conferirConteudo(extensao, arquivo.bytes);

  const avisos: string[] = [];
  let bruta: Celula[][];
  if (extensao === "xlsx") {
    const leitura = await lerXlsx(arquivo.bytes);
    bruta = leitura.matriz;
    if (leitura.abas.length > 1) {
      avisos.push(
        `A planilha tem ${leitura.abas.length} abas; só a primeira foi lida: ${leitura.abas[0]}.`,
      );
    }
  } else {
    bruta = lerCsv(arquivo.bytes);
  }

  const matriz = bruta.map((linha) => linha.map(aparar));
  while (matriz.length > 0 && linhaEmBranco(matriz[matriz.length - 1])) {
    matriz.pop();
  }

  if (matriz.length < 2) {
    throw new PlanilhaRecusada(
      "vazia",
      "A planilha não tem nenhuma linha de associado abaixo do cabeçalho.",
    );
  }
  if (matriz.length - 1 > LINHAS_MAXIMAS) {
    throw new PlanilhaRecusada(
      "linhas",
      `A planilha tem mais de ${LINHAS_MAXIMAS} linhas de associados. Divida-a em arquivos menores.`,
    );
  }
  if (matriz.some((linha) => linha.length > COLUNAS_MAXIMAS)) {
    throw new PlanilhaRecusada(
      "colunas",
      `A planilha tem mais de ${COLUNAS_MAXIMAS} colunas. Use só as colunas do modelo.`,
    );
  }
  return { matriz, avisos };
}
