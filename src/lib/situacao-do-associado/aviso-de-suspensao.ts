import { FORMATO_DE_ID } from "@/lib/situacao-do-associado/mudar-situacao";
import type {
  EmailsDoAssociado,
  RegistroDeAvisos,
} from "@/lib/situacao-do-associado/portas";

// Contrato para o login (card #10). Quem digita o CNPJ de um associado
// suspenso recebe, na tela, exatamente a mesma resposta de um CNPJ
// desconhecido (nada revela a suspensão). Os e-mails cadastrados recebem o
// aviso fixo abaixo, no máximo uma vez por associado a cada 24 h.

export const INTERVALO_DO_AVISO_MS = 24 * 60 * 60 * 1000;

/** Teto de destinatários por aviso. */
export const MAX_DESTINATARIOS = 5;

export const ASSUNTO_DO_AVISO = "Acesso ao Portal PDV suspenso";

/** Fixo: sem motivo, nome nem CNPJ. */
export const TEXTO_DO_AVISO =
  "O acesso da sua loja ao Portal PDV está suspenso. Fale com a equipe de PDV.";

export type ResultadoDoAviso =
  "enviado" | "limitado" | "falhou" | "sem-destinatarios";

/** Simples de propósito: um `@`, um ponto no domínio, sem espaço nem CR/LF. */
const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

/** Aparado, sem vazios, inválidos nem duplicados (sem diferenciar maiúsculas), até o teto. */
export function destinatariosValidos(emails: unknown): string[] {
  if (!Array.isArray(emails)) return [];
  const vistos = new Set<string>();
  const lista: string[] = [];
  for (const bruto of emails) {
    if (typeof bruto !== "string") continue;
    const email = bruto.trim();
    if (email === "" || email.length > 254 || !EMAIL.test(email)) continue;
    const chave = email.toLowerCase();
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    lista.push(email);
    if (lista.length === MAX_DESTINATARIOS) break;
  }
  return lista;
}

export type DependenciasDoAviso = {
  avisos: RegistroDeAvisos;
  cadastro: EmailsDoAssociado;
  enviar: (mensagem: {
    para: string[];
    assunto: string;
    texto: string;
  }) => Promise<void>;
  agora?: () => Date;
};

/**
 * Decide e envia o aviso. Recebe só o `associadoId`: os e-mails vêm do
 * cadastro, nunca de quem digitou algo na tela. Nunca lança (o login não pode
 * mudar de resposta por causa disso) e falha fechada: se não der para buscar os
 * e-mails ou reservar o envio, não envia. A reserva (`reservarEnvio`) é
 * atômica, então chamadas concorrentes mandam um e-mail só. Reserva antes de
 * enviar: uma falha de envio também espera o intervalo (melhor que repetir
 * e-mail).
 */
export async function avisarSuspensao(
  deps: DependenciasDoAviso,
  associadoId: string,
): Promise<ResultadoDoAviso> {
  try {
    if (typeof associadoId !== "string" || !FORMATO_DE_ID.test(associadoId)) {
      return "falhou";
    }
    const para = destinatariosValidos(
      await deps.cadastro.emailsDe(associadoId),
    );
    if (para.length === 0) return "sem-destinatarios";
    const agora = (deps.agora ?? (() => new Date()))();
    const reservou = await deps.avisos.reservarEnvio(
      associadoId,
      agora,
      INTERVALO_DO_AVISO_MS,
    );
    if (reservou !== true) return "limitado";
    await deps.enviar({
      para,
      assunto: ASSUNTO_DO_AVISO,
      texto: TEXTO_DO_AVISO,
    });
    return "enviado";
  } catch {
    return "falhou";
  }
}
