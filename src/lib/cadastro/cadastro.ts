import { MENSAGENS, cnpjJaCadastrado } from "@/lib/cadastro/mensagens";
import { normalizarCnpj } from "@/lib/cnpj";
import {
  CnpjJaCadastrado,
  DependenciasNaoConfiguradas,
  RegistroNaoEncontrado,
  UltimaLoja,
  type AssociadoCadastrado,
  type DependenciasDoCadastro,
  type NovaLoja,
  type ResumoDoAssociado,
} from "@/lib/cadastro/portas";
import {
  validarCamposDaLoja,
  validarEmails,
  validarLoja,
  validarNome,
  type DadosDaLoja,
} from "@/lib/cadastro/validacao";

// O cadastro de associados e lojas (card #7), sem estado no servidor. Cada
// operação confere a sessão do admin primeiro (sem sessão, nada é lido nem
// gravado), valida o que veio da tela e só então fala com o repositório.
//
// As respostas são JSON simples, com um `status` que imita o HTTP: a Server
// Action não escolhe o status da resposta, e a tela decide o que mostrar.

/** Um evento de log: só o nome do evento e do erro, nunca dados pessoais. */
export type EventoDeLog = Record<string, string | number>;
type Registrar = (evento: EventoDeLog) => void;

const registrarNoConsole: Registrar = (evento) => {
  console.warn(JSON.stringify({ origem: "cadastro", ...evento }));
};

/** O que qualquer operação pode responder além do resultado. */
export type FalhaGeral = { status: 401 | 404 | 500 | 503; erro: string };

/** Leituras: só dão certo ou falham de forma geral (sem 400 nem 409). */
export type RespostaDeLeitura<T> = { status: 200; valor: T } | FalhaGeral;

export type Resposta<T> =
  | RespostaDeLeitura<T>
  /** `erros` por campo; `geral` vale para o formulário todo. */
  | { status: 400 | 409; erros: Record<string, string> };

/** O que as gravações devolvem: de qual associado se trata. */
export type Gravado = { associadoId: string; mensagem?: string };

type Dependencias = DependenciasDoCadastro;

export type DadosDoAssociado = { nome: string; emails: string };

const nomeDoErro = (e: unknown): string =>
  e instanceof Error ? e.name : typeof e;

const naoEncontrado = (): FalhaGeral => ({
  status: 404,
  erro: MENSAGENS.naoEncontrado,
});

