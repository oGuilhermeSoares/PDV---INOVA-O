import type { RegraDoLote } from "@/lib/aviso-automatico/lote";
import { nomeDoErro } from "@/lib/aviso-automatico/nome-do-erro";
import {
  EnvioIncerto,
  VALIDADE_DA_RESERVA_MS,
  type AvisoDeNovidades,
  type EnviadorDeAvisos,
  type LeitorDeAssociados,
  type LoteDeAviso,
  type PreferenciasDeAviso,
  type RegistroDeAvisosEnviados,
  type RepositorioDeAvisos,
  type Visibilidade,
} from "@/lib/aviso-automatico/portas";

// Fecha os lotes vencidos e manda o aviso (card #18). No máximo UM e-mail por
// lote: quem reserva o lote envia. O lote só vira `enviando` imediatamente
// antes de chamar o enviador; se a execução morre antes, nenhum e-mail saiu e a
// reserva simplesmente vence. Se morre depois, ou se o enviador diz que pode ter
// saído (`EnvioIncerto`), o lote vira `incerto` e NUNCA é reenviado.

/** Tempo total de uma execução antes de parar de começar trabalho novo (o `maxDuration` é 60 s). */
export const PRAZO_MS = 45_000;
/** A parte do prazo reservada ao envio dos lotes vencidos, que vem antes da detecção. */
export const PRAZO_DO_ENVIO_MS = 15_000;
/** Espera depois da 1ª, 2ª, 3ª e 4ª falha; a 5ª falha encerra o lote. */
export const ESPERAS_DE_NOVA_TENTATIVA_MS = [15, 30, 60, 60].map(
  (m) => m * 60_000,
);
export const MAXIMO_DE_TENTATIVAS = ESPERAS_DE_NOVA_TENTATIVA_MS.length + 1;
const TENTATIVAS_PARA_MARCAR_ENVIADO = 3;
const TAMANHO_MAXIMO_DO_NOME = 120;

/** Quanto esperar depois da falha número `tentativa`; `null` = falhou de vez. */
export function esperaDaTentativa(tentativa: number): number | null {
  const n = Number.isFinite(tentativa) ? Math.max(Math.floor(tentativa), 1) : 1;
  if (n >= MAXIMO_DE_TENTATIVAS) return null;
  return ESPERAS_DE_NOVA_TENTATIVA_MS[n - 1];
}

/**
 * O nome do arquivo vem de quem subiu: tira controles e marcas de direção do
 * Unicode (`fatura\u202Egpj.exe`) e corta em 120 caracteres. O modelo de e-mail
 * (PR B) ainda assim SEMPRE escapa HTML.
 */
export function limparNomeDeArquivo(nome: string): string {
  const limpo = nome.replace(
    /[\p{Cc}\u202A-\u202E\u2066-\u2069\u200E\u200F]/gu,
    "",
  );
  const letras = Array.from(limpo);
  return letras.length > TAMANHO_MAXIMO_DO_NOME
    ? `${letras.slice(0, TAMANHO_MAXIMO_DO_NOME - 1).join("")}…`
    : limpo;
}

export type ResultadoDoEnvio = {
  lotesEnviados: number;
  lotesDescartados: number;
  lotesIncertos: number;
  falhas: number;
};

export type DependenciasDeEnvio = {
  repositorio: RepositorioDeAvisos;
  preferencias: PreferenciasDeAviso;
  leitor: LeitorDeAssociados;
  visibilidade: Visibilidade;
  enviador: EnviadorDeAvisos;
  registro: RegistroDeAvisosEnviados;
  destino: "associado" | "equipe" | "desligado";
  regra: RegraDoLote;
  agora: () => Date;
  /** Depois desta hora não começa lote novo. */
  prazoEm?: Date;
  log?: (linha: string) => void;
};

type Associado = NonNullable<
  Awaited<ReturnType<LeitorDeAssociados["paraAviso"]>>
>;

/** Os e-mails que recebem, sem vazios nem repetidos. Associado inativo não recebe. */
export function destinatariosDoAviso(
  associado: Pick<Associado, "ativo" | "emails">,
): string[] {
  if (!associado.ativo) return [];
  const vistos = new Set<string>();
  const lista: string[] = [];
  for (const bruto of associado.emails) {
    const email = bruto.trim();
    if (email === "" || vistos.has(email.toLowerCase())) continue;
    vistos.add(email.toLowerCase());
    lista.push(email);
  }
  return lista;
}

