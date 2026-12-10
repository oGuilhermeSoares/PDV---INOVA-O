import { mapearCabecalho } from "@/lib/importacao/cabecalho";
import { criarCasador } from "@/lib/importacao/casar-pastas";
import {
  lerPlanilha,
  type ArquivoEnviado,
} from "@/lib/importacao/ler-planilha";
import { montarGrupos, montarPlano } from "@/lib/importacao/plano-de-gravacao";
import {
  DependenciasNaoConfiguradas,
  type CadastroExistente,
  type ListaDePastasDasLojas,
  type PastaDaLoja,
  type PlanoDeGravacao,
} from "@/lib/importacao/portas";
import type {
  CodigoDoMotivo,
  GrupoDaPrevia,
  LinhaDaPrevia,
  MotivoDaLinha,
  ResumoDaPrevia,
} from "@/lib/importacao/tipos";
import { validarLinhas, type LinhaLida } from "@/lib/importacao/validar-linhas";
import { validarCnpj } from "@/lib/cnpj";

// A análise da planilha (card #15): lê, valida, casa as pastas com o SharePoint
// e confere o cadastro. Só consulta, nunca grava; a prévia e a confirmação
// passam pelas mesmas linhas daqui.

/** O SharePoint (Graph) não respondeu ao listar as pastas das lojas. */
export class FalhaAoListarPastas extends Error {
  constructor() {
    super("Não foi possível listar as pastas das lojas.");
    this.name = "FalhaAoListarPastas";
  }
}

export type Analise = {
  linhas: LinhaDaPrevia[];
  resumo: ResumoDaPrevia;
  associados: GrupoDaPrevia[];
  avisos: string[];
  plano: PlanoDeGravacao;
};

type LinhaEmAnalise = LinhaLida & {
  pastaId: string | null;
  pastaNome: string | null;
};

const adicionar = (
  linha: LinhaEmAnalise,
  codigo: CodigoDoMotivo,
  mensagem: string,
) => linha.motivos.push({ codigo, mensagem });

async function listarPastas(
  pastas: ListaDePastasDasLojas,
): Promise<PastaDaLoja[]> {
  try {
    return await pastas.listar();
  } catch (erro) {
    if (erro instanceof DependenciasNaoConfiguradas) throw erro;
    throw new FalhaAoListarPastas();
  }
}

/** Casa a pasta de cada linha com as subpastas de LOJAS ATENDIDAS. */
function casarPastas(linhas: LinhaEmAnalise[], pastas: PastaDaLoja[]): void {
  const casar = criarCasador(pastas);
  for (const linha of linhas) {
    if (linha.pasta === "") continue;
    const resultado = casar(linha.pasta);
    if (resultado.tipo === "casada") {
      linha.pastaId = resultado.pasta.id;
      linha.pastaNome = resultado.pasta.nome;
    } else if (resultado.tipo === "ambigua") {
      adicionar(
        linha,
        "pasta-ambigua",
        `Mais de uma pasta em LOJAS ATENDIDAS tem o nome "${linha.pasta}". Renomeie uma delas no SharePoint.`,
      );
    } else {
      adicionar(
        linha,
        "pasta-nao-encontrada",
        `A pasta "${linha.pasta}" não foi encontrada em LOJAS ATENDIDAS.`,
      );
    }
  }

  // Duas lojas diferentes na mesma pasta: as duas são marcadas.
  const porPasta = new Map<string, LinhaEmAnalise[]>();
  for (const linha of linhas) {
    if (linha.pastaId === null) continue;
    porPasta.set(linha.pastaId, [
      ...(porPasta.get(linha.pastaId) ?? []),
      linha,
    ]);
  }
  for (const grupo of porPasta.values()) {
    const cnpjs = new Set(grupo.map((linha) => linha.cnpj));
    if (grupo.length > 1 && cnpjs.size > 1) {
      for (const linha of grupo) {
        adicionar(
          linha,
          "pasta-repetida",
          "Esta pasta aparece em mais de uma loja da planilha.",
        );
      }
    }
  }
}

function resumir(linhas: LinhaDaPrevia[], associados: number): ResumoDaPrevia {
  const porMotivo: ResumoDaPrevia["porMotivo"] = {};
  for (const linha of linhas) {
    for (const codigo of new Set(linha.motivos.map((m) => m.codigo))) {
      porMotivo[codigo] = (porMotivo[codigo] ?? 0) + 1;
    }
  }
  const validas = linhas.filter((l) => l.situacao === "valida").length;
  return {
    total: linhas.length,
    validas,
    comErro: linhas.filter((l) => l.situacao === "erro").length,
    jaExistem: linhas.filter((l) => l.situacao === "ja-existe").length,
    associados,
    lojasNovas: validas,
    porMotivo,
  };
}

