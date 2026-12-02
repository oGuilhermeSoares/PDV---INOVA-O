import "server-only";

import { modeloAvisoEnvioEquipe } from "@/lib/email/modelos/aviso-envio-equipe";
import type { EnviadorDeEmail } from "@/lib/email/portas";
import { mascararEmail } from "@/lib/email/texto";
import type { AvisoDoLote } from "@/lib/envios/portas";

// O aviso do lote para a equipe (card #21), por e-mail. É o `AvisoDoLote` que
// o `fecharLote` do #20 chama uma vez por lote.
//
// Se a equipe preferir o Teams ao e-mail (pergunta em aberto com a Camila), a
// troca é só neste arquivo: o resumo e o modelo continuam os mesmos.

const MODELO = "aviso-envio-equipe";

/** `EMAIL_CAIXA_SETOR` não está configurada (ausente, vazia ou só espaços). */
export class CaixaDoSetorAusente extends Error {
  constructor() {
    super("EMAIL_CAIXA_SETOR não está configurada.");
    this.name = "CaixaDoSetorAusente";
  }
}

/** Uma linha JSON por falha: o que ler no log do servidor. */
export type RegistrarFalhaDoEmail = (linha: string) => void;

function registrarNoConsole(linha: string): void {
  console.error(linha);
}

/**
 * ATENÇÃO: `fecharLote` trata "resolver sem erro" como "a equipe foi avisada" e
 * marca os arquivos como avisados. Por isso `avisar` **lança** quando o e-mail
 * falha (ou não pode ser montado): é o que faz o #20 devolver a reserva e
 * deixar um novo fechar tentar de novo. Nunca engula o erro aqui.
 */
export function criarAvisoDoLoteComEmail({
  enviador,
  caixaSetor,
  registrar = registrarNoConsole,
}: {
  enviador: EnviadorDeEmail;
  /** `EMAIL_CAIXA_SETOR`: a caixa que recebe o aviso. */
  caixaSetor: string | undefined;
  registrar?: RegistrarFalhaDoEmail;
}): AvisoDoLote {
  return {
    async avisar(dados) {
      // Todos os arquivos falharam: não há o que avisar.
      if (dados.arquivos.length === 0) return;

      const caixa = caixaSetor?.trim();

      try {
        if (!caixa) throw new CaixaDoSetorAusente();
        const email = modeloAvisoEnvioEquipe(dados);
        await enviador.enviar({ ...email, para: [caixa] });
      } catch (erro) {
        // Só o nome do erro vai ao log: a mensagem do Graph pode trazer URL ou
        // token, e o nome dos arquivos e o link são do associado.
        try {
          registrar(
            JSON.stringify({
              evento: "email_falhou",
              modelo: MODELO,
              destinatarios: caixa ? [mascararEmail(caixa)] : [],
              erro: erro instanceof Error ? erro.name : typeof erro,
              em: new Date().toISOString(),
            }),
          );
        } catch {
          // O registro também não pode esconder o erro de quem chamou.
        }
        throw erro;
      }
    },
  };
}
