"use server";

import { obterDependencias } from "@/lib/importacao/dependencias";
import {
  criarImportacao,
  type FalhaDaImportacao,
  type RespostaDaConfirmacao,
  type RespostaDaPrevia,
} from "@/lib/importacao/importar";
import type { ArquivoEnviado } from "@/lib/importacao/ler-planilha";
import { TAMANHO_MAXIMO_DO_ARQUIVO } from "@/lib/importacao/limites";

// As Server Actions da importação de associados (card #15). Só traduzem o
// formulário e chamam `criarImportacao`, onde ficam a sessão, o limite de taxa
// e as regras. O CSRF fica por conta da checagem de Origin que o Next já faz nas
// Server Actions. O corpo é limitado a 1 MB (padrão do Next), por isso o
// arquivo tem no máximo 800 KB.

const importacao = criarImportacao(obterDependencias);

async function lerArquivo(
  dados: FormData,
): Promise<{ arquivo: ArquivoEnviado } | { falha: FalhaDaImportacao }> {
  const valor = dados.get("arquivo");
  if (!(valor instanceof File) || valor.size === 0) {
    return {
      falha: { status: 400, erro: "Escolha uma planilha .xlsx ou .csv." },
    };
  }
  if (valor.size > TAMANHO_MAXIMO_DO_ARQUIVO) {
    return {
      falha: {
        status: 400,
        erro: `O arquivo passa de ${TAMANHO_MAXIMO_DO_ARQUIVO / 1024} KB. Divida a planilha em arquivos menores.`,
      },
    };
  }
  return {
    arquivo: {
      nome: valor.name,
      bytes: new Uint8Array(await valor.arrayBuffer()),
    },
  };
}

/** Passo 1: lê a planilha e devolve a prévia. Não grava nada. */
export async function previsualizarImportacao(
  dados: FormData,
): Promise<RespostaDaPrevia> {
  const lido = await lerArquivo(dados);
  if ("falha" in lido) return lido.falha;
  return importacao.previsualizar(lido.arquivo);
}

/** Passo 2: recebe o mesmo arquivo e a impressão da prévia, e grava. */
export async function confirmarImportacao(
  dados: FormData,
): Promise<RespostaDaConfirmacao> {
  const lido = await lerArquivo(dados);
  if ("falha" in lido) return lido.falha;
  const impressao = dados.get("impressao");
  return importacao.confirmar(
    lido.arquivo,
    typeof impressao === "string" ? impressao : "",
  );
}
