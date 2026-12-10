import {
  ErroDeRede,
  type PedidoHttp,
  type RespostaHttp,
  type Transporte,
} from "@/lib/envio-cliente/enviar-em-partes";
import type { EnviadorDeEmail, MensagemParaEnvio } from "@/lib/email/portas";
import type {
  ArmazenamentoDeEnvios,
  ArquivoRecente,
  AvisoDoLote,
  ChecagemDeAcessoDoEnvio,
  DadosDoAviso,
  DependenciasDoEnvio,
  EnvioRegistrado,
  HistoricoDeEnvios,
  ItemConferido,
  LimitadorDeTaxa,
  LojaDoAssociado,
  PastaDaSecao,
  RepositorioDeArquivosEnviados,
} from "@/lib/envios/portas";
import { VALIDADE_DA_RESERVA_MS } from "@/lib/envios/portas";
import type { SecaoDeEnvio } from "@/lib/envios/secoes";

// Dublês das portas do envio, só para testes. Ficam fora de `src/lib` para
// nunca serem importados pelo código de produção.

export const SEGREDO_DE_TESTE = "t".repeat(40);
export const ORIGEM_DE_TESTE = "https://portal.exemplo.com.br";
export const AGORA_DE_TESTE = new Date("2026-11-27T12:00:00Z");

export type RelogioDeTeste = { agora: Date };

export function criarChecagemDeEnvioEmMemoria(dados: {
  logado: boolean;
  lojas: LojaDoAssociado[];
}): ChecagemDeAcessoDoEnvio {
  return {
    async lojaDoUsuario(_req, lojaId) {
      if (!dados.logado) return "sem-sessao";
      return dados.lojas.find((l) => l.id === lojaId) ?? null;
    },
  };
}

type ItemGuardado = ItemConferido & { driveId: string; conteudo: Uint8Array };
type SessaoGuardada = {
  driveId: string;
  pastaItemId: string;
  nome: string;
  tamanho: number;
};

export type ArmazenamentoEmMemoria = ArmazenamentoDeEnvios & {
  /** Cada chamada de `criarSessaoDeEnvio`, como chegou. */
  pedidosDeSessao: Parameters<ArmazenamentoDeEnvios["criarSessaoDeEnvio"]>[0][];
  sessoes: Map<string, SessaoGuardada>;
  itens: Map<string, ItemGuardado>;
  apagados: string[];
  /** Quando preenchido, toda chamada ao Graph lança este erro. */
  falhaCom: Error | null;
  /** Quando preenchida, a próxima sessão usa esta `uploadUrl`. */
  proximaUploadUrl: string | null;
  /** Em quanto tempo a sessão expira (padrão: 1 hora). */
  validadeDaSessaoMs: number;
  /**
   * Simula o navegador gravando na `uploadUrl`: cria o item na pasta da
   * sessão. Se o nome já existe, renomeia ("foto 1.jpg"), como o Graph faz
   * com `conflictBehavior: rename`. Devolve o itemId.
   */
  simularEnvio(
    uploadUrl: string,
    conteudo: Uint8Array,
    opcoes?: {
      tamanho?: number;
      nome?: string;
      criadoEm?: Date;
      criadoPorApp?: boolean;
    },
  ): string;
  /** Um item que já estava no SharePoint (padrão: criado pela equipe, não pelo app). */
  criarItemSolto(dados: {
    pastaPaiId: string;
    nome: string;
    conteudo: Uint8Array;
    criadoEm: Date;
    criadoPorApp?: boolean;
  }): string;
};

