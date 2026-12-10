import type { AvisoDaTela } from "@/components/importacao/tipos";
import type {
  FalhaDaImportacao,
  RespostaDaConfirmacao,
  RespostaDaPrevia,
} from "@/lib/importacao/importar";
import type { Previa } from "@/lib/importacao/tipos";

// A máquina de estados da tela de importação (card #15), sem React: cada função
// recebe as ações e devolve o próximo estado. Assim dá para testar o cancelar, a
// falha ao confirmar e o clique duplo sem renderizar a tela.

/** As duas Server Actions; a prévia do design system troca por versões de mentira. */
export type AcoesDaImportacao = {
  previsualizar: (dados: FormData) => Promise<RespostaDaPrevia>;
  confirmar: (dados: FormData) => Promise<RespostaDaConfirmacao>;
};

export type EstadoDaImportacao =
  | { passo: "enviar"; erro: AvisoDaTela | null }
  | {
      passo: "revisar";
      arquivo: File;
      previa: Previa;
      aviso: AvisoDaTela | null;
    }
  | {
      passo: "concluir";
      resposta: Extract<RespostaDaConfirmacao, { status: 200 }>;
    };

export const ENVIAR: EstadoDaImportacao = { passo: "enviar", erro: null };

export const SEM_CONEXAO: AvisoDaTela = {
  tom: "erro",
  texto: "Não foi possível falar com o servidor. Tente de novo.",
};

/** O aviso para uma resposta que não é a esperada. */
export function avisoDaFalha(
  resposta: FalhaDaImportacao | { status: 409; erro: string },
): AvisoDaTela {
  return {
    tom:
      resposta.status === 503 || resposta.status === 409 ? "atencao" : "erro",
    texto: resposta.erro,
    precisaEntrar: resposta.status === 401 || undefined,
  };
}

/** Cancelar só descarta o estado: nenhuma ação é chamada. */
export function cancelar(): EstadoDaImportacao {
  return ENVIAR;
}

/** Envia o arquivo para a prévia. Falha: volta ao envio, com o aviso. */
export async function enviarArquivo(
  acoes: AcoesDaImportacao,
  arquivo: File,
): Promise<EstadoDaImportacao> {
  const dados = new FormData();
  dados.set("arquivo", arquivo);
  try {
    const resposta = await acoes.previsualizar(dados);
    if (resposta.status === 200) {
      return {
        passo: "revisar",
        arquivo,
        previa: resposta.previa,
        aviso: null,
      };
    }
    return { passo: "enviar", erro: avisoDaFalha(resposta) };
  } catch {
    return { passo: "enviar", erro: SEM_CONEXAO };
  }
}

/**
 * Confirma a importação. Qualquer falha mantém a revisão (com o aviso), para o
 * admin tentar de novo; o 409 traz a prévia nova, porque a planilha ou o
 * cadastro mudou e nada foi gravado.
 */
export async function confirmarImportacao(
  acoes: AcoesDaImportacao,
  arquivo: File,
  previa: Previa,
): Promise<EstadoDaImportacao> {
  const dados = new FormData();
  dados.set("arquivo", arquivo);
  dados.set("impressao", previa.impressao);
  try {
    const resposta = await acoes.confirmar(dados);
    if (resposta.status === 200) return { passo: "concluir", resposta };
    return {
      passo: "revisar",
      arquivo,
      previa: resposta.status === 409 ? (resposta.previa ?? previa) : previa,
      aviso: avisoDaFalha(resposta),
    };
  } catch {
    return { passo: "revisar", arquivo, previa, aviso: SEM_CONEXAO };
  }
}

/**
 * Uma trava contra o clique duplo: enquanto uma ação não termina, as chamadas
 * seguintes são ignoradas. Vale já no primeiro instante, antes de a tela
 * redesenhar o botão como desabilitado.
 */
export function criarTrava() {
  let ocupada = false;
  return async function umaVez<T>(acao: () => Promise<T>): Promise<T | null> {
    if (ocupada) return null;
    ocupada = true;
    try {
      return await acao();
    } finally {
      ocupada = false;
    }
  };
}
