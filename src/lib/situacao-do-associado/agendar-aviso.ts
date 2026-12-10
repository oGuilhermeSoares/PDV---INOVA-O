import "server-only";

import { after } from "next/server";

import {
  avisarSuspensao,
  type DependenciasDoAviso,
} from "@/lib/situacao-do-associado/aviso-de-suspensao";

/**
 * Agenda o aviso para depois da resposta do login. Assim o tempo de resposta
 * não muda entre um associado suspenso e um CNPJ desconhecido (o envio e as
 * consultas ao banco não aparecem no relógio de quem digitou o CNPJ).
 *
 * O #10 é obrigado a usar este helper, e a rodar um trabalho equivalente (do
 * mesmo custo, sem enviar nada) para CNPJ desconhecido.
 *
 * `agendar` é injetável para os testes; o padrão é o `after` do Next.
 */
export function agendarAvisoDeSuspensao(
  deps: DependenciasDoAviso,
  associadoId: string,
  agendar: (tarefa: () => Promise<void>) => void = after,
): void {
  const tarefa = async () => {
    // `avisarSuspensao` nunca lança.
    await avisarSuspensao(deps, associadoId);
  };
  try {
    agendar(tarefa);
  } catch {
    // Sem escopo de requisição (fora do servidor do Next): roda do mesmo jeito,
    // sem esperar.
    void tarefa();
  }
}