export function criarArmazenamentoEmMemoria(
  dados: {
    /** loja → seção → pasta. Seção ausente: a pasta não existe. */
    pastas: Record<string, Partial<Record<SecaoDeEnvio, PastaDaSecao>>>;
    links?: Record<string, string>;
  },
  relogio: RelogioDeTeste = { agora: AGORA_DE_TESTE },
): ArmazenamentoEmMemoria {
  const sessoes = new Map<string, SessaoGuardada>();
  const itens = new Map<string, ItemGuardado>();
  let contador = 0;

  const falhar = () => {
    if (armazenamento.falhaCom) throw armazenamento.falhaCom;
  };

  function nomeLivre(pastaPaiId: string, nome: string): string {
    const nomes = new Set(
      [...itens.values()]
        .filter((i) => i.pastaPaiId === pastaPaiId)
        .map((i) => i.nome),
    );
    if (!nomes.has(nome)) return nome;
    const ponto = nome.lastIndexOf(".");
    const base = ponto < 0 ? nome : nome.slice(0, ponto);
    const ext = ponto < 0 ? "" : nome.slice(ponto);
    for (let n = 1; ; n++) {
      const candidato = `${base} ${n}${ext}`;
      if (!nomes.has(candidato)) return candidato;
    }
  }

  const conferido = (item: ItemGuardado): ItemConferido => {
    const { id, nome, tamanho, pastaPaiId, criadoEm, criadoPorApp } = item;
    return { id, nome, tamanho, pastaPaiId, criadoEm, criadoPorApp };
  };

  const armazenamento: ArmazenamentoEmMemoria = {
    pedidosDeSessao: [],
    sessoes,
    itens,
    apagados: [],
    falhaCom: null,
    proximaUploadUrl: null,
    validadeDaSessaoMs: 3_600_000,

    async encontrarPastaDaSecao(lojaId, secao) {
      falhar();
      return dados.pastas[lojaId]?.[secao] ?? null;
    },
    async criarSessaoDeEnvio(pedido) {
      falhar();
      armazenamento.pedidosDeSessao.push(pedido);
      const uploadUrl =
        armazenamento.proximaUploadUrl ??
        `https://upload.exemplo.sharepoint.com/sessao/${++contador}`;
      armazenamento.proximaUploadUrl = null;
      sessoes.set(uploadUrl, {
        driveId: pedido.driveId,
        pastaItemId: pedido.pastaItemId,
        nome: pedido.nome,
        tamanho: pedido.tamanho,
      });
      return {
        uploadUrl,
        expiraEm: new Date(
          relogio.agora.getTime() + armazenamento.validadeDaSessaoMs,
        ).toISOString(),
      };
    },
    async conferirItem(driveId, itemId) {
      falhar();
      const item = itens.get(itemId);
      if (!item || item.driveId !== driveId) return null;
      return conferido(item);
    },
    async procurarItemDoEnvio(driveId, pastaItemId, { tamanho, desde }) {
      falhar();
      return [...itens.values()]
        .filter(
          (i) =>
            i.driveId === driveId &&
            i.pastaPaiId === pastaItemId &&
            i.tamanho === tamanho &&
            Date.parse(i.criadoEm) >= desde.getTime(),
        )
        .map(conferido);
    },
    async lerInicio(driveId, itemId, bytes) {
      falhar();
      const item = itens.get(itemId);
      if (!item || item.driveId !== driveId) throw new Error("sem item");
      return item.conteudo.slice(0, bytes);
    },
    async apagarItem(driveId, itemId) {
      falhar();
      const item = itens.get(itemId);
      if (item?.driveId === driveId) {
        itens.delete(itemId);
        armazenamento.apagados.push(itemId);
      }
    },
    async linkDaPasta(_driveId, pastaItemId) {
      falhar();
      return (
        dados.links?.[pastaItemId] ??
        `https://exemplo.sharepoint.com/sites/pdv/${pastaItemId}`
      );
    },

    simularEnvio(uploadUrl, conteudo, opcoes = {}) {
      const sessao = sessoes.get(uploadUrl);
      if (!sessao) throw new Error("sessão desconhecida");
      const id = `item-${++contador}`;
      itens.set(id, {
        id,
        driveId: sessao.driveId,
        pastaPaiId: sessao.pastaItemId,
        nome: nomeLivre(sessao.pastaItemId, opcoes.nome ?? sessao.nome),
        tamanho: opcoes.tamanho ?? conteudo.length,
        criadoEm: (opcoes.criadoEm ?? relogio.agora).toISOString(),
        criadoPorApp: opcoes.criadoPorApp ?? true,
        conteudo,
      });
      return id;
    },
    criarItemSolto({
      pastaPaiId,
      nome,
      conteudo,
      criadoEm,
      criadoPorApp = false,
    }) {
      const id = `item-${++contador}`;
      itens.set(id, {
        id,
        driveId: "drive-1",
        pastaPaiId,
        nome,
        tamanho: conteudo.length,
        criadoEm: criadoEm.toISOString(),
        criadoPorApp,
        conteudo,
      });
      return id;
    },
  };
  return armazenamento;
}

