import "server-only";

import {
  DependenciasNaoConfiguradas,
  type EmailsDoAssociado,
  type RegistroDeAvisos,
  type RegistroDeSituacao,
  type SituacaoDoAssociado,
} from "@/lib/situacao-do-associado/portas";

// Onde a situação do associado se liga ao banco. Hoje as fábricas lançam erro:
// quem consulta a situação trata o erro como "negado" (falha fechada). As
// versões em memória ficam em `src/testes/situacao-do-associado-em-memoria.ts`
// e servem só aos testes: nunca devem ser usadas aqui.

/** Cards #5 e #7: lê o `ativo` do associado. */
export function criarSituacaoDoAssociado(): SituacaoDoAssociado {
  throw new DependenciasNaoConfiguradas();
}

/** Cards #5 e #7: o histórico e o `ativo`, mudados juntos (`aplicarMudanca`, transacional). */
export function criarRegistroDeSituacao(): RegistroDeSituacao {
  throw new DependenciasNaoConfiguradas();
}

/** Cards #5 e #10: o último aviso de suspensão enviado (`reservarEnvio`, atômico). */
export function criarRegistroDeAvisos(): RegistroDeAvisos {
  throw new DependenciasNaoConfiguradas();
}

/** Card #7: os e-mails cadastrados do associado. */
export function criarEmailsDoAssociado(): EmailsDoAssociado {
  throw new DependenciasNaoConfiguradas();
}
