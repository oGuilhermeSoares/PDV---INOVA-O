/** Só o nome do erro vai para o log: a mensagem pode ter dados do acesso. */
export const nomeDoErro = (e: unknown): string =>
  e instanceof Error ? e.name : typeof e;
