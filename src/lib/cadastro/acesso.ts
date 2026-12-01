// A garantia de que associado desativado não recebe código de login (card #7).
//
// Contrato para os cards #10 (pedir o código) e #11 (sessão do associado):
//
// - #10 acha o associado pelo CNPJ da loja (`BuscadorDeAssociadoPorCnpj`) e só
//   envia o código para o que `destinatariosDoCodigo` devolver, e só se a lista
//   não estiver vazia.
// - A resposta ao pedido de código de um associado desativado precisa ser
//   IDÊNTICA à de um CNPJ desconhecido, para ninguém descobrir quem existe.
// - #10 e #11 também conferem `ativo` ao validar uma sessão que já existe:
//   desativar bloqueia o login novo, e a sessão aberta cai na próxima checagem.

export type AssociadoParaLogin = {
  id: string;
  ativo: boolean;
  emails: string[];
};

/** Card #5. `cnpjNormalizado` é o CNPJ de qualquer loja do associado. */
export type BuscadorDeAssociadoPorCnpj = {
  buscar(cnpjNormalizado: string): Promise<AssociadoParaLogin | null>;
};

/** Para quem mandar o código de login. Vazio: não mande nada. */
export function destinatariosDoCodigo(
  associado: AssociadoParaLogin | null,
): string[] {
  if (!associado || !associado.ativo) return [];
  return [...associado.emails];
}
