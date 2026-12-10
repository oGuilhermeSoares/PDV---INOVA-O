import type {
  AssociadoParaLogin,
  BuscadorDeAssociadoPorCnpj,
} from "@/lib/cadastro/acesso";
import {
  CnpjJaCadastrado,
  RegistroNaoEncontrado,
  UltimaLoja,
  type AssociadoCadastrado,
  type DependenciasDoCadastro,
  type LeitorDeSessaoDoAdmin,
  type LojaCadastrada,
  type NovaLoja,
  type RepositorioDoCadastro,
  type ResumoDoAssociado,
} from "@/lib/cadastro/portas";
import { ehBuscaPorCnpj, normalizarBusca } from "@/lib/cadastro/validacao";
import { normalizarCnpj } from "@/lib/cnpj";

// Dublês em memória do cadastro de associados (card #7), só para os testes. A
// versão de verdade vem do card #5 (banco) e do #6 (sessão).

/** CNPJs válidos usados nos testes e na prévia. */
export const CNPJ_JUMAUTI = "11222333000181";
export const CNPJ_FARMACIA_GERAL = "11444777000161";
export const CNPJ_OUTRA_LOJA = "45997418000153";

/**
 * O repositório de mentira. Respeita a unicidade do CNPJ como o banco faria e
 * grava tudo ou nada. Os contadores deixam o teste provar que uma ação sem
 * sessão não leu nem gravou nada.
 */
