import "server-only";

import type { DependenciasDoEnvio, EnvioRegistrado } from "@/lib/envios/portas";
import { tituloDaSecao } from "@/lib/envios/secoes";

// Fecha o lote: avisa a equipe, uma vez, dos arquivos que o associado acabou de
// enviar. Só vale para envios dele, desta loja, que ainda não entraram em aviso.
// Os ids são reservados antes de avisar (atômico), para dois fechar ao mesmo
// tempo nunca mandarem o mesmo aviso duas vezes.

export const LIMITE_DE_IDS_POR_LOTE = 50;
/** O teto de fechamentos por associado. */
export const FECHAR_POR_HORA = 100;
const JANELA_DO_LIMITE_MS = 60 * 60 * 1000;

export type EntradaDoFechar = { envioIds: string[] };

export type ResultadoDoFechar =
  | { tipo: "ok"; avisado: boolean; quantidade: number }
  | { tipo: "sem-sessao" }
  | { tipo: "nao-encontrado" }
  | { tipo: "limite"; tentarDeNovoEmMs: number }
  | { tipo: "invalido"; mensagem: string };

export async function fecharLote(
  deps: DependenciasDoEnvio,
  req: Request,
  lojaId: string,
  entrada: EntradaDoFechar,
): Promise<ResultadoDoFechar> {
  const loja = await deps.checagem.lojaDoUsuario(req, lojaId);
  if (loja === "sem-sessao") return { tipo: "sem-sessao" };
  if (loja === null) return { tipo: "nao-encontrado" };

  const limite = await deps.limitador.tentar(
    `fechar:${loja.associadoId}`,
    FECHAR_POR_HORA,
    JANELA_DO_LIMITE_MS,
  );
  if (!limite.ok) {
    return { tipo: "limite", tentarDeNovoEmMs: limite.tentarDeNovoEmMs };
  }

  if (
    entrada.envioIds.length === 0 ||
    entrada.envioIds.length > LIMITE_DE_IDS_POR_LOTE
  ) {
    return {
      tipo: "invalido",
      mensagem: `Informe de 1 a ${LIMITE_DE_IDS_POR_LOTE} envios.`,
    };
  }

  const agora = (deps.agora ?? (() => new Date()))();
  const ids = [...new Set(entrada.envioIds)];
  // O repositório já filtra por associado; a loja da rota filtra aqui.
  const candidatos = (
    await deps.repositorio.listarNaoAvisados(loja.associadoId, ids, agora)
  ).filter((e) => e.lojaId === loja.id);
  if (candidatos.length === 0) {
    return { tipo: "ok", avisado: false, quantidade: 0 };
  }

  // Só avisa o que esta chamada conseguiu reservar.
  const reservados = new Set(
    await deps.repositorio.reservarParaAviso(
      loja.associadoId,
      candidatos.map((e) => e.envioId),
      agora,
    ),
  );
  const envios = candidatos.filter((e) => reservados.has(e.envioId));
  if (envios.length === 0) return { tipo: "ok", avisado: false, quantidade: 0 };

  // Quase sempre é uma seção só. Se vierem duas, vai um aviso para cada.
  const porSecao = new Map<string, EnvioRegistrado[]>();
  for (const envio of envios) {
    const grupo = porSecao.get(envio.secao) ?? [];
    grupo.push(envio);
    porSecao.set(envio.secao, grupo);
  }

  let falhas = 0;
  for (const grupo of porSecao.values()) {
    const primeiro = grupo[0];
    const idsDoGrupo = grupo.map((e) => e.envioId);
    try {
      const linkPasta = await deps.armazenamento.linkDaPasta(
        primeiro.driveId,
        primeiro.pastaItemId,
      );
      await deps.aviso.avisar({
        loja: loja.nome,
        secao: tituloDaSecao(primeiro.secao),
        arquivos: grupo.map((e) => ({
          nome: e.nome,
          tamanhoBytes: e.tamanhoBytes,
        })),
        enviadoEm: agora,
        linkPasta,
      });
    } catch (erro) {
      // Os arquivos já estão no SharePoint: a falha do aviso não derruba. A
      // reserva volta, e um novo fechar tenta de novo. Só o nome do erro vai
      // ao log.
      falhas++;
      registrar("falha ao avisar a equipe", erro, loja.id, primeiro.secao);
      try {
        await deps.repositorio.liberarReserva(idsDoGrupo);
      } catch (erroAoLiberar) {
        // Sem a liberação, o lease vence sozinho em 5 minutos.
        registrar(
          "falha ao liberar a reserva do aviso",
          erroAoLiberar,
          loja.id,
          primeiro.secao,
        );
      }
      continue;
    }

    try {
      await deps.repositorio.marcarAvisados(idsDoGrupo);
    } catch (erro) {
      // O e-mail JÁ saiu. Não libera a reserva: liberar faria o próximo fechar
      // mandar o mesmo aviso de novo. Fica o lease, que vence em 5 minutos; se
      // alguém fechar de novo depois disso, o aviso pode sair em duplicata.
      // Duplicar um e-mail custa menos do que perder o aviso.
      registrar("falha ao marcar como avisado", erro, loja.id, primeiro.secao);
    }
  }

  return { tipo: "ok", avisado: falhas === 0, quantidade: envios.length };
}

/** Só o nome do erro vai ao log: a mensagem do Graph ou do banco pode trazer URL ou token. */
function registrar(
  o_que: string,
  erro: unknown,
  lojaId: string,
  secao: string,
): void {
  console.error(
    `[envio] ${o_que}:`,
    erro instanceof Error ? erro.name : typeof erro,
    { lojaId, secao },
  );
}
