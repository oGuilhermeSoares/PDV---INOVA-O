import {
  decidirFechamento,
  type RegraDoLote,
} from "@/lib/aviso-automatico/lote";
import {
  ResyncNecessario,
  chaveDoItem,
  type ArquivoNovo,
  type AvisoDeNovidades,
  type DetectorDeMudancas,
  type EnviadorDeAvisos,
  type LeitorDeAssociados,
  type LoteDeAviso,
  type MudancaDeItem,
  type PaginaDeMudancas,
  type PastasDasLojas,
  type PreferenciasDeAviso,
  type RegistroDeAvisosEnviados,
  type RepositorioDeAvisos,
  type Visibilidade,
} from "@/lib/aviso-automatico/portas";

// Dublês em memória do aviso automático (card #18), só para testes. O
// repositório tem compare-and-set e reserva (lease) de verdade; nenhum método
// espera entre ler e gravar, então duas execuções simultâneas se comportam como
// no banco com escrita condicional.

export { ResyncNecessario };

/** Um link de delta válido (o do Graph, no drive pedido), para os testes. */
export const L = (nome: string, driveId = "drive-1"): string =>
  `https://graph.microsoft.com/v1.0/drives/${driveId}/root/delta?token=${nome}`;

/** Relógio que só anda quando o teste manda. */
export function criarRelogio(inicial: Date) {
  let agora = inicial.getTime();
  return {
    agora: () => new Date(agora),
    avancar(ms: number) {
      agora += ms;
    },
    definir(data: Date) {
      agora = data.getTime();
    },
  };
}

type Resposta = PaginaDeMudancas | Error;

/**
 * Detector roteirizável: cada chamada é respondida pelo que foi definido para
 * o link pedido. Chaves especiais: `"@iniciar"` (primeira execução) e
 * `"@enumerar"` (resync, sem link). Sem roteiro, devolve uma página vazia.
 */
export function criarDetectorEmMemoria() {
  const respostas = new Map<string, Resposta>();
  const chamadas: {
    driveId: string;
    link: string | null;
    iniciar: boolean;
    maxPaginas: number;
  }[] = [];
  const chave = (link: string | null, iniciar: boolean) =>
    iniciar ? "@iniciar" : link === null ? "@enumerar" : link;

  const detector: DetectorDeMudancas & {
    chamadas: typeof chamadas;
    /** Responde ao `link` (ou a "@iniciar" / "@enumerar") com esta página, ou lança este erro. */
    definir(link: string, resposta: Resposta): void;
  } = {
    chamadas,
    definir: (link, resposta) => void respostas.set(link, resposta),
    async buscarMudancas(driveId, link, opcoes) {
      chamadas.push({ driveId, link, ...opcoes });
      const resposta = respostas.get(chave(link, opcoes.iniciar));
      if (resposta instanceof Error) throw resposta;
      return (
        resposta ?? {
          itens: [],
          proximoLink: link ?? L("inicio", driveId),
          completo: true,
        }
      );
    },
  };
  return detector;
}

let proximoId = 0;

