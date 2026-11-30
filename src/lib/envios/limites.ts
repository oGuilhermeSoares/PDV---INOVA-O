// Limites do envio, puros e compartilhados entre o servidor e o navegador.

/** 1 GB, em base 1000, como o celular mostra o tamanho (pergunta 5). */
export const TAMANHO_MAXIMO = 1_000_000_000;

/** O Graph exige que cada parte seja múltipla de 320 KiB. */
export const MULTIPLO_DA_PARTE = 320 * 1024;

/** 10 MiB: 32 vezes 320 KiB. */
export const TAMANHO_DA_PARTE = 32 * MULTIPLO_DA_PARTE;