function montarAviso(
  lote: LoteDeAviso,
  associado: Associado,
  emails: string[],
  visiveis: LoteDeAviso["arquivos"],
): AvisoDeNovidades {
  const lojas: AvisoDeNovidades["lojas"] = [];
  for (const arquivo of visiveis) {
    let loja = lojas.find((l) => l.id === arquivo.lojaId);
    if (!loja) {
      loja = {
        id: arquivo.lojaId,
        nome:
          associado.lojas.find((l) => l.id === arquivo.lojaId)?.nome ?? "Loja",
        arquivos: 0,
        nomesDeArquivos: [],
      };
      lojas.push(loja);
    }
    loja.arquivos += 1;
    loja.nomesDeArquivos.push(limparNomeDeArquivo(arquivo.nome));
  }
  return {
    loteId: lote.id,
    associado: { id: associado.id, nome: associado.nome, emails },
    lojas,
    primeiroEm: lote.primeiroEm,
    ultimoEm: lote.ultimoEm,
  };
}

export async function enviarLotesVencidos(
  deps: DependenciasDeEnvio,
): Promise<ResultadoDoEnvio> {
  const resultado: ResultadoDoEnvio = {
    lotesEnviados: 0,
    lotesDescartados: 0,
    lotesIncertos: 0,
    falhas: 0,
  };
  if (deps.destino === "desligado") return resultado;
  const destino: "associado" | "equipe" = deps.destino;

  const log = deps.log ?? ((linha: string) => console.warn(linha));
  const registrarNoLog = (evento: string, extra: object) =>
    log(JSON.stringify({ evento, ...extra }));
  const prazoVencido = () =>
    deps.prazoEm !== undefined &&
    deps.agora().getTime() >= deps.prazoEm.getTime();

  /** `parar`: o prazo acabou no meio; os lotes que sobraram ficam para a próxima. */
  async function processar(vencido: LoteDeAviso): Promise<"seguir" | "parar"> {
    // O envio estava em curso e a reserva venceu: o e-mail pode ter saído.
    if (vencido.estado === "enviando") {
      if (await deps.repositorio.marcarIncerto(vencido.id)) {
        resultado.lotesIncertos += 1;
        registrarNoLog("aviso-automatico-incerto", { loteId: vencido.id });
      }
      return "seguir";
    }
    // Reservado e esquecido: nenhum e-mail saiu. Volta a aberto, sem contar falha.
    if (vencido.estado === "reservado") {
      await deps.repositorio.liberarReserva(vencido.id);
    }

    const lote = await deps.repositorio.reservarParaEnvio(
      vencido.id,
      deps.agora(),
      { validadeMs: VALIDADE_DA_RESERVA_MS, regra: deps.regra },
    );
    if (!lote) return "seguir"; // outra execução pegou, ou deixou de estar vencido

    const descartar = async (
      motivo: Parameters<RepositorioDeAvisos["marcarDescartado"]>[1],
    ) => {
      if (await deps.repositorio.marcarDescartado(lote.id, motivo)) {
        resultado.lotesDescartados += 1;
      }
    };

    let aviso: AvisoDeNovidades;
    try {
      // A equipe pode ter desligado enquanto o lote esperava.
      const preferencia = await deps.preferencias.ler(lote.associadoId);
      if (preferencia && !preferencia.ligado) {
        await descartar("desligado");
        return "seguir";
      }

      const associado = await deps.leitor.paraAviso(lote.associadoId);
      if (!associado || !associado.ativo) {
        await descartar("associado-inativo");
        return "seguir";
      }

      // O que o associado deixou de ver (ex.: foi para `Interno`) não vai.
      const visiveis: LoteDeAviso["arquivos"] = [];
      for (const arquivo of lote.arquivos) {
        if (prazoVencido()) {
          // Nada saiu: devolve o lote sem contar tentativa.
          await deps.repositorio.liberarReserva(lote.id);
          return "parar";
        }
        if (
          await deps.visibilidade.associadoVeOItem(
            lote.associadoId,
            arquivo.driveId,
            arquivo.itemId,
          )
        ) {
          visiveis.push(arquivo);
        }
      }
      if (visiveis.length === 0) {
        await descartar("sem-arquivos");
        return "seguir";
      }

      const emails = destinatariosDoAviso(associado);
      if (destino === "associado" && emails.length === 0) {
        await descartar("sem-destinatario");
        return "seguir";
      }

      aviso = montarAviso(lote, associado, emails, visiveis);
    } catch (e) {
      // Falhou antes de qualquer e-mail: solta a reserva e tenta na próxima.
      resultado.falhas += 1;
      registrarNoLog("aviso-automatico-falhou", {
        loteId: lote.id,
        etapa: "preparo",
        erro: nomeDoErro(e),
      });
      await deps.repositorio.liberarReserva(lote.id);
      return "seguir";
    }

    // Daqui em diante o e-mail pode sair: marca ANTES de chamar o enviador.
    if (
      !(await deps.repositorio.marcarEnviando(
        lote.id,
        deps.agora(),
        VALIDADE_DA_RESERVA_MS,
      ))
    ) {
      return "seguir"; // outro mexeu no lote
    }
    const tentativa = lote.tentativas + 1;

    try {
      if (destino === "equipe") await deps.enviador.avisarEquipe(aviso);
      else await deps.enviador.avisarAssociado(aviso);
    } catch (e) {
      if (e instanceof EnvioIncerto) {
        // Pode ter saído: não reenvia. A equipe confirma.
        registrarNoLog("aviso-automatico-incerto", {
          loteId: lote.id,
          erro: nomeDoErro(e),
        });
        if (await deps.repositorio.marcarIncerto(lote.id)) {
          resultado.lotesIncertos += 1;
        }
        return "seguir";
      }
      // Nada saiu, com certeza: devolve com espera, ou encerra depois de 5 falhas.
      const espera = esperaDaTentativa(tentativa);
      registrarNoLog("aviso-automatico-falhou", {
        loteId: lote.id,
        tentativa,
        erro: nomeDoErro(e),
        encerrado: espera === null,
      });
      const proxima =
        espera === null ? null : new Date(deps.agora().getTime() + espera);
      // `false`: outro (a reserva venceu) já marcou o lote; vale o que ele fez.
      if (await deps.repositorio.devolverComFalha(lote.id, proxima)) {
        resultado.falhas += 1;
      }
      return "seguir";
    }

    // O e-mail JÁ saiu. Daqui em diante, nunca reenviar.
    const em = deps.agora();
    let marcado: boolean | null = null;
    for (
      let i = 0;
      i < TENTATIVAS_PARA_MARCAR_ENVIADO && marcado === null;
      i++
    ) {
      try {
        marcado = await deps.repositorio.marcarEnviado(lote.id, em);
      } catch {
        // tenta de novo
      }
    }
    if (marcado === null) {
      registrarNoLog("aviso-automatico-incerto", { loteId: lote.id });
      try {
        if (await deps.repositorio.marcarIncerto(lote.id)) {
          resultado.lotesIncertos += 1;
        }
      } catch {
        // Fica "enviando": a reserva vence e a próxima execução marca incerto.
        resultado.lotesIncertos += 1;
      }
      return "seguir";
    }
    if (!marcado) return "seguir"; // o lote já tinha outro destino
    resultado.lotesEnviados += 1;

    try {
      await deps.registro.registrarAutomatico({
        associadoId: lote.associadoId,
        loteId: lote.id,
        destino,
        em,
      });
    } catch (e) {
      // O #14 deve reconciliar lotes `enviado` sem registro.
      registrarNoLog("aviso-automatico-registro-falhou", {
        loteId: lote.id,
        erro: nomeDoErro(e),
      });
    }
    return "seguir";
  }

  const vencidos = await deps.repositorio.lotesVencidos(
    deps.agora(),
    deps.regra,
  );

  for (const vencido of vencidos) {
    if (prazoVencido()) break;
    try {
      if ((await processar(vencido)) === "parar") break;
    } catch (e) {
      // Um lote com problema nunca derruba os demais.
      resultado.falhas += 1;
      registrarNoLog("aviso-automatico-lote-falhou", {
        loteId: vencido.id,
        erro: nomeDoErro(e),
      });
    }
  }

  return resultado;
}
