import "server-only";

import { EmailNaoConfigurado, type EnviadorDeEmail } from "@/lib/email/portas";

// Onde o e-mail se liga ao Microsoft Graph. Enquanto o card #9 não existe,
// lança `EmailNaoConfigurado`: não há envio "de mentira" no console, que
// faria o portal achar que a equipe foi avisada.

/** Card #9: envia pelo Graph, com a caixa de `EMAIL_REMETENTE`. */
export function criarEnviadorDeEmail(): EnviadorDeEmail {
  throw new EmailNaoConfigurado();
}