export type RepositorioEmMemoria = RepositorioDeArquivosEnviados & {
  registros: (EnvioRegistrado & {
    jti: string;
    avisado: boolean;
    /** Quando a reserva para o aviso começou (o lease), ou `null`. */
    avisandoDesde: Date | null;
  })[];
  /** jti → itemId do primeiro `concluir` que o usou. */
  tokens: Map<string, string>;
  /** itemId → jti que o reivindicou. */
  itens: Map<string, string>;
  /** Faz a próxima chamada a este método lançar o erro. */
  falhas: {
    liberarReserva: Error | null;
    marcarAvisados: Error | null;
  };
};

export function criarRepositorioEmMemoria(): RepositorioEmMemoria {
  const registros: RepositorioEmMemoria["registros"] = [];
  const tokens = new Map<string, string>();
  const itens = new Map<string, string>();
  const falhas: RepositorioEmMemoria["falhas"] = {
    liberarReserva: null,
    marcarAvisados: null,
  };
  // Reserva vencida (lease) conta como livre.
  const reservada = (r: { avisandoDesde: Date | null }, agora: Date): boolean =>
    r.avisandoDesde !== null &&
    agora.getTime() - r.avisandoDesde.getTime() < VALIDADE_DA_RESERVA_MS;

  return {
    registros,
    tokens,
    itens,
    falhas,
    async registrar(dados) {
      const mesmoItem = registros.find(
        (r) => r.driveId === dados.driveId && r.itemId === dados.itemId,
      );
      if (mesmoItem) {
        // Só quem registrou pode repetir.
        return mesmoItem.associadoId === dados.associadoId
          ? { tipo: "ok", envioId: mesmoItem.envioId }
          : { tipo: "conflito" };
      }
      const envioId = `envio-${registros.length + 1}`;
      registros.push({
        ...dados,
        envioId,
        avisado: false,
        avisandoDesde: null,
      });
      return { tipo: "ok", envioId };
    },
    async reivindicarToken(jti, itemId) {
      const antes = tokens.get(jti);
      if (antes !== undefined && antes !== itemId) return "usado-por-outro";
      const dono = itens.get(itemId);
      if (dono !== undefined && dono !== jti) return "item-ja-usado";
      if (antes === itemId) return "repetido";
      tokens.set(jti, itemId);
      itens.set(itemId, jti);
      return "novo";
    },
    async itensDeOutroToken(jti, itemIds) {
      return itemIds.filter((id) => {
        const dono = itens.get(id);
        return dono !== undefined && dono !== jti;
      });
    },
    async listarNaoAvisados(associadoId, ids, agora) {
      return registros
        .filter(
          (r) =>
            r.associadoId === associadoId &&
            !r.avisado &&
            !reservada(r, agora) &&
            ids.includes(r.envioId),
        )
        .map(({ jti: _jti, avisado: _a, avisandoDesde: _b, ...resto }) => {
          void _jti;
          void _a;
          void _b;
          return resto;
        });
    },
    async reservarParaAviso(associadoId, ids, agora) {
      // Atômico: marca o lease na hora, no mesmo passo que confere.
      const reservados: string[] = [];
      for (const r of registros) {
        if (
          r.associadoId === associadoId &&
          ids.includes(r.envioId) &&
          !r.avisado &&
          !reservada(r, agora)
        ) {
          r.avisandoDesde = agora;
          reservados.push(r.envioId);
        }
      }
      return reservados;
    },
    async liberarReserva(ids) {
      if (falhas.liberarReserva) throw falhas.liberarReserva;
      for (const r of registros) {
        if (ids.includes(r.envioId)) r.avisandoDesde = null;
      }
    },
    async marcarAvisados(ids) {
      if (falhas.marcarAvisados) throw falhas.marcarAvisados;
      for (const r of registros) {
        if (ids.includes(r.envioId)) {
          r.avisado = true;
          r.avisandoDesde = null;
        }
      }
    },
  };
}

