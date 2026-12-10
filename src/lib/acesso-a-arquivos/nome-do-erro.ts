/** Só o nome do erro, para o log: a mensagem pode trazer URL, token ou dado interno. */
export const nomeDoErro = (e: unknown): string =>
  e instanceof Error ? e.name : typeof e;
