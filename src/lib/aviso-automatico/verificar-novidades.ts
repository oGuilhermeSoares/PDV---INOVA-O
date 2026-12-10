import {
  detectarNovidades,
  type DependenciasDeDeteccao,
} from "@/lib/aviso-automatico/detectar";
import {
  PRAZO_DO_ENVIO_MS,
  PRAZO_MS,
  enviarLotesVencidos,
  type DependenciasDeEnvio,
  type ResultadoDoEnvio,
} from "@/lib/aviso-automatico/enviar-lotes";

// Uma execução do cron: primeiro fecha e envia os lotes vencidos, depois lê o
// que mudou e põe nos lotes. Só devolve contagens: nunca nome de arquivo,
// e-mail, link do delta ou token.

export type DependenciasDaVerificacao = Omit<
  DependenciasDeDeteccao,
  "prazoEm"
> &
  Omit<DependenciasDeEnvio, "prazoEm">;

export type ResultadoDaVerificacao = { novos: number } & ResultadoDoEnvio;

export async function verificarNovidades(
  deps: DependenciasDaVerificacao,
): Promise<ResultadoDaVerificacao> {
  // Destino desligado: o aviso está fora do ar, nem lê o drive.
  if (deps.destino === "desligado") {
    return {
      novos: 0,
      lotesEnviados: 0,
      lotesDescartados: 0,
      lotesIncertos: 0,
      falhas: 0,
    };
  }

  // Cada fase tem o seu orçamento: o ENVIO vem primeiro, com no máximo 15 s,
  // para uma detecção lenta nunca deixar um lote vencido sem sair. A detecção
  // fica com o resto dos 45 s.
  const inicio = deps.agora().getTime();
  const envio = await enviarLotesVencidos({
    ...deps,
    prazoEm: new Date(inicio + PRAZO_DO_ENVIO_MS),
  });
  const { novos } = await detectarNovidades({
    ...deps,
    prazoEm: new Date(inicio + PRAZO_MS),
  });
  return { novos, ...envio };
}
