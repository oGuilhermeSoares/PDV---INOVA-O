import {
  classificarMudanca,
  ehPastaInterna,
} from "@/lib/aviso-automatico/arquivo-novo";
import {
  ResyncNecessario,
  chaveDoItem,
  type ArquivoNovo,
  type DetectorDeMudancas,
  type LeitorDeAssociados,
  type MudancaDeItem,
  type PastasDasLojas,
  type PreferenciasDeAviso,
  type RepositorioDeAvisos,
  type Visibilidade,
} from "@/lib/aviso-automatico/portas";

// Lê o que mudou em cada drive desde o último cursor e põe os arquivos novos
// nos lotes (card #18). O cursor só avança DEPOIS de gravar: se cair no meio,
// a próxima execução lê a mesma página de novo, e `adicionarAoLote` é
// idempotente. Falha antes de gravar nunca perde arquivo.

/** Diferença entre o relógio do SharePoint e o do cron. */
export const MARGEM_DO_RELOGIO_MS = 10 * 60_000;
/** Páginas do Graph lidas por chamada ao detector. */
export const MAX_PAGINAS_POR_CHAMADA = 5;
/** Chamadas ao detector por drive, por execução (mesmo sem prazo). */
export const MAX_CHAMADAS_POR_DRIVE = 10;

export type DependenciasDeDeteccao = {
  detector: DetectorDeMudancas;
  repositorio: RepositorioDeAvisos;
  preferencias: PreferenciasDeAviso;
  leitor: LeitorDeAssociados;
  pastas: PastasDasLojas;
  visibilidade: Visibilidade;
  agora: () => Date;
  margemMs?: number;
  /** Páginas do Graph por chamada ao detector. */
  maxPaginas?: number;
  /** Chamadas ao detector por drive nesta execução. */
  maxChamadas?: number;
  /** Depois desta hora não começa trabalho novo; o cursor fica onde parou. Dividido entre os drives. */
  prazoEm?: Date;
  log?: (linha: string) => void;
};

/**
 * O portal só guarda e segue link do delta que seja do Graph, no drive pedido:
 * `https://graph.microsoft.com/v1.0/drives/{driveId}/...`, sem usuário, senha
 * nem porta. Um link adulterado no armazenamento não pode mandar o token do
 * Graph para outro host.
 */
export function linkDeCursorValido(link: string, driveId: string): boolean {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.hostname !== "graph.microsoft.com") {
    return false;
  }
  if (url.username !== "" || url.password !== "" || url.port !== "") {
    return false;
  }
  return [driveId, encodeURIComponent(driveId)].some((id) =>
    url.pathname.startsWith(`/v1.0/drives/${id}/`),
  );
}

type Local = { associadoId: string; lojaId: string } | null;

