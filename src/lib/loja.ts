import type { TipoDeArquivo } from "@/components/ui/ArquivoIcon";
import { ehInterno } from "@/lib/acesso-a-arquivos/interno";

// Regras da tela da loja do associado, sem depender do SharePoint: o card #11
// lê as pastas pelo Graph e passa por aqui. A ordem e os nomes seguem a
// documentação do projeto (seção 7, revisada em 18/11).

export type ArquivoDaLoja = {
  id: string;
  nome: string;
  /** Data e hora ISO da última alteração no SharePoint. */
  atualizadoEm: string;
  /** Rota protegida do arquivo (card #12). Sem ela, a tela mostra o bloco. */
  url?: string;
  /** Tamanho em bytes, quando o Graph informa. Serve ao limite do zip (#17). */
  tamanho?: number;
};

/** Uma pasta da loja no SharePoint. `nome` vazio é a raiz da pasta da loja. */
export type PastaDaLoja = { nome: string; arquivos: ArquivoDaLoja[] };

export type SecaoDaLoja = {
  id: string;
  titulo: string;
  tipo: "documentos" | "fotos";
  /** O que dizer quando a seção não tem arquivos. */
  vazia: string;
  /** Nome curto da pasta dentro do .zip (card #17). Sem ele, vale o título. */
  nomeNoZip?: string;
  arquivos: ArquivoDaLoja[];
};

type Regra = Omit<SecaoDaLoja, "arquivos"> & { ordem: number };

const CONHECIDAS: Record<string, Regra> = {
  "": {
    id: "relatorios",
    titulo: "Relatórios",
    nomeNoZip: "Relatórios",
    tipo: "documentos",
    vazia: "O relatório da assessoria aparece aqui depois da visita da equipe.",
    ordem: 0,
  },
  estudos: {
    id: "estudo",
    titulo: "Estudo de mercado",
    nomeNoZip: "Estudo de mercado",
    tipo: "documentos",
    vazia: "Os estudos de mercado da sua loja aparecem aqui.",
    ordem: 1,
  },
  "fotos antes": {
    id: "antes",
    titulo: "Fotos e vídeos: antes",
    nomeNoZip: "Fotos antes",
    tipo: "fotos",
    vazia: "As fotos e os vídeos de antes da assessoria aparecem aqui.",
    ordem: 2,
  },
  "fotos depois": {
    id: "depois",
    titulo: "Fotos e vídeos: depois",
    nomeNoZip: "Fotos depois",
    tipo: "fotos",
    vazia: "As fotos e os vídeos de depois da assessoria aparecem aqui.",
    ordem: 3,
  },
};

// Rascunhos da equipe (documentação, seção 7). A tela usa `ehInterno` (mesmo
// critério do acesso protegido); a constante fica porque o card #17 a usa em
// `formatoDeIdDeSecaoValido`.
export const ESCONDIDAS = new Set(["interno"]);

// Outros nomes que as equipes usam para as seções conhecidas, já na forma de
// `chaveDeSecao`. A comparação é por igualdade: "fotos antes 2" não casa.
const APELIDOS: Record<string, string> = {
  relatorio: "",
  relatorios: "",
  estudo: "estudos",
  "estudo de mercado": "estudos",
  antes: "fotos antes",
  depois: "fotos depois",
};

/** Os ids das seções que sempre existem, para validar o que vem na URL. */
export const IDS_DAS_SECOES_CONHECIDAS: readonly string[] = Object.values(
  CONHECIDAS,
).map((regra) => regra.id);

/**
 * O id de seção tem um formato aceitável? É só o formato: se a seção existe
 * ou não, quem decide é a busca em `montarSecoes`. "interno" passa de
 * propósito, para a pasta escondida dar 404 e não 400.
 */
export function formatoDeIdDeSecaoValido(id: string): boolean {
  return (
    id.length <= 300 &&
    (IDS_DAS_SECOES_CONHECIDAS.includes(id) ||
      ESCONDIDAS.has(id) ||
      /^pasta-[a-z0-9-]+$/.test(id))
  );
}

/** Sem maiúsculas, acentos nem espaços nas pontas: "Fotos Depois" = "fotos depois". */
export function chave(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toLowerCase();
}

/** As seções da loja, na ordem da documentação; outras pastas no fim. */
export function montarSecoes(pastas: PastaDaLoja[]): SecaoDaLoja[] {
  const porChave = new Map<string, Regra & { arquivos: ArquivoDaLoja[] }>();

  for (const pasta of pastas) {
    // Rascunhos da equipe (documentação, seção 7): nunca aparecem. O mesmo
    // critério da checagem de acesso (card #12).
    if (ehInterno(pasta.nome)) continue;
    const k = chaveDaPasta(pasta.nome);
    const regra: Regra = (Object.hasOwn(CONHECIDAS, k) && CONHECIDAS[k]) || {
      id: `pasta-${k.replace(/[^a-z0-9]+/g, "-")}`,
      titulo: pasta.nome.trim(),
      nomeNoZip: pasta.nome.trim(),
      tipo: "documentos",
      vazia: "Esta pasta ainda está vazia.",
      ordem: 10,
    };
    const atual = porChave.get(k);
    if (atual) atual.arquivos.push(...pasta.arquivos);
    else porChave.set(k, { ...regra, arquivos: [...pasta.arquivos] });
  }

  return [...porChave.values()]
    .sort(
      (a, b) => a.ordem - b.ordem || a.titulo.localeCompare(b.titulo, "pt-BR"),
    )
    .map(({ id, titulo, nomeNoZip, tipo, vazia, arquivos }) => ({
      id,
      titulo,
      nomeNoZip,
      tipo,
      vazia,
      arquivos,
    }));
}

