import readXlsxFile from "read-excel-file/node";

import { verificarZip } from "@/lib/importacao/verificar-zip";
import {
  PlanilhaRecusada,
  type Celula,
  type Matriz,
} from "@/lib/importacao/tipos";

// Lê a primeira aba de um .xlsx (card #15), só no servidor; devolve também os
// nomes de todas as abas, para avisar quando há mais de uma. A biblioteca
// devolve o valor em cache das fórmulas, nunca a fórmula. Os números chegam
// como o arquivo os guarda (texto), para o CNPJ não perder dígitos.
//
// Por que `readXlsxFile` (todas as abas) e não `readSheet`: na versão 9.3.20 da
// biblioteca só esta devolve os nomes das abas, e `readSheet` lê uma aba só mas
// sem os nomes. Não há função que liste os nomes sem parsear. O custo é
// limitado pelo `verificarZip` (20 MB descompactados, área das abas conferida).

type Numero = { numero: string };

const SO_DIGITOS = /^\d+$/;
const NOTACAO_CIENTIFICA = /e/i;

function converter(valor: unknown): Celula {
  if (valor === null || valor === undefined) return "";
  if (typeof valor === "string") return valor;
  if (typeof valor === "object" && valor !== null && "numero" in valor) {
    const { numero } = valor as Numero;
    if (SO_DIGITOS.test(numero)) return { numero };
    return {
      ilegivel: NOTACAO_CIENTIFICA.test(numero) ? "notacao-cientifica" : "tipo",
    };
  }
  // Data e booleano: não são texto.
  return { ilegivel: "tipo" };
}

export type LeituraDoXlsx = {
  /** As células da primeira aba. */
  matriz: Matriz;
  /** Os nomes de todas as abas, na ordem do arquivo. */
  abas: string[];
};

export async function lerXlsx(bytes: Uint8Array): Promise<LeituraDoXlsx> {
  verificarZip(bytes);

  let abas: { sheet: string; data: unknown[][] }[];
  try {
    abas = await readXlsxFile<Numero>(Buffer.from(bytes), {
      parseNumber: (texto): Numero => ({ numero: texto }),
    });
  } catch {
    throw new PlanilhaRecusada(
      "ilegivel",
      "Não foi possível ler a planilha. Confira se o arquivo é um .xlsx e tente de novo.",
    );
  }
  if (abas.length === 0) {
    throw new PlanilhaRecusada(
      "ilegivel",
      "A planilha não tem nenhuma aba. Salve o arquivo de novo e tente outra vez.",
    );
  }
  return {
    matriz: abas[0].data.map((linha) => linha.map(converter)),
    abas: abas.map((aba) => aba.sheet),
  };
}