export async function detectarNovidades(
  deps: DependenciasDeDeteccao,
): Promise<{ novos: number }> {
  const pastas = await deps.pastas.todas();
  const drives = [...new Set(pastas.map((p) => p.driveId))];
  const log = deps.log ?? ((linha: string) => console.warn(linha));

  // Caches só desta execução.
  const locais = new Map<string, Promise<Local>>();
  const podeAvisar = new Map<
    string,
    Promise<{ pode: boolean; ligadoDesde: Date | null }>
  >();

  const localDe = (driveId: string, paiId: string): Promise<Local> => {
    const chave = `${driveId}|${paiId}`;
    let local = locais.get(chave);
    if (!local) {
      local = (async (): Promise<Local> => {
        const cadeia = await deps.visibilidade.ancestraisDe(driveId, paiId);
        if (!cadeia) return null;
        for (const ancestral of cadeia) {
          // `Interno` entre o arquivo e a pasta da loja, ou a própria pasta
          // ligada chamada `Interno`, esconde tudo (mesma ordem do #12).
          if (ehPastaInterna(ancestral.nome)) return null;
          const pasta = pastas.find(
            (p) => p.driveId === driveId && p.itemId === ancestral.id,
          );
          if (pasta) {
            return { associadoId: pasta.associadoId, lojaId: pasta.lojaId };
          }
        }
        return null;
      })();
      locais.set(chave, local);
    }
    return local;
  };

  const situacaoDoAssociado = (associadoId: string) => {
    let situacao = podeAvisar.get(associadoId);
    if (!situacao) {
      situacao = (async () => {
        const preferencia = await deps.preferencias.ler(associadoId);
        // Sem registro = ligado.
        if (preferencia && !preferencia.ligado) {
          return { pode: false, ligadoDesde: null };
        }
        const associado = await deps.leitor.paraAviso(associadoId);
        return {
          pode: associado?.ativo === true,
          // Religar vale pela data: o que foi criado antes não volta.
          ligadoDesde: preferencia ? preferencia.alteradoEm : null,
        };
      })();
      podeAvisar.set(associadoId, situacao);
    }
    return situacao;
  };

  async function processarPagina(
    itens: MudancaDeItem[],
    desde: Date,
    vistoEm: Date,
    ressincronizando: boolean,
    semTempo: () => boolean,
  ): Promise<{ novos: number; completa: boolean }> {
    const classes = itens.map((item) => ({
      item,
      classe: classificarMudanca(item, {
        desde,
        margemMs: deps.margemMs ?? MARGEM_DO_RELOGIO_MS,
      }),
    }));
    // Na enumeração inteira do resync, o que é antigo não está em lote.
    const relevantes = classes.filter(
      ({ classe }) =>
        classe === "novo" ||
        classe === "apagado" ||
        (classe === "renomeado" && !ressincronizando),
    );
    if (relevantes.length === 0) return { novos: 0, completa: true };

    // Uma consulta para a página toda.
    const emLote = await deps.repositorio.itensEmLotesAbertos(
      relevantes.map(({ item }) => ({
        driveId: item.driveId,
        itemId: item.itemId,
      })),
    );

    const novosPorAssociado = new Map<string, ArquivoNovo[]>();
    let novos = 0;

    for (const { item, classe } of relevantes) {
      if (semTempo()) return { novos: 0, completa: false };
      const estaEmLote = emLote.has(chaveDoItem(item.driveId, item.itemId));

      if (classe === "apagado") {
        if (estaEmLote) {
          await deps.repositorio.removerDoLote(item.driveId, item.itemId);
        }
        continue;
      }
      // Renomeado que não está em lote não interessa: nem consulta ancestrais.
      if (classe === "renomeado" && !estaEmLote) continue;

      const local = item.paiId ? await localDe(item.driveId, item.paiId) : null;
      if (!local) {
        // Movido para fora da pasta da loja (ou para Interno): sai do lote.
        if (estaEmLote) {
          await deps.repositorio.removerDoLote(item.driveId, item.itemId);
        }
        continue;
      }
      if (estaEmLote) {
        // Já visto (renomeado logo depois de criado): só troca o nome.
        await deps.repositorio.renomearNoLote(
          item.driveId,
          item.itemId,
          item.nome,
        );
        continue;
      }
      const situacao = await situacaoDoAssociado(local.associadoId);
      if (!situacao.pode) continue;
      if (situacao.ligadoDesde && item.criadoEm < situacao.ligadoDesde) {
        continue;
      }
      const lista = novosPorAssociado.get(local.associadoId) ?? [];
      lista.push({
        driveId: item.driveId,
        itemId: item.itemId,
        lojaId: local.lojaId,
        nome: item.nome,
        criadoEm: item.criadoEm,
      });
      novosPorAssociado.set(local.associadoId, lista);
      novos += 1;
    }

    for (const [associadoId, arquivos] of novosPorAssociado) {
      await deps.repositorio.adicionarAoLote({
        associadoId,
        vistoEm,
        arquivos,
      });
    }
    return { novos, completa: true };
  }

  async function detectarNoDrive(
    driveId: string,
    prazoDoDrive: Date | undefined,
  ): Promise<number> {
    const maxPaginas = deps.maxPaginas ?? MAX_PAGINAS_POR_CHAMADA;
    const maxChamadas = deps.maxChamadas ?? MAX_CHAMADAS_POR_DRIVE;
    const inicio = deps.agora();
    const semTempo = () =>
      prazoDoDrive !== undefined &&
      deps.agora().getTime() >= prazoDoDrive.getTime();
    const cursor = await deps.repositorio.lerCursor(driveId);

    if (!cursor) {
      // Primeira execução: só pega o "agora" do drive. Nada de aviso retroativo.
      const pagina = await deps.detector.buscarMudancas(driveId, null, {
        iniciar: true,
        maxPaginas,
      });
      if (!linkDeCursorValido(pagina.proximoLink, driveId)) {
        log(JSON.stringify({ evento: "aviso-automatico-cursor-invalido" }));
        return 0;
      }
      await deps.repositorio.avancarCursor(driveId, null, {
        link: pagina.proximoLink,
        atualizadoEm: inicio,
      });
      return 0;
    }

    const esperadoInicial = cursor.link;
    let esperado = esperadoInicial;
    let link: string | null = cursor.link;
    let ressincronizando = false;
    if (!linkDeCursorValido(cursor.link, driveId)) {
      // Link guardado que não é do Graph neste drive: nunca é usado.
      log(JSON.stringify({ evento: "aviso-automatico-cursor-invalido" }));
      link = null;
      ressincronizando = true;
    }
    let novos = 0;

    for (let chamadas = 0; chamadas < maxChamadas; chamadas++) {
      if (chamadas > 0 && semTempo()) return novos;

      let pagina;
      try {
        pagina = await deps.detector.buscarMudancas(driveId, link, {
          iniciar: false,
          maxPaginas,
        });
      } catch (e) {
        if (e instanceof ResyncNecessario && !ressincronizando) {
          // O link expirou: enumera o drive todo, filtrando pela data.
          ressincronizando = true;
          link = null;
          continue;
        }
        throw e;
      }

      const processada = await processarPagina(
        pagina.itens,
        cursor.atualizadoEm,
        inicio,
        ressincronizando,
        semTempo,
      );
      // Sem tempo para terminar a página: o cursor fica, a próxima lê de novo.
      if (!processada.completa) return novos;

      if (!linkDeCursorValido(pagina.proximoLink, driveId)) {
        log(JSON.stringify({ evento: "aviso-automatico-cursor-invalido" }));
        return novos;
      }
      const avancou = await deps.repositorio.avancarCursor(driveId, esperado, {
        link: pagina.proximoLink,
        // Página incompleta: a data fica, para a próxima continuar a comparar
        // com o mesmo "desde".
        atualizadoEm: pagina.completo ? inicio : cursor.atualizadoEm,
      });
      // CAS perdido: a outra execução ganhou, e só ela conta os novos.
      if (!avancou) return novos;
      novos += processada.novos;
      if (pagina.completo || pagina.proximoLink === link) return novos;
      esperado = pagina.proximoLink;
      link = pagina.proximoLink;
    }
    return novos;
  }

  let novos = 0;
  for (const [i, driveId] of drives.entries()) {
    const agora = deps.agora().getTime();
    if (deps.prazoEm && agora >= deps.prazoEm.getTime()) break;
    // O que sobra do prazo é dividido entre os drives que faltam.
    const prazoDoDrive = deps.prazoEm
      ? new Date(agora + (deps.prazoEm.getTime() - agora) / (drives.length - i))
      : undefined;
    novos += await detectarNoDrive(driveId, prazoDoDrive);
  }
  return { novos };
}