export function criarRepositorioEmMemoria(): RepositorioDoCadastro &
  BuscadorDeAssociadoPorCnpj & {
    leituras: number;
    gravacoes: number;
    /** Faz a próxima leitura ou gravação lançar este erro. */
    falharCom: unknown;
    /** Simula a corrida: este CNPJ "aparece" depois da pré-checagem. */
    cnpjQueApareceNaGravacao: string | null;
    associados: Map<string, AssociadoCadastrado>;
  } {
  const associados = new Map<string, AssociadoCadastrado>();
  let proximoId = 1;

  const lojaPorCnpj = (cnpj: string) => {
    for (const associado of associados.values()) {
      const loja = associado.lojas.find((l) => l.cnpj === cnpj);
      if (loja) return { associado, loja };
    }
    return null;
  };

  function lerOuFalhar() {
    repo.leituras++;
    if (repo.falharCom !== null) throw repo.falharCom;
  }

  function gravarOuFalhar() {
    repo.gravacoes++;
    if (repo.falharCom !== null) throw repo.falharCom;
  }

  /** O banco recusa o CNPJ que já existe (ou que "apareceu" na corrida). */
  function exigirCnpjLivre(cnpj: string) {
    const dono = lojaPorCnpj(cnpj);
    if (dono) {
      throw new CnpjJaCadastrado(
        cnpj,
        dono.associado.id,
        dono.associado.nome,
        dono.loja.razaoSocial,
      );
    }
    if (repo.cnpjQueApareceNaGravacao === cnpj) {
      throw new CnpjJaCadastrado(cnpj, "assoc-corrida", "Outra pessoa", "Loja");
    }
  }

  function criarLoja(associadoId: string, loja: NovaLoja): LojaCadastrada {
    return { ...loja, id: `loja-${proximoId++}`, associadoId };
  }

  const repo = {
    leituras: 0,
    gravacoes: 0,
    falharCom: null as unknown,
    cnpjQueApareceNaGravacao: null as string | null,
    associados,

    async listar({ texto }: { texto: string }): Promise<ResumoDoAssociado[]> {
      lerOuFalhar();
      const termo = normalizarBusca(texto);
      const cnpj = normalizarCnpj(texto);
      return [...associados.values()]
        .filter(
          (a) =>
            termo === "" ||
            normalizarBusca(a.nome).includes(termo) ||
            a.lojas.some(
              (l) =>
                normalizarBusca(l.razaoSocial).includes(termo) ||
                normalizarBusca(l.nomeFantasia ?? "").includes(termo),
            ) ||
            (ehBuscaPorCnpj(texto) &&
              a.lojas.some((l) => l.cnpj.includes(cnpj))),
        )
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
        .map(({ lojas, ...resto }) => ({ ...resto, lojas: lojas.length }));
    },

    async obter(id: string) {
      lerOuFalhar();
      return structuredClone(associados.get(id) ?? null);
    },

    async buscarLojaPorCnpj(cnpj: string) {
      lerOuFalhar();
      const dono = lojaPorCnpj(cnpj);
      if (!dono) return null;
      return {
        lojaId: dono.loja.id,
        associadoId: dono.associado.id,
        associadoNome: dono.associado.nome,
        razaoSocial: dono.loja.razaoSocial,
      };
    },

    async criarAssociado(dados: {
      nome: string;
      emails: string[];
      lojas: NovaLoja[];
    }) {
      gravarOuFalhar();
      const vistos = new Set<string>();
      for (const loja of dados.lojas) {
        exigirCnpjLivre(loja.cnpj);
        if (vistos.has(loja.cnpj)) {
          throw new CnpjJaCadastrado(
            loja.cnpj,
            "",
            dados.nome,
            loja.razaoSocial,
          );
        }
        vistos.add(loja.cnpj);
      }
      const id = `assoc-${proximoId++}`;
      const associado: AssociadoCadastrado = {
        id,
        nome: dados.nome,
        emails: [...dados.emails],
        ativo: true,
        lojas: dados.lojas.map((loja) => criarLoja(id, loja)),
        pastaLigada: false,
        ultimoAcessoEm: null,
        criadoEm: new Date("2026-12-01T12:00:00Z"),
        desativadoEm: null,
      };
      associados.set(id, associado);
      return structuredClone(associado);
    },

    async atualizarAssociado(
      id: string,
      dados: { nome: string; emails: string[] },
    ) {
      gravarOuFalhar();
      const associado = associados.get(id);
      if (!associado) throw new RegistroNaoEncontrado();
      associado.nome = dados.nome;
      associado.emails = [...dados.emails];
    },

    async adicionarLoja(associadoId: string, loja: NovaLoja) {
      gravarOuFalhar();
      const associado = associados.get(associadoId);
      if (!associado) throw new RegistroNaoEncontrado();
      exigirCnpjLivre(loja.cnpj);
      const nova = criarLoja(associadoId, loja);
      associado.lojas.push(nova);
      return { ...nova };
    },

    async atualizarLoja(lojaId: string, dados: Omit<NovaLoja, "cnpj">) {
      gravarOuFalhar();
      for (const associado of associados.values()) {
        const loja = associado.lojas.find((l) => l.id === lojaId);
        if (loja) {
          Object.assign(loja, dados);
          return;
        }
      }
      throw new RegistroNaoEncontrado();
    },

    async removerLoja(lojaId: string) {
      gravarOuFalhar();
      for (const associado of associados.values()) {
        const i = associado.lojas.findIndex((l) => l.id === lojaId);
        if (i >= 0) {
          // O banco confere a contagem dentro da transação (card #5).
          if (associado.lojas.length <= 1) throw new UltimaLoja();
          associado.lojas.splice(i, 1);
          return;
        }
      }
      throw new RegistroNaoEncontrado();
    },

    async definirAtivo(id: string, ativo: boolean) {
      gravarOuFalhar();
      const associado = associados.get(id);
      if (!associado) throw new RegistroNaoEncontrado();
      associado.ativo = ativo;
      associado.desativadoEm = ativo ? null : new Date("2026-12-02T12:00:00Z");
    },

    /** O que o card #10 consulta ao pedir o código de login. */
    async buscar(cnpjNormalizado: string): Promise<AssociadoParaLogin | null> {
      const dono = lojaPorCnpj(cnpjNormalizado);
      if (!dono) return null;
      const { id, ativo, emails } = dono.associado;
      return { id, ativo, emails: [...emails] };
    },
  };
  return repo;
}

export type RepositorioEmMemoria = ReturnType<typeof criarRepositorioEmMemoria>;

/** `logado: false` é a pessoa sem sessão de admin. */
export function criarSessaoEmMemoria(
  logado = true,
): LeitorDeSessaoDoAdmin & { leituras: number } {
  const sessao = {
    leituras: 0,
    async ler() {
      sessao.leituras++;
      return logado ? { adminId: "admin-1" } : null;
    },
  };
  return sessao;
}

/** Tudo ligado: sessão de admin e repositório em memória. */
export function criarDependenciasEmMemoria(logado = true) {
  const sessao = criarSessaoEmMemoria(logado);
  const repositorio = criarRepositorioEmMemoria();
  const deps: DependenciasDoCadastro = { sessao, repositorio };
  return { deps, sessao, repositorio };
}
