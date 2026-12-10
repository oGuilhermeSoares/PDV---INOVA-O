import { nomeDoErro } from "@/lib/aviso-automatico/nome-do-erro";
import {
  DependenciasNaoConfiguradas,
  type LeitorDeAssociados,
  type LeitorDeSessaoDoAdmin,
  type PreferenciasDeAviso,
} from "@/lib/aviso-automatico/portas";

// A ação do interruptor "Aviso automático de material novo", na tela do
// associado no admin. Sem registro de preferência o aviso está LIGADO; a
// equipe só grava quando muda.

/** O id vem do navegador: só o formato de um id do portal. */
const FORMATO_DO_ID = /^[A-Za-z0-9_-]{1,64}$/;

export type ResultadoDoInterruptor =
  | { ok: true; ligado: boolean; alteradoEm: string; alteradoPor: string }
  | { ok: false; status: 400 | 401 | 404 | 500 | 503; erro: string };

export type AcaoDoInterruptor = (
  associadoId: string,
  ligado: boolean,
) => Promise<ResultadoDoInterruptor>;

export function criarAcaoDeInterruptor(dependencias: {
  sessao: LeitorDeSessaoDoAdmin;
  preferencias: PreferenciasDeAviso;
  /** Quando existe, confere que o associado é real (404 se não for). */
  associados?: LeitorDeAssociados;
  agora: () => Date;
  log?: (linha: string) => void;
}): AcaoDoInterruptor {
  const log = dependencias.log ?? ((linha: string) => console.warn(linha));

  return async function alterar(associadoId, ligado) {
    // Vem do navegador: confere o formato antes de qualquer coisa.
    if (
      typeof associadoId !== "string" ||
      !FORMATO_DO_ID.test(associadoId) ||
      typeof ligado !== "boolean"
    ) {
      return { ok: false, status: 400, erro: "Pedido inválido." };
    }

    try {
      const sessao = await dependencias.sessao.ler();
      if (!sessao) {
        return {
          ok: false,
          status: 401,
          erro: "Entre de novo para alterar o aviso.",
        };
      }

      if (
        dependencias.associados &&
        !(await dependencias.associados.paraAviso(associadoId))
      ) {
        return { ok: false, status: 404, erro: "Associado não encontrado." };
      }

      // `alteradoPor` é o nome de exibição da sessão (#6), o que a equipe reconhece.
      const por = sessao.nome.trim() || sessao.adminId;
      const em = dependencias.agora();
      await dependencias.preferencias.gravar(associadoId, ligado, por, em);
      log(
        JSON.stringify({
          evento: "aviso-automatico-alterado",
          associadoId,
          ligado,
          por: sessao.adminId,
          em: em.toISOString(),
        }),
      );
      return {
        ok: true,
        ligado,
        alteradoEm: em.toISOString(),
        alteradoPor: por,
      };
    } catch (e) {
      if (e instanceof DependenciasNaoConfiguradas) {
        return {
          ok: false,
          status: 503,
          erro: "O aviso automático ainda não está disponível.",
        };
      }
      log(
        JSON.stringify({
          evento: "aviso-automatico-alterar-falhou",
          erro: nomeDoErro(e),
        }),
      );
      return {
        ok: false,
        status: 500,
        erro: "Não foi possível alterar o aviso. Tente de novo.",
      };
    }
  };
}
