import "server-only";

import { segredoConfere, tokenDoCabecalho } from "@/lib/cron/autorizar-cron";
import type { RegraDoLote } from "@/lib/aviso-automatico/lote";
import { nomeDoErro } from "@/lib/aviso-automatico/nome-do-erro";
import { DependenciasNaoConfiguradas } from "@/lib/aviso-automatico/portas";
import {
  verificarNovidades,
  type DependenciasDaVerificacao,
} from "@/lib/aviso-automatico/verificar-novidades";

// A lógica da rota de cron do aviso automático (card #18). O `route.ts` só
// liga. Protegida por `CRON_SECRET`: o cron manda `Authorization: Bearer
// <CRON_SECRET>`. A resposta e o log só levam contagens e o nome do erro:
// nunca nome de arquivo, e-mail, link do delta nem token.

const CABECALHOS = { "Cache-Control": "private, no-store" };

const resposta = (corpo: unknown, status: number) =>
  Response.json(corpo, { status, headers: CABECALHOS });

export type ConfiguracaoDoAviso = {
  cronSecret: string | undefined;
  destino: "associado" | "equipe" | "desligado";
  regra: RegraDoLote;
};

export type PecasDaVerificacao = Omit<
  DependenciasDaVerificacao,
  "destino" | "regra" | "agora" | "log"
>;

export function criarRotaDeVerificacao(dependencias: {
  configuracao: () => Promise<ConfiguracaoDoAviso>;
  dependencias: () => PecasDaVerificacao | Promise<PecasDaVerificacao>;
  agora?: () => Date;
  log?: (linha: string) => void;
}) {
  const log = dependencias.log ?? ((linha: string) => console.warn(linha));
  const naoConfigurada = () =>
    resposta({ erro: "O aviso automático não está configurado." }, 503);

  return async function verificar(request: Request): Promise<Response> {
    try {
      const { cronSecret, destino, regra } = await dependencias.configuracao();
      if (!cronSecret) return naoConfigurada();

      const token = tokenDoCabecalho(request);
      if (token === null || !segredoConfere(token, cronSecret)) {
        return resposta({ erro: "Não autorizado." }, 401);
      }

      // Desligado por configuração: nem precisa das outras peças.
      if (destino === "desligado") return resposta({ ativo: false }, 200);

      const pecas = await dependencias.dependencias();
      const contagens = await verificarNovidades({
        ...pecas,
        destino,
        regra,
        agora: dependencias.agora ?? (() => new Date()),
        log,
      });
      return resposta({ ativo: true, ...contagens }, 200);
    } catch (e) {
      if (e instanceof DependenciasNaoConfiguradas) return naoConfigurada();
      log(
        JSON.stringify({
          evento: "aviso-automatico-verificacao-falhou",
          erro: nomeDoErro(e),
        }),
      );
      return resposta(
        { erro: "Não foi possível verificar os arquivos novos." },
        500,
      );
    }
  };
}
