// Um clique no "Ver" pode virar mais de uma requisição (o leitor de PDF volta a
// pedir o arquivo). Para o histórico não encher de linhas repetidas, só a
// primeira conta dentro da janela. O `Range` não entra na regra: o 302 vai ao
// Graph, e quem manda `Range: bytes=1-` baixa o arquivo inteiro sem passar por
// este registro de novo.

/** Duas aberturas do mesmo item em até 10 minutos contam uma vez. */
export const JANELA_DE_DEDUPE_MS = 10 * 60_000;
