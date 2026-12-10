// Os limites da importação (card #15). Ficam num módulo sem dependências para a
// tela conferir o arquivo antes de enviar, com os mesmos números do servidor.

/**
 * 800 KB: a Server Action aceita 1 MB por padrão, e o limite não foi aumentado.
 * O resto do corpo é o formulário (o nome do arquivo e a impressão).
 */
export const TAMANHO_MAXIMO_DO_ARQUIVO = 800 * 1024;
export const LINHAS_MAXIMAS = 1000;
export const COLUNAS_MAXIMAS = 30;
export const CARACTERES_MAXIMOS_POR_CELULA = 500;

/** A soma dos tamanhos descompactados que o .xlsx declara tem de ficar abaixo. */
export const TAMANHO_MAXIMO_DESCOMPACTADO = 20 * 1024 * 1024;
export const ENTRADAS_MAXIMAS_DO_ZIP = 200;

/**
 * O endereço mais distante que uma célula ou linha do .xlsx pode ter. A
 * biblioteca de leitura monta a aba como uma matriz cheia, do A1 até a última
 * célula: uma só célula em XFD1048576 vira 17 bilhões de posições e derruba o
 * servidor. A planilha válida tem no máximo 1001 linhas e 30 colunas; a folga
 * cobre a formatação perdida que o Excel guarda mais abaixo ou à direita.
 */
export const LINHA_MAXIMA_DA_ABA = 100_000;
export const COLUNA_MAXIMA_DA_ABA = 16_384;
/** A maior linha vezes a maior coluna. */
export const CELULAS_MAXIMAS_DA_ABA = 2_000_000;

/** Por hora e por admin. */
export const LIMITE_DE_PREVIAS = { maximo: 20, janelaMs: 60 * 60 * 1000 };
export const LIMITE_DE_CONFIRMACOES = { maximo: 10, janelaMs: 60 * 60 * 1000 };

export const EXTENSOES_ACEITAS = [".xlsx", ".csv"] as const;
export const ACCEPT_DO_ARQUIVO =
  ".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv";
export const CAMINHO_DO_MODELO = "/modelo-importacao-associados.csv";
