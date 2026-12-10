import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

import { DependenciasNaoConfiguradas } from "@/lib/acesso-a-arquivos/portas";
import { nomeDoErro } from "@/lib/registro-de-acessos/nome-do-erro";
import type { LimpadorDeAcessos } from "@/lib/registro-de-acessos/portas";
import { limparAcessosAntigos } from "@/lib/registro-de-acessos/retencao";

// A lógica da rota de cron que apaga os acessos com mais de N meses. O
// `route.ts` só liga. A rota é protegida por `CRON_SECRET` (o cron da Vercel
// manda `Authorization: Bearer <CRON_SECRET>`).

const CABECALHOS = { "Cache-Control": "private, no-store" };

const resposta = (corpo: unknown, status: number) =>
  Response.json(corpo, { status, headers: CABECALHOS });

/**
 * Compara em tempo constante: os dois lados viram um hash do mesmo tamanho
 * antes de `timingSafeEqual`, então o tamanho do segredo não vaza.
 */
function segredoConfere(recebido: string, esperado: string): boolean {
  const a = createHash("sha256").update(recebido).digest();
  const b = createHash("sha256").update(esperado).digest();
  return timingSafeEqual(a, b);
}

function tokenDoCabecalho(request: Request): string | null {
  const valor = request.headers.get("authorization");
  const partes = /^bearer\s+(\S+)$/i.exec(valor?.trim() ?? "");
  return partes ? partes[1] : null;
}

export function criarRotaDeLimpeza(dependencias: {
  configuracao: () => Promise<{
    cronSecret: string | undefined;
    meses: number;
  }>;
  limpador: () => LimpadorDeAcessos | Promise<LimpadorDeAcessos>;
  agora?: () => Date;
  log?: (linha: string) => void;
}) {
  const log = dependencias.log ?? ((linha: string) => console.warn(linha));
  const naoConfigurada = () =>
    resposta({ erro: "A limpeza de acessos não está configurada." }, 503);

  return async function limpar(request: Request): Promise<Response> {
    try {
      const { cronSecret, meses } = await dependencias.configuracao();
      if (!cronSecret) return naoConfigurada();

      const token = tokenDoCabecalho(request);
      if (token === null || !segredoConfere(token, cronSecret)) {
        return resposta({ erro: "Não autorizado." }, 401);
      }

      const limpador = await dependencias.limpador();
      const apagados = await limparAcessosAntigos(
        limpador,
        (dependencias.agora ?? (() => new Date()))(),
        meses,
      );
      return resposta({ apagados }, 200);
    } catch (e) {
      if (e instanceof DependenciasNaoConfiguradas) return naoConfigurada();
      log(
        JSON.stringify({
          evento: "limpeza-de-acessos-falhou",
          erro: nomeDoErro(e),
        }),
      );
      return resposta({ erro: "Não foi possível limpar os acessos." }, 500);
    }
  };
}
