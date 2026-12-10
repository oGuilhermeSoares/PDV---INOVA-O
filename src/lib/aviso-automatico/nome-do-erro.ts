/** Só o nome do erro vai para o log: a mensagem pode ter dado do associado ou link. */
export const nomeDoErro = (e: unknown): string =>
  e instanceof Error ? e.name : typeof e;