export async function analisar(
  arquivo: ArquivoEnviado,
  deps: { pastas: ListaDePastasDasLojas; cadastro: CadastroExistente },
): Promise<Analise> {
  const { matriz, avisos: avisosDaLeitura } = await lerPlanilha(arquivo);
  const { colunas, ignoradas } = mapearCabecalho(matriz[0]);
  const lidas = validarLinhas(matriz, colunas);

  const linhas: LinhaEmAnalise[] = lidas.map((lida) => ({
    ...lida,
    pastaId: null,
    pastaNome: null,
  }));
  casarPastas(linhas, await listarPastas(deps.pastas));

  const cadastro = await deps.cadastro.buscar({
    cnpjs: [
      ...new Set(
        linhas.filter((l) => validarCnpj(l.cnpj).valido).map((l) => l.cnpj),
      ),
    ],
    nomesNormalizados: [
      ...new Set(linhas.map((l) => l.associadoChave).filter((c) => c !== "")),
    ],
    pastaIds: [
      ...new Set(
        linhas.flatMap((l) => (l.pastaId === null ? [] : [l.pastaId])),
      ),
    ],
  });

  const jaExiste = new Set<LinhaEmAnalise>();
  for (const linha of linhas) {
    const existenteId = cadastro.associados.get(linha.associadoChave);
    const donoDoCnpj = cadastro.cnpjs.get(linha.cnpj);
    if (donoDoCnpj !== undefined) {
      if (donoDoCnpj === existenteId) jaExiste.add(linha);
      else {
        adicionar(
          linha,
          "cnpj-ja-cadastrado",
          "Este CNPJ já está cadastrado em outro associado.",
        );
      }
    }
    // A pasta é única: só serve à loja a que já está ligada.
    const donoDaPasta =
      linha.pastaId === null ? undefined : cadastro.pastas.get(linha.pastaId);
    if (donoDaPasta !== undefined && donoDaPasta.associadoId !== existenteId) {
      adicionar(
        linha,
        "pasta-de-outro-associado",
        "Esta pasta já está ligada a outro associado.",
      );
    } else if (donoDaPasta !== undefined && donoDaPasta.cnpj !== linha.cnpj) {
      adicionar(
        linha,
        "pasta-de-outra-loja",
        "Esta pasta já está ligada a outra loja deste associado. Cada loja tem a sua pasta.",
      );
    }
  }

  // Associado novo precisa de pelo menos um e-mail, em qualquer loja dele.
  // Conta só as linhas que, fora isso, seriam gravadas.
  const semErro = linhas.filter((l) => l.motivos.length === 0);
  const comEmail = new Set(
    semErro.filter((l) => l.emails.length > 0).map((l) => l.associadoChave),
  );
  for (const linha of semErro) {
    if (
      !cadastro.associados.has(linha.associadoChave) &&
      !comEmail.has(linha.associadoChave)
    ) {
      adicionar(
        linha,
        "campo-obrigatorio",
        "Informe pelo menos um e-mail para este associado, em alguma das lojas dele.",
      );
    }
  }

  const prontas: LinhaDaPrevia[] = linhas.map((linha) => {
    const motivos: MotivoDaLinha[] = linha.motivos;
    return {
      numero: linha.numero,
      situacao:
        motivos.length > 0
          ? "erro"
          : jaExiste.has(linha)
            ? "ja-existe"
            : "valida",
      motivos,
      dados: {
        associado: linha.associado,
        associadoChave: linha.associadoChave,
        cnpj: linha.cnpj,
        razaoSocial: linha.razaoSocial,
        nomeFantasia: linha.nomeFantasia,
        cidade: linha.cidade,
        emails: linha.emails,
        pasta: linha.pasta,
        pastaId: linha.pastaId,
        pastaNome: linha.pastaNome,
        associadoExistente: cadastro.associados.has(linha.associadoChave),
      },
    };
  });

  const plano = montarPlano(prontas, cadastro.associados);
  return {
    linhas: prontas,
    resumo: resumir(prontas, plano.associados.length),
    associados: montarGrupos(prontas),
    avisos: [
      ...avisosDaLeitura,
      ...ignoradas.map((nome) => `A coluna "${nome}" foi ignorada.`),
    ],
    plano,
  };
}