export type LimitadorEmMemoria = LimitadorDeTaxa & {
  chaves: string[];
};

/** Conta as tentativas por chave; passou do limite, recusa até a janela virar. */
export function criarLimitadorEmMemoria(
  relogio: RelogioDeTeste = { agora: AGORA_DE_TESTE },
): LimitadorEmMemoria {
  const tentativas = new Map<string, number[]>();
  const chaves: string[] = [];
  return {
    chaves,
    async tentar(chave, limite, janelaMs) {
      chaves.push(chave);
      const agora = relogio.agora.getTime();
      const recentes = (tentativas.get(chave) ?? []).filter(
        (t) => agora - t < janelaMs,
      );
      if (recentes.length >= limite) {
        tentativas.set(chave, recentes);
        return {
          ok: false,
          tentarDeNovoEmMs: janelaMs - (agora - recentes[0]),
        };
      }
      recentes.push(agora);
      tentativas.set(chave, recentes);
      return { ok: true };
    },
  };
}

export type AvisoEmMemoria = AvisoDoLote & {
  enviados: DadosDoAviso[];
  falhaCom: Error | null;
};

export function criarAvisoEmMemoria(): AvisoEmMemoria {
  const aviso: AvisoEmMemoria = {
    enviados: [],
    falhaCom: null,
    async avisar(dados) {
      if (aviso.falhaCom) throw aviso.falhaCom;
      aviso.enviados.push(dados);
    },
  };
  return aviso;
}

export type EnviadorEmMemoria = EnviadorDeEmail & {
  enviados: MensagemParaEnvio[];
  /** Quando preenchido, todo `enviar` lança este erro (e não grava nada). */
  falhaCom: Error | null;
};

/** O envio de e-mail (card #9) em memória: grava o que "enviou" ou lança. */
export function criarEnviadorEmMemoria(): EnviadorEmMemoria {
  const enviador: EnviadorEmMemoria = {
    enviados: [],
    falhaCom: null,
    async enviar(mensagem) {
      if (enviador.falhaCom) throw enviador.falhaCom;
      enviador.enviados.push(mensagem);
    },
  };
  return enviador;
}

/** O histórico (card #5) em memória: arquivos por associado, mais recente primeiro. */
export function criarHistoricoEmMemoria(
  porAssociado: Record<string, ArquivoRecente[]>,
): HistoricoDeEnvios {
  return {
    async listarRecentes(associadoId, limite) {
      return [...(porAssociado[associadoId] ?? [])]
        .sort((a, b) => b.enviadoEm.getTime() - a.enviadoEm.getTime())
        .slice(0, limite);
    },
  };
}

export type CenarioDoEnvio = {
  deps: DependenciasDoEnvio;
  armazenamento: ArmazenamentoEmMemoria;
  repositorio: RepositorioEmMemoria;
  limitador: LimitadorEmMemoria;
  aviso: AvisoEmMemoria;
  relogio: RelogioDeTeste;
};

