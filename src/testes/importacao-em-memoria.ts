import {
  ConflitoNaGravacao,
  type CadastroConsultado,
  type CadastroExistente,
  type DependenciasDaImportacao,
  type GravadorDaImportacao,
  type LeitorDeSessaoDoAdmin,
  type LimitadorDeTaxa,
  type LimiteDeTaxa,
  type ListaDePastasDasLojas,
  type PastaDaLoja,
  type PlanoDeGravacao,
  type ResumoDaGravacao,
} from "@/lib/importacao/portas";
import { normalizarNomeDeAssociado } from "@/lib/importacao/normalizar";

// Dublês em memória da importação de associados (card #15), só para os testes.
// As versões de verdade vêm dos cards #4, #5, #6, #8 e #10.

export const CABECALHO_DO_MODELO = [
  "Nome do associado",
  "CNPJ",
  "Razão social",
  "Nome fantasia",
  "Cidade",
  "E-mails",
  "Pasta no SharePoint",
];

/** Monta um .csv (UTF-8, `;`) a partir das linhas, com aspas onde precisa. */
export function criarCsv(
  linhas: string[][],
  separador = ";",
): Uint8Array<ArrayBuffer> {
  const celula = (valor: string) =>
    /["\n\r;,]/.test(valor) ? `"${valor.replace(/"/g, '""')}"` : valor;
  const texto = linhas
    .map((linha) => linha.map(celula).join(separador))
    .join("\r\n");
  return new TextEncoder().encode(texto);
}

export type AssociadoGravado = {
  id: string;
  nome: string;
  emails: string[];
};
export type LojaGravada = {
  cnpj: string;
  associadoId: string;
  razaoSocial: string;
  nomeFantasia: string | null;
  cidade: string | null;
};
export type VinculoGravado = {
  pastaId: string;
  cnpj: string;
  associadoId: string;
};

/**
 * O cadastro e o gravador de mentira, sobre as mesmas tabelas em memória: o que
 * o gravador grava, o cadastro passa a ver. Respeita as restrições únicas (CNPJ
 * e pasta) como o banco faria, e grava tudo ou nada.
 */
export function criarBancoEmMemoria() {
  const associados = new Map<string, AssociadoGravado>();
  const lojas = new Map<string, LojaGravada>();
  const vinculos = new Map<string, VinculoGravado>();
  let proximoId = 1;

  const banco = {
    associados,
    lojas,
    vinculos,
    /** Quantas vezes o gravador foi chamado (com ou sem sucesso). */
    gravacoes: 0,
    consultas: 0,
    falharCom: null as Error | null,
    planos: [] as PlanoDeGravacao[],

    /** Cadastra um associado já existente, como se viesse de outro card. */
    cadastrarAssociado(nome: string, emails: string[] = []): string {
      const id = `assoc-${proximoId++}`;
      associados.set(id, { id, nome, emails });
      return id;
    },
    cadastrarLoja(cnpj: string, associadoId: string, pastaId?: string): void {
      lojas.set(cnpj, {
        cnpj,
        associadoId,
        razaoSocial: "Cadastrada antes",
        nomeFantasia: null,
        cidade: null,
      });
      if (pastaId) vinculos.set(pastaId, { pastaId, cnpj, associadoId });
    },

    cadastro: {
      async buscar(consulta): Promise<CadastroConsultado> {
        banco.consultas++;
        const resultado: CadastroConsultado = {
          cnpjs: new Map(),
          associados: new Map(),
          pastas: new Map(),
        };
        for (const cnpj of consulta.cnpjs) {
          const loja = lojas.get(cnpj);
          if (loja) resultado.cnpjs.set(cnpj, loja.associadoId);
        }
        for (const associado of associados.values()) {
          const chave = normalizarNomeDeAssociado(associado.nome);
          if (consulta.nomesNormalizados.includes(chave)) {
            resultado.associados.set(chave, associado.id);
          }
        }
        for (const pastaId of consulta.pastaIds) {
          const vinculo = vinculos.get(pastaId);
          if (vinculo) {
            resultado.pastas.set(pastaId, {
              associadoId: vinculo.associadoId,
              cnpj: vinculo.cnpj,
            });
          }
        }
        return resultado;
      },
    } satisfies CadastroExistente,

    gravador: {
      async gravar(plano: PlanoDeGravacao): Promise<ResumoDaGravacao> {
        banco.gravacoes++;
        banco.planos.push(plano);
        if (banco.falharCom) throw banco.falharCom;

        // Primeiro confere tudo: se alguma restrição única for violada, nada
        // é gravado. A pasta é única: ligá-la a outro CNPJ (de outro associado
        // ou do mesmo) é conflito, inclusive dentro do próprio plano.
        const pastasDoPlano = new Map<string, string>();
        for (const associado of plano.associados) {
          for (const loja of associado.lojas) {
            const dono = lojas.get(loja.cnpj)?.associadoId;
            const meu = associado.existenteId;
            if (dono !== undefined && dono !== meu) {
              throw new ConflitoNaGravacao();
            }
            const ligadaA =
              vinculos.get(loja.pastaId)?.cnpj ??
              pastasDoPlano.get(loja.pastaId);
            if (ligadaA !== undefined && ligadaA !== loja.cnpj) {
              throw new ConflitoNaGravacao();
            }
            pastasDoPlano.set(loja.pastaId, loja.cnpj);
          }
        }

        const resumo: ResumoDaGravacao = {
          associadosCriados: 0,
          lojasCriadas: 0,
          emailsGravados: 0,
          vinculosCriados: 0,
        };
        for (const associado of plano.associados) {
          let id = associado.existenteId;
          if (id === null) {
            id = banco.cadastrarAssociado(associado.nome);
            resumo.associadosCriados++;
          }
          const gravado = associados.get(id)!;
          for (const email of associado.emails) {
            if (!gravado.emails.includes(email)) {
              gravado.emails.push(email);
              resumo.emailsGravados++;
            }
          }
          for (const loja of associado.lojas) {
            if (!lojas.has(loja.cnpj)) {
              lojas.set(loja.cnpj, {
                cnpj: loja.cnpj,
                associadoId: id,
                razaoSocial: loja.razaoSocial,
                nomeFantasia: loja.nomeFantasia,
                cidade: loja.cidade,
              });
              resumo.lojasCriadas++;
            }
            if (!vinculos.has(loja.pastaId)) {
              vinculos.set(loja.pastaId, {
                pastaId: loja.pastaId,
                cnpj: loja.cnpj,
                associadoId: id,
              });
              resumo.vinculosCriados++;
            }
          }
        }
        return resumo;
      },
    } satisfies GravadorDaImportacao,
  };
  return banco;
}

export type BancoEmMemoria = ReturnType<typeof criarBancoEmMemoria>;

export function criarListaDePastasEmMemoria(
  pastas: PastaDaLoja[],
): ListaDePastasDasLojas & {
  pastas: PastaDaLoja[];
  falhar: Error | null;
  chamadas: number;
} {
  const lista = {
    pastas,
    falhar: null as Error | null,
    chamadas: 0,
    async listar() {
      lista.chamadas++;
      if (lista.falhar) throw lista.falhar;
      return lista.pastas;
    },
  };
  return lista;
}

/** `adminId: null` é a pessoa sem sessão. */
export function criarSessaoEmMemoria(
  adminId: string | null = "admin-1",
): LeitorDeSessaoDoAdmin & { adminId: string | null } {
  const sessao = {
    adminId,
    async ler() {
      return sessao.adminId === null ? null : { adminId: sessao.adminId };
    },
  };
  return sessao;
}

export function criarLimitadorEmMemoria(): LimitadorDeTaxa & {
  /** Cada chamada: a chave e o limite que ela pediu. */
  chamadas: { chave: string; limite: LimiteDeTaxa }[];
  recusar: boolean;
} {
  const contagem = new Map<string, number>();
  const limitador = {
    chamadas: [] as { chave: string; limite: LimiteDeTaxa }[],
    recusar: false,
    async consumir(chave: string, limite: LimiteDeTaxa) {
      limitador.chamadas.push({ chave, limite });
      const usos = (contagem.get(chave) ?? 0) + 1;
      contagem.set(chave, usos);
      if (limitador.recusar || usos > limite.maximo) {
        return { ok: false, tentarDeNovoEmMs: 90_000 };
      }
      return { ok: true };
    },
  };
  return limitador;
}

/** As pastas de LOJAS ATENDIDAS dos testes. */
export const PASTAS_DE_EXEMPLO: PastaDaLoja[] = [
  { id: "p-maria-centro", nome: "Farmácia da Maria - Centro" },
  { id: "p-maria-zona7", nome: "Farmácia da Maria - Zona 7" },
  { id: "p-sao-joao", nome: "Drogaria São João" },
  { id: "p-popular", nome: "Drogaria Popular" },
  { id: "p-vida", nome: "Farmácia Vida" },
  { id: "p-lia", nome: "Farmácia Lia" },
  { id: "p-alvorada", nome: "Drogaria Alvorada" },
  { id: "p-ocupada", nome: "Drogaria Ocupada" },
  { id: "p-nova", nome: "Drogaria Nova" },
  { id: "p-central", nome: "Drogaria Central" },
  { id: "p-loja-12", nome: "Loja 12" },
  { id: "p-loja-12-b", nome: "loja_12" },
];

/** Tudo ligado: sessão de admin, pastas, banco e limitador em memória. */
export function criarDependenciasDeImportacao() {
  const sessao = criarSessaoEmMemoria();
  const pastas = criarListaDePastasEmMemoria(PASTAS_DE_EXEMPLO);
  const banco = criarBancoEmMemoria();
  const limitador = criarLimitadorEmMemoria();
  const deps: DependenciasDaImportacao = {
    sessao,
    pastas,
    cadastro: banco.cadastro,
    gravador: banco.gravador,
    limitador,
  };
  return { deps, sessao, pastas, banco, limitador };
}
