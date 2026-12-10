import type {
  AssociadoDoPlano,
  PlanoDeGravacao,
} from "@/lib/importacao/portas";
import type { GrupoDaPrevia, LinhaDaPrevia } from "@/lib/importacao/tipos";

// Do resultado da prévia ao que o gravador recebe (card #15). Só as linhas
// válidas e as que já existem entram: as com erro ficam de fora. As lojas de um
// mesmo associado (a mesma chave de nome) viram um associado só.

type Grupo = { nome: string; linhas: LinhaDaPrevia[] };

/** O nome como o admin o vê: sem espaços repetidos nem nas pontas. */
function nomeDeExibicao(associado: string): string {
  return associado.replace(/\s+/g, " ").trim();
}

function gravavel(linha: LinhaDaPrevia): boolean {
  return linha.situacao !== "erro" && linha.dados.pastaId !== null;
}

/** As linhas que seriam gravadas, agrupadas pela chave do associado. */
function agrupar(linhas: LinhaDaPrevia[]): Map<string, Grupo> {
  const grupos = new Map<string, Grupo>();
  for (const linha of linhas.filter(gravavel)) {
    const chave = linha.dados.associadoChave;
    const grupo = grupos.get(chave) ?? {
      nome: nomeDeExibicao(linha.dados.associado),
      linhas: [],
    };
    grupo.linhas.push(linha);
    grupos.set(chave, grupo);
  }
  return grupos;
}

export function montarPlano(
  linhas: LinhaDaPrevia[],
  /** Nome normalizado do associado -> id, do que já está no cadastro. */
  existentes: Map<string, string>,
): PlanoDeGravacao {
  const associados: AssociadoDoPlano[] = [];

  for (const [chave, grupo] of agrupar(linhas)) {
    const emails: string[] = [];
    for (const linha of grupo.linhas) {
      for (const email of linha.dados.emails) {
        if (!emails.includes(email)) emails.push(email);
      }
    }
    associados.push({
      nome: grupo.nome,
      nomeNormalizado: chave,
      existenteId: existentes.get(chave) ?? null,
      emails,
      lojas: grupo.linhas.map((linha) => ({
        cnpj: linha.dados.cnpj,
        razaoSocial: linha.dados.razaoSocial,
        nomeFantasia: linha.dados.nomeFantasia || null,
        cidade: linha.dados.cidade || null,
        // `gravavel` garante a pasta.
        pastaId: linha.dados.pastaId!,
        pastaNome: linha.dados.pastaNome!,
        nova: linha.situacao === "valida",
      })),
    });
  }
  return { associados };
}

/** O agrupamento que a tela mostra, na mesma ordem do plano. */
export function montarGrupos(linhas: LinhaDaPrevia[]): GrupoDaPrevia[] {
  return [...agrupar(linhas).values()].map((grupo) => ({
    nome: grupo.nome,
    existente: grupo.linhas[0].dados.associadoExistente,
    linhas: grupo.linhas.map((linha) => linha.numero),
  }));
}