export function criarRepositorioEmMemoria() {
  const cursores = new Map<string, { link: string; atualizadoEm: Date }>();
  const lotes: LoteDeAviso[] = [];
  const vistos = new Set<string>();
  const motivosDeDescarte = new Map<string, string>();
  const copia = (l: LoteDeAviso): LoteDeAviso => structuredClone(l);
  const porId = (id: string) => lotes.find((l) => l.id === id);
  const aberto = (l: LoteDeAviso) => l.estado === "aberto";

  const venceu = (l: LoteDeAviso, agora: Date, regra: RegraDoLote): boolean => {
    if (l.estado === "aberto") {
      return l.proximaTentativaEm
        ? l.proximaTentativaEm.getTime() <= agora.getTime()
        : decidirFechamento(l, agora, regra).fechar;
    }
    if (l.estado === "reservado" || l.estado === "enviando") {
      return (
        l.reservadoAte !== null && l.reservadoAte.getTime() <= agora.getTime()
      );
    }
    return false;
  };

  const repositorio: RepositorioDeAvisos & {
    lotes: LoteDeAviso[];
    motivosDeDescarte: Map<string, string>;
    cursores: typeof cursores;
    /** Faz `marcarEnviado` lançar, como um banco que caiu depois do e-mail. */
    falharAoMarcarEnviado: boolean;
    /** Quantas vezes `marcarEnviado` foi chamado. */
    chamadasDeMarcarEnviado: number;
    /** Conta as chamadas, para os testes de "menos consultas". */
    chamadas: Record<string, number>;
  } = {
    lotes,
    motivosDeDescarte,
    cursores,
    falharAoMarcarEnviado: false,
    chamadasDeMarcarEnviado: 0,
    chamadas: {},

    async lerCursor(driveId) {
      const c = cursores.get(driveId);
      return c ? { ...c } : null;
    },

    async avancarCursor(driveId, esperado, novo) {
      const atual = cursores.get(driveId)?.link ?? null;
      if (atual !== esperado) return false;
      cursores.set(driveId, { ...novo });
      return true;
    },

    async adicionarAoLote({ associadoId, vistoEm, arquivos }) {
      const novos: ArquivoNovo[] = [];
      for (const a of arquivos) {
        const chave = chaveDoItem(a.driveId, a.itemId);
        if (vistos.has(chave)) continue;
        vistos.add(chave);
        novos.push({ ...a });
      }
      if (novos.length === 0) return;
      let lote = lotes.find((l) => l.associadoId === associadoId && aberto(l));
      if (!lote) {
        lote = {
          id: `lote-${++proximoId}`,
          associadoId,
          estado: "aberto",
          primeiroEm: vistoEm,
          ultimoEm: vistoEm,
          tentativas: 0,
          proximaTentativaEm: null,
          reservadoEm: null,
          reservadoAte: null,
          arquivos: [],
        };
        lotes.push(lote);
      }
      lote.arquivos.push(...novos);
      if (vistoEm.getTime() > lote.ultimoEm.getTime()) lote.ultimoEm = vistoEm;
    },

    async itensEmLotesAbertos(chaves) {
      repositorio.chamadas.itensEmLotesAbertos =
        (repositorio.chamadas.itensEmLotesAbertos ?? 0) + 1;
      const emLote = new Set(
        lotes
          .filter(aberto)
          .flatMap((l) =>
            l.arquivos.map((a) => chaveDoItem(a.driveId, a.itemId)),
          ),
      );
      return new Set(
        chaves
          .map((c) => chaveDoItem(c.driveId, c.itemId))
          .filter((c) => emLote.has(c)),
      );
    },

    async removerDoLote(driveId, itemId) {
      repositorio.chamadas.removerDoLote =
        (repositorio.chamadas.removerDoLote ?? 0) + 1;
      for (const l of lotes) {
        if (!aberto(l)) continue;
        const antes = l.arquivos.length;
        l.arquivos = l.arquivos.filter(
          (a) => !(a.driveId === driveId && a.itemId === itemId),
        );
        if (l.arquivos.length === antes) continue;
        vistos.delete(chaveDoItem(driveId, itemId));
        if (l.arquivos.length === 0) {
          l.estado = "descartado";
          motivosDeDescarte.set(l.id, "sem-arquivos");
        }
      }
    },

    async renomearNoLote(driveId, itemId, nome) {
      repositorio.chamadas.renomearNoLote =
        (repositorio.chamadas.renomearNoLote ?? 0) + 1;
      for (const l of lotes) {
        if (!aberto(l)) continue;
        for (const a of l.arquivos) {
          if (a.driveId === driveId && a.itemId === itemId) a.nome = nome;
        }
      }
    },

    async lotesVencidos(agora, regra) {
      return lotes.filter((l) => venceu(l, agora, regra)).map(copia);
    },

    async reservarParaEnvio(loteId, agora, { validadeMs, regra }) {
      const l = porId(loteId);
      if (!l || l.estado !== "aberto" || !venceu(l, agora, regra)) return null;
      l.estado = "reservado";
      l.reservadoEm = agora;
      l.reservadoAte = new Date(agora.getTime() + validadeMs);
      return copia(l);
    },

    async liberarReserva(loteId) {
      const l = porId(loteId);
      if (!l || l.estado !== "reservado") return false;
      l.estado = "aberto";
      l.reservadoEm = null;
      l.reservadoAte = null;
      return true;
    },

    async marcarEnviando(loteId, agora, validadeMs) {
      const l = porId(loteId);
      if (!l || l.estado !== "reservado") return false;
      l.estado = "enviando";
      l.tentativas += 1;
      l.reservadoAte = new Date(agora.getTime() + validadeMs);
      return true;
    },

    async marcarEnviado(loteId) {
      repositorio.chamadasDeMarcarEnviado += 1;
      if (repositorio.falharAoMarcarEnviado) throw new Error("banco caiu");
      const l = porId(loteId);
      if (!l || l.estado !== "enviando") return false;
      l.estado = "enviado";
      l.reservadoEm = null;
      l.reservadoAte = null;
      l.proximaTentativaEm = null;
      return true;
    },

    async devolverComFalha(loteId, proxima) {
      const l = porId(loteId);
      if (!l || l.estado !== "enviando") return false;
      l.reservadoEm = null;
      l.reservadoAte = null;
      if (proxima === null) {
        l.estado = "falhou";
        l.proximaTentativaEm = null;
      } else {
        l.estado = "aberto";
        l.proximaTentativaEm = proxima;
      }
      return true;
    },

    async marcarDescartado(loteId, motivo) {
      const l = porId(loteId);
      if (!l || (l.estado !== "aberto" && l.estado !== "reservado")) {
        return false;
      }
      l.estado = "descartado";
      l.reservadoEm = null;
      l.reservadoAte = null;
      motivosDeDescarte.set(loteId, motivo);
      return true;
    },

    async marcarIncerto(loteId) {
      const l = porId(loteId);
      if (!l || l.estado !== "enviando") return false;
      l.estado = "incerto";
      l.reservadoEm = null;
      l.reservadoAte = null;
      return true;
    },

    async loteAbertoDe(associadoId) {
      const l = lotes.find((x) => x.associadoId === associadoId && aberto(x));
      return l ? copia(l) : null;
    },
  };

  return repositorio;
}