/** A data mais recente entre os arquivos, ou nada se não houver arquivo. */
export function ultimaAtualizacao(
  arquivos: ArquivoDaLoja[],
): string | undefined {
  return arquivos.reduce<string | undefined>(
    (maior, { atualizadoEm }) =>
      !maior || Date.parse(atualizadoEm) > Date.parse(maior)
        ? atualizadoEm
        : maior,
    undefined,
  );
}

const DATA = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
});

/** "dd/mm/aaaa" no horário de Brasília, onde a equipe trabalha. */
export function formatarData(iso: string): string {
  return DATA.format(new Date(iso));
}

/** PDF, foto e vídeo abrem no navegador; planilha e o resto são baixados. */
export function acaoDoArquivo(tipo: TipoDeArquivo): "abrir" | "baixar" {
  return tipo === "pdf" || tipo === "imagem" || tipo === "video"
    ? "abrir"
    : "baixar";
}

/** O índice ao lado, dando a volta no fim e no começo da galeria. */
export function indiceVizinho(
  indice: number,
  total: number,
  passo: 1 | -1,
): number {
  return (indice + passo + total) % total;
}

/** "3 de 16": a posição contada a partir de 1. */
export function posicao(indice: number, total: number): string {
  return `${indice + 1} de ${total}`;
}

/**
 * O nome da loja para mostrar. As pastas seguem "Loja - Cidade"; o espaço
 * antes do traço não quebra, para a linha nunca começar com "- Cidade".
 */
export function nomeDaLoja(nome: string): string {
  return nome.replaceAll(" - ", "\u00a0- ");
}

// Card #11: classificação por nome, leitura das pastas e exibição dos arquivos.

/**
 * A chave de comparação de uma pasta com as seções conhecidas: sem acentos,
 * caixa, caracteres invisíveis nem pontuação, com os espaços juntados.
 * "Fotos_antes", "fotos-antes" e "FOTOS  ANTES" dão "fotos antes".
 */
function chaveDeSecao(nome: string): string {
  return nome
    .normalize("NFKD")
    .replace(/[\p{Diacritic}\p{Default_Ignorable_Code_Point}]/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** "" é a raiz; um nome só de pontuação não é a raiz, é uma pasta própria. */
function chaveDaPasta(nome: string): string {
  if (chave(nome) === "") return "";
  const c = chaveDeSecao(nome);
  if (c === "") return `pasta ${nome.trim().toLowerCase()}`;
  return Object.hasOwn(APELIDOS, c) ? APELIDOS[c] : c;
}

export type ModoDeExibicao =
  "foto-no-navegador" | "foto-convertida" | "video" | "pdf" | "baixar";

const FOTOS_NO_NAVEGADOR = ["jpg", "jpeg", "png", "webp", "gif"];
const FOTOS_CONVERTIDAS = ["heic", "heif"];
const VIDEOS = ["mp4", "mov", "m4v", "webm", "avi", "3gp"];

/**
 * Como mostrar o arquivo: foto que o navegador entende vai por `/ver`; HEIC e
 * HEIF usam a miniatura grande (JPEG gerado pelo Graph); vídeo toca em
 * `<video>`; PDF abre em outra aba; o resto é baixado.
 */
export function modoDeExibicao(nome: string): ModoDeExibicao {
  const ponto = nome.lastIndexOf(".");
  if (ponto < 0) return "baixar";
  const extensao = nome.slice(ponto + 1).toLowerCase();
  if (FOTOS_NO_NAVEGADOR.includes(extensao)) return "foto-no-navegador";
  if (FOTOS_CONVERTIDAS.includes(extensao)) return "foto-convertida";
  if (VIDEOS.includes(extensao)) return "video";
  if (extensao === "pdf") return "pdf";
  return "baixar";
}

/** Foto ou vídeo: o que entra na grade e no visualizador. */
export function ehMidia(nome: string): boolean {
  const modo = modoDeExibicao(nome);
  return (
    modo === "foto-no-navegador" ||
    modo === "foto-convertida" ||
    modo === "video"
  );
}

/** A tecla do visualizador: seta para a direita avança, para a esquerda volta. */
export function passoDaTecla(tecla: string): 1 | -1 | null {
  if (tecla === "ArrowRight") return 1;
  if (tecla === "ArrowLeft") return -1;
  return null;
}

/**
 * O arraste do dedo: só conta se andou `minimo` px ou mais e mais na
 * horizontal que na vertical. Para a esquerda avança.
 */
export function passoDoArraste(
  dx: number,
  dy: number,
  minimo = 50,
): 1 | -1 | null {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  if (Math.abs(dx) < minimo || Math.abs(dx) <= Math.abs(dy)) return null;
  return dx < 0 ? 1 : -1;
}
