import "server-only";

import { normalizarCnpj } from "@/lib/cnpj";
import { JANELA_DE_DEDUPE_MS } from "@/lib/registro-de-acessos/dedupe";
import { nomeDoErro } from "@/lib/registro-de-acessos/nome-do-erro";
import type {
  EntradaDeArquivo,
  GravadorDeAcessos,
} from "@/lib/registro-de-acessos/portas";

// Quem registra um acesso nunca derruba quem pediu: se a gravação falha, só o
// nome do erro vai para o log (uma linha JSON), sem id, CNPJ, nome de arquivo,
// link nem mensagem. Não se guarda IP nem user-agent.

type Log = (linha: string) => void;

const logNoConsole: Log = (linha) => console.warn(linha);

function registrarFalha(tipo: "login" | "arquivo", erro: unknown, log: Log) {
  try {
    log(
      JSON.stringify({
        evento: "registro-de-acesso-falhou",
        tipo,
        erro: nomeDoErro(erro),
      }),
    );
  } catch {
    // O log também não pode derrubar quem chamou.
  }
}

/**
 * O associado entrou no portal. O card #10 chama depois de um login que deu
 * certo, com o CNPJ digitado no formulário. Nunca lança.
 */
export async function registrarLogin(
  gravador: GravadorDeAcessos,
  entrada: { associadoId: string; cnpjUsado: string; em?: Date },
  log: Log = logNoConsole,
): Promise<void> {
  try {
    await gravador.gravarLogin({
      associadoId: entrada.associadoId,
      cnpjUsado: normalizarCnpj(entrada.cnpjUsado),
      em: entrada.em ?? new Date(),
    });
  } catch (e) {
    registrarFalha("login", e, log);
  }
}

/**
 * O associado abriu ou baixou um arquivo. Repetições do mesmo associado, item e
 * ação dentro da janela contam uma vez. Nunca lança. O card #17 chama com
 * `acao: "baixou"` ao entregar o zip.
 */
export async function registrarArquivoAberto(
  gravador: GravadorDeAcessos,
  entrada: Omit<EntradaDeArquivo, "em">,
  opcoes: { janelaMs?: number; agora?: Date } = {},
  log: Log = logNoConsole,
): Promise<void> {
  try {
    const agora = opcoes.agora ?? new Date();
    const desde = new Date(
      agora.getTime() - (opcoes.janelaMs ?? JANELA_DE_DEDUPE_MS),
    );
    const jaRegistrado = await gravador.existeArquivoDesde(
      entrada.associadoId,
      entrada.itemId,
      entrada.acao,
      desde,
    );
    if (jaRegistrado) return;
    await gravador.gravarArquivo({ ...entrada, em: agora });
  } catch (e) {
    registrarFalha("arquivo", e, log);
  }
}