export function criarPreferenciasEmMemoria() {
  const mapa = new Map<
    string,
    { ligado: boolean; alteradoEm: Date; alteradoPor: string }
  >();
  const preferencias: PreferenciasDeAviso & { mapa: typeof mapa } = {
    mapa,
    async ler(associadoId) {
      const p = mapa.get(associadoId);
      return p ? { ...p } : null;
    },
    async gravar(associadoId, ligado, por, em) {
      mapa.set(associadoId, { ligado, alteradoEm: em, alteradoPor: por });
    },
  };
  return preferencias;
}

type AssociadoParaAviso = NonNullable<
  Awaited<ReturnType<LeitorDeAssociados["paraAviso"]>>
>;

export function criarLeitorDeAssociadosEmMemoria(
  associados: AssociadoParaAviso[] = [],
) {
  const mapa = new Map(associados.map((a) => [a.id, a]));
  const leitor: LeitorDeAssociados & { mapa: typeof mapa } = {
    mapa,
    async paraAviso(associadoId) {
      const a = mapa.get(associadoId);
      return a ? structuredClone(a) : null;
    },
  };
  return leitor;
}

export function criarPastasEmMemoria(
  pastas: Awaited<ReturnType<PastasDasLojas["todas"]>> = [],
) {
  const lista = [...pastas];
  const dublê: PastasDasLojas & { lista: typeof lista } = {
    lista,
    async todas() {
      return lista.map((p) => ({ ...p }));
    },
  };
  return dublê;
}

/** A árvore de pastas e o conjunto de itens que o associado não enxerga. */
export function criarVisibilidadeEmMemoria() {
  const itens = new Map<
    string,
    { id: string; nome: string; paiId: string | null }
  >();
  const invisiveis = new Set<string>();
  const visibilidade: Visibilidade & {
    /** Registra um item (pasta ou arquivo) na árvore. */
    registrar(id: string, nome: string, paiId: string | null): void;
    invisiveis: Set<string>;
    /** Chamado a cada consulta de visibilidade (para o relógio andar). */
    aoConsultar?: () => void;
  } = {
    invisiveis,
    registrar: (id, nome, paiId) => void itens.set(id, { id, nome, paiId }),
    async associadoVeOItem(_associadoId, _driveId, itemId) {
      visibilidade.aoConsultar?.();
      return !invisiveis.has(itemId);
    },
    async ancestraisDe(_driveId, itemId) {
      if (!itens.has(itemId)) return null;
      const cadeia: { id: string; nome: string }[] = [];
      let atual = itens.get(itemId);
      while (atual) {
        cadeia.push({ id: atual.id, nome: atual.nome });
        atual = atual.paiId ? itens.get(atual.paiId) : undefined;
      }
      return cadeia;
    },
  };
  return visibilidade;
}

