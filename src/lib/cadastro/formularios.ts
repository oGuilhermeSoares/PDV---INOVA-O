import type { TomDoAviso } from "@/components/ui/Aviso";
import type { Cadastro, Resposta } from "@/lib/cadastro/cadastro";

// A ponte entre os formulários do cadastro (FormData) e `criarCadastro`: lê os
// campos, chama a operação e traduz a resposta no estado que a tela mostra
// (`useActionState`). Fica fora de `acoes.ts` porque um arquivo "use server"
// só exporta ações, e assim ela é testável com um cadastro de mentira.

export type EstadoDoFormulario = {
  /** Mensagem de cada campo (`nome`, `emails`, `cnpj`, `razaoSocial`…). */
  erros?: Record<string, string>;
  /** O que foi digitado, para a tela repor nos campos. */
  valores?: Record<string, string>;
  /** Aviso do formulário todo, para o que não é de um campo só. */
  aviso?: { tom: TomDoAviso; texto: string };
  /** 401: a tela mostra o link para entrar como equipe. */
  semSessao?: boolean;
};

export type ResultadoDaAcao = {
  estado: EstadoDoFormulario;
  /** `true`: algo foi gravado, e as páginas do cadastro precisam atualizar. */
  gravado: boolean;
  /** Só quando deu certo e a tela precisa ir para outra página. */
  redirecionar?: string;
};

function texto(dados: FormData, nome: string): string {
  const valor = dados.get(nome);
  return typeof valor === "string" ? valor : "";
}

function valoresDe(dados: FormData): Record<string, string> {
  const valores: Record<string, string> = {};
  for (const [nome, valor] of dados.entries()) {
    if (typeof valor === "string" && !nome.startsWith("$")) {
      valores[nome] = valor;
    }
  }
  return valores;
}

/** `lojas.0.cnpj` vira `cnpj`: o formulário de cadastro tem uma loja só. */
function erroDoCampo(erros: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(erros).map(([campo, erro]) => [
      campo.replace(/^lojas\.0\./, ""),
      erro,
    ]),
  );
}

function falhaDe(
  resposta: Exclude<Resposta<unknown>, { status: 200 }>,
  dados: FormData,
): ResultadoDaAcao {
  const valores = valoresDe(dados);
  if ("erros" in resposta) {
    const { geral, ...campos } = erroDoCampo(resposta.erros);
    return {
      gravado: false,
      estado: {
        erros: campos,
        valores,
        ...(geral ? { aviso: { tom: "erro", texto: geral } } : {}),
      },
    };
  }
  const tom: TomDoAviso =
    resposta.status === 401 || resposta.status === 503 ? "atencao" : "erro";
  return {
    gravado: false,
    estado: {
      valores,
      aviso: { tom, texto: resposta.erro },
      ...(resposta.status === 401 ? { semSessao: true } : {}),
    },
  };
}

const paginaDo = (associadoId: string) => `/admin/associados/${associadoId}`;

export function criarAcoesDosFormularios(cadastro: Cadastro) {
  async function criarAssociado(dados: FormData): Promise<ResultadoDaAcao> {
    const resposta = await cadastro.criar({
      nome: texto(dados, "nome"),
      emails: texto(dados, "emails"),
      lojas: [
        {
          cnpj: texto(dados, "cnpj"),
          razaoSocial: texto(dados, "razaoSocial"),
          nomeFantasia: texto(dados, "nomeFantasia"),
          cidade: texto(dados, "cidade"),
        },
      ],
    });
    if (resposta.status !== 200) return falhaDe(resposta, dados);
    return {
      gravado: true,
      estado: {},
      redirecionar: paginaDo(resposta.valor.associadoId),
    };
  }

  async function salvarAssociado(dados: FormData): Promise<ResultadoDaAcao> {
    const resposta = await cadastro.atualizar(texto(dados, "associadoId"), {
      nome: texto(dados, "nome"),
      emails: texto(dados, "emails"),
    });
    if (resposta.status !== 200) return falhaDe(resposta, dados);
    return {
      gravado: true,
      estado: { aviso: { tom: "sucesso", texto: "Dados salvos." } },
    };
  }

  async function adicionarLoja(dados: FormData): Promise<ResultadoDaAcao> {
    const associadoId = texto(dados, "associadoId");
    const resposta = await cadastro.adicionarLoja(associadoId, {
      cnpj: texto(dados, "cnpj"),
      razaoSocial: texto(dados, "razaoSocial"),
      nomeFantasia: texto(dados, "nomeFantasia"),
      cidade: texto(dados, "cidade"),
    });
    if (resposta.status !== 200) return falhaDe(resposta, dados);
    return { gravado: true, estado: {}, redirecionar: paginaDo(associadoId) };
  }

  async function salvarLoja(dados: FormData): Promise<ResultadoDaAcao> {
    const associadoId = texto(dados, "associadoId");
    // O CNPJ não muda: se vier no formulário, é ignorado.
    const resposta = await cadastro.atualizarLoja(
      associadoId,
      texto(dados, "lojaId"),
      {
        razaoSocial: texto(dados, "razaoSocial"),
        nomeFantasia: texto(dados, "nomeFantasia"),
        cidade: texto(dados, "cidade"),
      },
    );
    if (resposta.status !== 200) return falhaDe(resposta, dados);
    return { gravado: true, estado: {}, redirecionar: paginaDo(associadoId) };
  }

  async function removerLoja(dados: FormData): Promise<ResultadoDaAcao> {
    const resposta = await cadastro.removerLoja(
      texto(dados, "associadoId"),
      texto(dados, "lojaId"),
    );
    if (resposta.status !== 200) return falhaDe(resposta, dados);
    return {
      gravado: true,
      estado: { aviso: { tom: "sucesso", texto: "Loja removida." } },
    };
  }

  function mudarSituacao(operacao: "desativar" | "reativar") {
    return async (dados: FormData): Promise<ResultadoDaAcao> => {
      const resposta = await cadastro[operacao](texto(dados, "associadoId"));
      if (resposta.status !== 200) return falhaDe(resposta, dados);
      return {
        gravado: true,
        estado: {
          aviso: { tom: "sucesso", texto: resposta.valor.mensagem ?? "" },
        },
      };
    };
  }

  return {
    criarAssociado,
    salvarAssociado,
    adicionarLoja,
    salvarLoja,
    removerLoja,
    desativar: mudarSituacao("desativar"),
    reativar: mudarSituacao("reativar"),
  };
}
