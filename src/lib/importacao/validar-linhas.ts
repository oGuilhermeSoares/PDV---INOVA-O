import { z } from "zod";

import {
  normalizarCnpj,
  validarCnpj,
  type MotivoCnpjInvalido,
} from "@/lib/cnpj";
import {
  CAMPOS,
  type CampoDaPlanilha,
  type MapaDeColunas,
} from "@/lib/importacao/cabecalho";
import { normalizarNomeDeAssociado } from "@/lib/importacao/normalizar";
import type { Celula, Matriz, MotivoDaLinha } from "@/lib/importacao/tipos";

// Valida cada linha da planilha, sozinha e contra as outras (card #15). Só o
// que dá para saber sem consultar o SharePoint nem o cadastro: o resto (pasta,
// CNPJ já cadastrado) vem depois, em `analisar.ts`.

export type LinhaLida = {
  /** O número da linha na planilha (o cabeçalho é a linha 1). */
  numero: number;
  associado: string;
  associadoChave: string;
  /** Normalizado quando é válido; senão, o que veio na planilha. */
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string;
  cidade: string;
  emails: string[];
  pasta: string;
  motivos: MotivoDaLinha[];
};

const SEPARADORES_DE_EMAIL = /[;,\s]+/;
const SO_DIGITOS = /^\d+$/;
const email = z.email();

const MENSAGEM_DO_CNPJ: Record<MotivoCnpjInvalido, string> = {
  vazio: "O CNPJ está em branco.",
  tamanho: "O CNPJ precisa ter 14 caracteres.",
  caractere: "O CNPJ só pode ter números e letras.",
  repetido: "O CNPJ não pode ter todos os caracteres iguais.",
  digito: "Os dígitos verificadores do CNPJ não conferem.",
};

const MENSAGEM_DA_CELULA = {
  tipo: (campo: string) =>
    `${campo}: a célula tem data, número ou valor lógico no lugar de texto.`,
  longa: (campo: string) => `${campo}: o texto da célula é longo demais.`,
  "notacao-cientifica": (campo: string) =>
    campo === CAMPOS.cnpj.rotulo
      ? "CNPJ em formato numérico ilegível; formate a coluna como texto."
      : `${campo}: número em notação científica; formate a coluna como texto.`,
} as const;

type Leitura = { texto: string; ilegivel: MotivoDaLinha | null };

/** O texto da célula, ou o motivo de ela não servir. */
function ler(celula: Celula | undefined, campo: CampoDaPlanilha): Leitura {
  const rotulo = CAMPOS[campo].rotulo;
  if (celula === undefined) return { texto: "", ilegivel: null };
  if (typeof celula === "string") return { texto: celula, ilegivel: null };
  if ("numero" in celula) {
    // Só o CNPJ vem de número com sentido: o Excel tira os zeros da esquerda.
    // Mais de 14 dígitos não é um CNPJ com zeros a menos: a coluna está errada.
    if (campo === "cnpj" && SO_DIGITOS.test(celula.numero)) {
      if (celula.numero.length > 14) {
        return {
          texto: "",
          ilegivel: {
            codigo: "celula-ilegivel",
            mensagem: MENSAGEM_DA_CELULA["notacao-cientifica"](rotulo),
          },
        };
      }
      return { texto: celula.numero.padStart(14, "0"), ilegivel: null };
    }
    return { texto: celula.numero, ilegivel: null };
  }
  return {
    texto: "",
    ilegivel: {
      codigo: "celula-ilegivel",
      mensagem: MENSAGEM_DA_CELULA[celula.ilegivel](rotulo),
    },
  };
}

function dividirEmails(texto: string): string[] {
  return texto.split(SEPARADORES_DE_EMAIL).filter((parte) => parte !== "");
}

export function validarLinhas(
  matriz: Matriz,
  colunas: MapaDeColunas,
): LinhaLida[] {
  const lidas: LinhaLida[] = [];

  matriz.slice(1).forEach((celulas, i) => {
    if (celulas.every((celula) => celula === "")) return;

    const motivos: MotivoDaLinha[] = [];
    const campo = (nome: CampoDaPlanilha): string => {
      const indice = colunas[nome];
      if (indice === null) return "";
      const leitura = ler(celulas[indice], nome);
      if (leitura.ilegivel) motivos.push(leitura.ilegivel);
      return leitura.texto;
    };
    const obrigatorio = (nome: CampoDaPlanilha, texto: string) => {
      const indice = colunas[nome];
      const ilegivel = indice !== null && typeof celulas[indice] === "object";
      if (texto === "" && !ilegivel) {
        motivos.push({
          codigo: "campo-obrigatorio",
          mensagem: `${CAMPOS[nome].rotulo} é obrigatório.`,
        });
      }
    };

    const associado = campo("associado");
    const cnpjBruto = campo("cnpj");
    const razaoSocial = campo("razaoSocial");
    const nomeFantasia = campo("nomeFantasia");
    const cidade = campo("cidade");
    const textoDosEmails = campo("emails");
    const pasta = campo("pasta");

    const associadoChave = normalizarNomeDeAssociado(associado);
    obrigatorio("associado", associado);
    // Só pontuação ("...", "---"): a chave seria vazia e juntaria associados
    // diferentes num só.
    if (associado !== "" && associadoChave === "") {
      motivos.push({
        codigo: "campo-obrigatorio",
        mensagem: `${CAMPOS.associado.rotulo} é obrigatório: use um nome com letras ou números.`,
      });
    }
    obrigatorio("cnpj", cnpjBruto);
    obrigatorio("razaoSocial", razaoSocial);
    obrigatorio("pasta", pasta);

    let cnpj = normalizarCnpj(cnpjBruto);
    if (cnpjBruto !== "") {
      const resultado = validarCnpj(cnpjBruto);
      if (resultado.valido) cnpj = resultado.cnpj;
      else {
        motivos.push({
          codigo: "cnpj-invalido",
          mensagem: MENSAGEM_DO_CNPJ[resultado.motivo],
        });
      }
    }

    const emails: string[] = [];
    for (const parte of dividirEmails(textoDosEmails)) {
      if (!email.safeParse(parte).success) {
        motivos.push({
          codigo: "email-invalido",
          mensagem: `E-mail inválido: "${parte}".`,
        });
        continue;
      }
      const minusculo = parte.toLowerCase();
      if (!emails.includes(minusculo)) emails.push(minusculo);
    }

    lidas.push({
      numero: i + 2,
      associado,
      associadoChave,
      cnpj,
      razaoSocial,
      nomeFantasia,
      cidade,
      emails,
      pasta,
      motivos,
    });
  });

  marcarCnpjsRepetidos(lidas);
  return lidas;
}

/** O mesmo CNPJ em duas linhas ou mais: todas elas são marcadas. */
function marcarCnpjsRepetidos(lidas: LinhaLida[]): void {
  const contagem = new Map<string, number>();
  for (const linha of lidas) {
    if (!cnpjValido(linha)) continue;
    contagem.set(linha.cnpj, (contagem.get(linha.cnpj) ?? 0) + 1);
  }
  for (const linha of lidas) {
    if (cnpjValido(linha) && (contagem.get(linha.cnpj) ?? 0) > 1) {
      linha.motivos.push({
        codigo: "cnpj-duplicado-na-planilha",
        mensagem: "Este CNPJ aparece em mais de uma linha da planilha.",
      });
    }
  }
}

function cnpjValido(linha: LinhaLida): boolean {
  return validarCnpj(linha.cnpj).valido;
}