export function criarCadastro(
  obterDependencias: () => Dependencias | Promise<Dependencias>,
  registrar: Registrar = registrarNoConsole,
) {
  /** Sessão primeiro, depois a operação; traduz o que dá errado em resposta. */
  async function protegido<R>(
    operacao: (deps: Dependencias) => Promise<R>,
  ): Promise<R | FalhaGeral> {
    try {
      const deps = await obterDependencias();
      if (!(await deps.sessao.ler())) {
        return { status: 401, erro: MENSAGENS.semSessao };
      }
      return await operacao(deps);
    } catch (erro) {
      if (erro instanceof DependenciasNaoConfiguradas) {
        return { status: 503, erro: MENSAGENS.naoDisponivel };
      }
      if (erro instanceof RegistroNaoEncontrado) return naoEncontrado();
      registrar({ evento: "erro", erro: nomeDoErro(erro) });
      return { status: 500, erro: MENSAGENS.interno };
    }
  }

  /** Para o CNPJ que o banco recusou: a mesma mensagem da pré-checagem. */
  const conflito = (
    campo: string,
    erro: CnpjJaCadastrado,
  ): Resposta<never> => ({
    status: 409,
    erros: {
      [campo]: cnpjJaCadastrado({
        cnpj: normalizarCnpj(erro.cnpj),
        razaoSocial: erro.razaoSocial,
        associadoNome: erro.associadoNome,
      }),
    },
  });

  /** O CNPJ já é de alguma loja? Devolve o conflito, ou `null` se está livre. */
  async function conferirCnpjLivre(
    deps: Dependencias,
    campo: string,
    cnpj: string,
  ): Promise<Resposta<never> | null> {
    const dono = await deps.repositorio.buscarLojaPorCnpj(cnpj);
    if (!dono) return null;
    return {
      status: 409,
      erros: {
        [campo]: cnpjJaCadastrado({
          cnpj,
          razaoSocial: dono.razaoSocial,
          associadoNome: dono.associadoNome,
        }),
      },
    };
  }

  async function listar(
    texto: string,
  ): Promise<RespostaDeLeitura<ResumoDoAssociado[]>> {
    return protegido<RespostaDeLeitura<ResumoDoAssociado[]>>(
      async ({ repositorio }) => ({
        status: 200,
        valor: await repositorio.listar({ texto }),
      }),
    );
  }

  async function obter(
    id: string,
  ): Promise<RespostaDeLeitura<AssociadoCadastrado>> {
    return protegido<RespostaDeLeitura<AssociadoCadastrado>>(
      async ({ repositorio }) => {
        const associado = await repositorio.obter(id);
        return associado ? { status: 200, valor: associado } : naoEncontrado();
      },
    );
  }

  async function criar(dados: {
    nome: string;
    emails: string;
    lojas: DadosDaLoja[];
  }): Promise<Resposta<Gravado>> {
    return protegido<Resposta<Gravado>>(async (deps) => {
      const erros: Record<string, string> = {};
      const nome = validarNome(dados.nome);
      if (!nome.ok) Object.assign(erros, nome.erros);
      const emails = validarEmails(dados.emails);
      if (!emails.ok) Object.assign(erros, emails.erros);

      if (dados.lojas.length === 0) erros.geral = MENSAGENS.semLoja;
      const lojas: NovaLoja[] = [];
      dados.lojas.forEach((dado, i) => {
        const loja = validarLoja(dado);
        if (!loja.ok) {
          for (const [campo, erro] of Object.entries(loja.erros)) {
            erros[`lojas.${i}.${campo}`] = erro;
          }
          return;
        }
        if (lojas.some((anterior) => anterior.cnpj === loja.valor.cnpj)) {
          erros[`lojas.${i}.cnpj`] = MENSAGENS.cnpjRepetidoNoFormulario;
        }
        lojas.push(loja.valor);
      });
      if (Object.keys(erros).length > 0 || !nome.ok || !emails.ok) {
        return { status: 400, erros };
      }

      for (const [i, loja] of lojas.entries()) {
        const ocupado = await conferirCnpjLivre(
          deps,
          `lojas.${i}.cnpj`,
          loja.cnpj,
        );
        if (ocupado) return ocupado;
      }

      try {
        const criado = await deps.repositorio.criarAssociado({
          nome: nome.valor,
          emails: emails.valor,
          lojas,
        });
        return { status: 200, valor: { associadoId: criado.id } };
      } catch (erro) {
        if (erro instanceof CnpjJaCadastrado) {
          // O banco pode devolver o CNPJ com máscara ou em minúsculas.
          const cnpj = normalizarCnpj(erro.cnpj);
          const i = lojas.findIndex((l) => l.cnpj === cnpj);
          return conflito(i >= 0 ? `lojas.${i}.cnpj` : "geral", erro);
        }
        throw erro;
      }
    });
  }

  async function atualizar(
    id: string,
    dados: DadosDoAssociado,
  ): Promise<Resposta<Gravado>> {
    return protegido<Resposta<Gravado>>(async ({ repositorio }) => {
      if (!(await repositorio.obter(id))) return naoEncontrado();
      const nome = validarNome(dados.nome);
      const emails = validarEmails(dados.emails);
      if (!nome.ok || !emails.ok) {
        return {
          status: 400,
          erros: {
            ...(nome.ok ? {} : nome.erros),
            ...(emails.ok ? {} : emails.erros),
          },
        };
      }
      await repositorio.atualizarAssociado(id, {
        nome: nome.valor,
        emails: emails.valor,
      });
      return { status: 200, valor: { associadoId: id } };
    });
  }

  async function adicionarLoja(
    associadoId: string,
    dados: DadosDaLoja,
  ): Promise<Resposta<Gravado>> {
    return protegido<Resposta<Gravado>>(async (deps) => {
      if (!(await deps.repositorio.obter(associadoId))) return naoEncontrado();
      const loja = validarLoja(dados);
      if (!loja.ok) return { status: 400, erros: loja.erros };

      const ocupado = await conferirCnpjLivre(deps, "cnpj", loja.valor.cnpj);
      if (ocupado) return ocupado;

      try {
        await deps.repositorio.adicionarLoja(associadoId, loja.valor);
      } catch (erro) {
        if (erro instanceof CnpjJaCadastrado) return conflito("cnpj", erro);
        throw erro;
      }
      return { status: 200, valor: { associadoId } };
    });
  }

  async function atualizarLoja(
    associadoId: string,
    lojaId: string,
    dados: Omit<DadosDaLoja, "cnpj">,
  ): Promise<Resposta<Gravado>> {
    return protegido<Resposta<Gravado>>(async ({ repositorio }) => {
      const associado = await repositorio.obter(associadoId);
      if (!associado) return naoEncontrado();
      if (!associado.lojas.some((l) => l.id === lojaId)) {
        return { status: 404, erro: MENSAGENS.lojaNaoEncontrada };
      }
      const loja = validarCamposDaLoja(dados);
      if (!loja.ok) return { status: 400, erros: loja.erros };
      await repositorio.atualizarLoja(lojaId, loja.valor);
      return { status: 200, valor: { associadoId } };
    });
  }

  async function removerLoja(
    associadoId: string,
    lojaId: string,
  ): Promise<Resposta<Gravado>> {
    return protegido<Resposta<Gravado>>(async ({ repositorio }) => {
      const associado = await repositorio.obter(associadoId);
      if (!associado) return naoEncontrado();
      if (!associado.lojas.some((l) => l.id === lojaId)) {
        return { status: 404, erro: MENSAGENS.lojaNaoEncontrada };
      }
      if (associado.lojas.length <= 1) {
        return { status: 400, erros: { geral: MENSAGENS.ultimaLoja } };
      }
      try {
        await repositorio.removerLoja(lojaId);
      } catch (erro) {
        // Outra remoção passou na frente: o banco recusa a última loja.
        if (erro instanceof UltimaLoja) {
          return { status: 400, erros: { geral: MENSAGENS.ultimaLoja } };
        }
        throw erro;
      }
      return { status: 200, valor: { associadoId } };
    });
  }

  function mudarSituacao(ativo: boolean) {
    return (id: string): Promise<Resposta<Gravado>> =>
      protegido<Resposta<Gravado>>(async ({ repositorio }) => {
        const associado = await repositorio.obter(id);
        if (!associado) return naoEncontrado();
        // Repetir o pedido não muda nada: não grava de novo.
        if (associado.ativo !== ativo) {
          await repositorio.definirAtivo(id, ativo);
        }
        return {
          status: 200,
          valor: {
            associadoId: id,
            mensagem: ativo ? MENSAGENS.reativado : MENSAGENS.desativado,
          },
        };
      });
  }

  return {
    listar,
    obter,
    criar,
    atualizar,
    adicionarLoja,
    atualizarLoja,
    removerLoja,
    desativar: mudarSituacao(false),
    reativar: mudarSituacao(true),
  };
}

export type Cadastro = ReturnType<typeof criarCadastro>;