/** Enviador que guarda o que "enviou" e pode falhar. */
export function criarEnviadorEmMemoria() {
  const enviados: {
    destino: "associado" | "equipe";
    aviso: AvisoDeNovidades;
  }[] = [];
  const enviador: EnviadorDeAvisos & {
    enviados: typeof enviados;
    /** Quantas das próximas chamadas lançam. */
    falhasRestantes: number;
    falharSempre: boolean;
    /** Roda dentro da chamada de envio, antes de decidir se falha ou guarda. */
    aoEnviar?: () => Promise<void>;
    /** O que lançar quando falha (padrão: `Error`). Use `EnvioIncerto` para "pode ter saído". */
    erroAoFalhar?: unknown;
  } = {
    enviados,
    falhasRestantes: 0,
    falharSempre: false,
    async avisarAssociado(aviso) {
      await enviador.aoEnviar?.();
      verificarFalha();
      enviados.push({ destino: "associado", aviso: structuredClone(aviso) });
    },
    async avisarEquipe(aviso) {
      await enviador.aoEnviar?.();
      verificarFalha();
      enviados.push({ destino: "equipe", aviso: structuredClone(aviso) });
    },
  };
  function verificarFalha() {
    const erro = () => enviador.erroAoFalhar ?? new Error("e-mail fora do ar");
    if (enviador.falharSempre) throw erro();
    if (enviador.falhasRestantes > 0) {
      enviador.falhasRestantes -= 1;
      throw erro();
    }
  }
  return enviador;
}

export function criarRegistroDeAvisosEmMemoria() {
  const registros: Parameters<
    RegistroDeAvisosEnviados["registrarAutomatico"]
  >[0][] = [];
  const registro: RegistroDeAvisosEnviados & { registros: typeof registros } = {
    registros,
    async registrarAutomatico(r) {
      registros.push({ ...r });
    },
  };
  return registro;
}

/** Atalho: uma mudança de item com valores razoáveis. */
export function mudancaDeArquivo(
  itemId: string,
  extra: Partial<MudancaDeItem> = {},
): MudancaDeItem {
  return {
    itemId,
    driveId: "drive-1",
    nome: `${itemId}.jpg`,
    paiId: "pasta-loja",
    ehPasta: false,
    apagado: false,
    criadoEm: new Date(),
    criadoPorApp: false,
    ...extra,
  };
}

export const T0 = new Date("2026-12-02T12:00:00Z");
export const MINUTO = 60_000;

/**
 * Um drive com a árvore
 * `raiz > pasta-loja (loja-1, associado assoc-1) > {sub, Interno > sub-interno}`
 * e uma `fora`, mais um associado ativo com um e-mail e o cursor já gravado
 * em "t0" (então a primeira execução não é a de "iniciar").
 */
export async function criarCenarioDeAviso() {
  const relogio = criarRelogio(T0);
  const detector = criarDetectorEmMemoria();
  const repositorio = criarRepositorioEmMemoria();
  const preferencias = criarPreferenciasEmMemoria();
  const leitor = criarLeitorDeAssociadosEmMemoria([
    {
      id: "assoc-1",
      nome: "Drogaria Jumalti",
      ativo: true,
      emails: ["contato@exemplo.com"],
      lojas: [{ id: "loja-1", nome: "Jumalti Caxias" }],
    },
  ]);
  const pastas = criarPastasEmMemoria([
    {
      associadoId: "assoc-1",
      lojaId: "loja-1",
      driveId: "drive-1",
      itemId: "pasta-loja",
    },
  ]);
  const visibilidade = criarVisibilidadeEmMemoria();
  visibilidade.registrar("raiz", "Raiz", null);
  visibilidade.registrar("pasta-loja", "Jumalti", "raiz");
  visibilidade.registrar("sub", "Antes", "pasta-loja");
  visibilidade.registrar("interno", "Interno", "pasta-loja");
  visibilidade.registrar("sub-interno", "Contratos", "interno");
  visibilidade.registrar("fora", "Outra coisa", "raiz");
  const enviador = criarEnviadorEmMemoria();
  const registro = criarRegistroDeAvisosEmMemoria();
  await repositorio.avancarCursor("drive-1", null, {
    link: L("t0"),
    atualizadoEm: T0,
  });
  return {
    relogio,
    detector,
    repositorio,
    preferencias,
    leitor,
    pastas,
    visibilidade,
    enviador,
    registro,
  };
}