/** O cenário de sempre: duas lojas de dois associados, com as duas pastas. */
export function criarCenarioDoEnvio(
  opcoes: {
    logado?: boolean;
    pastas?: Record<string, Partial<Record<SecaoDeEnvio, PastaDaSecao>>>;
  } = {},
): CenarioDoEnvio {
  const relogio: RelogioDeTeste = { agora: AGORA_DE_TESTE };
  const armazenamento = criarArmazenamentoEmMemoria(
    {
      pastas: opcoes.pastas ?? {
        "loja-1": {
          antes: { driveId: "drive-1", pastaItemId: "pasta-antes-1" },
          depois: { driveId: "drive-1", pastaItemId: "pasta-depois-1" },
        },
        "loja-2": {
          antes: { driveId: "drive-1", pastaItemId: "pasta-antes-2" },
          depois: { driveId: "drive-1", pastaItemId: "pasta-depois-2" },
        },
      },
    },
    relogio,
  );
  const repositorio = criarRepositorioEmMemoria();
  const limitador = criarLimitadorEmMemoria(relogio);
  const aviso = criarAvisoEmMemoria();
  const deps: DependenciasDoEnvio = {
    checagem: criarChecagemDeEnvioEmMemoria({
      logado: opcoes.logado ?? true,
      lojas: [
        { associadoId: "assoc-1", id: "loja-1", nome: "Drogaria Jumalti" },
        { associadoId: "assoc-1", id: "loja-3", nome: "Drogaria Jumalti 2" },
      ],
    }),
    armazenamento,
    repositorio,
    limitador,
    aviso,
    segredo: SEGREDO_DE_TESTE,
    origemDoPortal: ORIGEM_DE_TESTE,
    agora: () => relogio.agora,
  };
  return { deps, armazenamento, repositorio, limitador, aviso, relogio };
}

export type GraphDeUploadEmMemoria = {
  transporte: Transporte;
  pedidos: PedidoHttp[];
  /** A próxima parte final chega ao servidor, mas a resposta se perde. */
  perderRespostaDaUltimaParte: boolean;
};

/**
 * O endereço de envio do Graph, em memória: aceita as partes em ordem, cria
 * o item no `armazenamento` quando a última chega, e, como o real, responde
 * 404 a qualquer pedido na sessão depois que o envio termina.
 */
export function criarGraphDeUploadEmMemoria(
  armazenamento: ArmazenamentoEmMemoria,
): GraphDeUploadEmMemoria {
  const estado = new Map<
    string,
    { esperado: number; bytes: Uint8Array[]; concluida: boolean }
  >();
  const graph: GraphDeUploadEmMemoria = {
    pedidos: [],
    perderRespostaDaUltimaParte: false,
    transporte: async (pedido) => {
      graph.pedidos.push(pedido);
      const sessao = armazenamento.sessoes.get(pedido.url);
      if (!sessao) return resposta(404);
      const e = estado.get(pedido.url) ?? {
        esperado: 0,
        bytes: [],
        concluida: false,
      };
      estado.set(pedido.url, e);
      if (e.concluida) return resposta(404);
      if (pedido.metodo === "DELETE") return resposta(204);
      if (pedido.metodo === "GET") {
        return resposta(200, {
          nextExpectedRanges: [`${e.esperado}-${sessao.tamanho - 1}`],
        });
      }
      const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(
        pedido.cabecalhos?.["Content-Range"] ?? "",
      );
      if (!m || Number(m[1]) !== e.esperado) return resposta(416);
      e.bytes.push(new Uint8Array(await pedido.corpo!.arrayBuffer()));
      e.esperado = Number(m[2]) + 1;
      if (e.esperado < sessao.tamanho) {
        return resposta(202, {
          nextExpectedRanges: [`${e.esperado}-${sessao.tamanho - 1}`],
        });
      }
      e.concluida = true;
      const todos = new Uint8Array(sessao.tamanho);
      let pos = 0;
      for (const b of e.bytes) {
        todos.set(b, pos);
        pos += b.length;
      }
      const id = armazenamento.simularEnvio(pedido.url, todos);
      if (graph.perderRespostaDaUltimaParte) throw new ErroDeRede();
      return resposta(201, { id });
    },
  };
  return graph;
}

function resposta(status: number, corpo: unknown = ""): RespostaHttp {
  return {
    status,
    corpo: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
    cabecalho: () => null,
  };
}

/** Os primeiros bytes de arquivos de verdade, para a conferência da assinatura. */
export const BYTES_DE_JPEG = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1,
]);
export const BYTES_DE_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52,
]);
export const BYTES_DE_EXECUTAVEL = new Uint8Array([
  0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0, 4, 0, 0, 0, 0xff, 0xff, 0, 0,
]);
