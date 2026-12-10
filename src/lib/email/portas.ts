// As portas do e-mail do portal. Quem envia de verdade é o card #9 (Microsoft
// Graph, a partir de `EMAIL_REMETENTE`); os avisos só conhecem estas portas.

/** Um e-mail pronto para envio: assunto, versão HTML e versão em texto simples. */
export type EmailMontado = {
  assunto: string;
  html: string;
  texto: string;
};

export type MensagemParaEnvio = EmailMontado & {
  para: readonly string[];
};

/**
 * Entrega o e-mail. **Lança** quando a entrega falha: quem chama decide o que
 * fazer (o aviso do #21 relança, para o #20 liberar a reserva e tentar de novo).
 * A mensagem do erro nunca deve ter URL nem token.
 *
 * Contrato a alinhar com o card #9, que implementa esta porta.
 */
export type EnviadorDeEmail = {
  enviar(mensagem: MensagemParaEnvio): Promise<void>;
};

/**
 * O envio de e-mail ainda não está ligado (card #9). Erro do módulo de e-mail,
 * que não conhece o módulo de envios: quem usa traduz para o que precisar.
 */
export class EmailNaoConfigurado extends Error {
  constructor() {
    super("Envio de e-mail não configurado (card #9).");
    this.name = "EmailNaoConfigurado";
  }
}
