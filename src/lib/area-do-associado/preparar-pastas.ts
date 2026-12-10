import {
  montarSecoes,
  type ArquivoDaLoja,
  type PastaDaLoja,
  type SecaoDaLoja,
} from "@/lib/loja";

// Do que o SharePoint devolve às seções da tela (card #11). Módulo puro: não
// toca no Graph nem no banco. Só olha o 1º nível de cada pasta; subpasta dentro
// de subpasta é ignorada (limite documentado em docs/cards/11).

const LIXO_DO_SISTEMA = new Set(["thumbs.db", ".ds_store", "desktop.ini"]);

/** Temporário do Office (`~$`), lixo do sistema e nome iniciado por ponto. */
function ehLixo(nome: string): boolean {
  const n = nome.trim().toLowerCase();
  return n.startsWith("~$") || n.startsWith(".") || LIXO_DO_SISTEMA.has(n);
}

const porNome = (a: ArquivoDaLoja, b: ArquivoDaLoja) =>
  a.nome.localeCompare(b.nome, "pt-BR", { numeric: true });

/** A data em ms; uma data inválida vale como a mais antiga, sem lançar. */
const instante = (a: ArquivoDaLoja) => {
  const t = Date.parse(a.atualizadoEm);
  return Number.isNaN(t) ? -Infinity : t;
};

const maisRecentePrimeiro = (a: ArquivoDaLoja, b: ArquivoDaLoja) => {
  const ta = instante(a);
  const tb = instante(b);
  return ta === tb ? porNome(a, b) : tb > ta ? 1 : -1;
};

/** Pastas que sempre viram seção, mesmo que não existam no SharePoint. */
const SEMENTES: PastaDaLoja[] = [
  "",
  "Estudos",
  "Fotos antes",
  "Fotos Depois",
].map((nome) => ({ nome, arquivos: [] }));

/** O mesmo id só uma vez (pastas fundidas, como "Antes" e "Fotos antes"). */
function semRepetidos(arquivos: ArquivoDaLoja[]): ArquivoDaLoja[] {
  const vistos = new Set<string>();
  return arquivos.filter((a) => !vistos.has(a.id) && vistos.add(a.id));
}

/** Dois ids iguais viram `id` e `id-2`, para a lista de seções ter `key` única. */
function idsUnicos(secoes: SecaoDaLoja[]): SecaoDaLoja[] {
  const usados = new Set<string>();
  return secoes.map((secao) => {
    let id = secao.id;
    for (let n = 2; usados.has(id); n++) id = `${secao.id}-${n}`;
    usados.add(id);
    return id === secao.id ? secao : { ...secao, id };
  });
}

/**
 * As pastas da loja prontas para a tela: sem lixo, sem "Interno", nas seções da
 * documentação e com os arquivos ordenados (fotos e vídeos por nome, com
 * números em ordem natural; documentos do mais recente para o mais antigo).
 * As quatro seções da documentação aparecem sempre, com o texto de "vazia"
 * quando a pasta não existe (decisão a confirmar pelo Rodrigo). `urlDe`
 * preenche `ArquivoDaLoja.url` com a rota protegida do arquivo.
 */
export function prepararSecoes(
  pastas: PastaDaLoja[],
  urlDe?: (id: string) => string,
): SecaoDaLoja[] {
  const limpas = pastas
    .filter((pasta) => pasta.nome === "" || !ehLixo(pasta.nome))
    .map((pasta) => ({
      nome: pasta.nome,
      arquivos: pasta.arquivos
        .filter((arquivo) => !ehLixo(arquivo.nome))
        .map((arquivo) =>
          urlDe ? { ...arquivo, url: urlDe(arquivo.id) } : arquivo,
        ),
    }));

  return idsUnicos(
    montarSecoes([...limpas, ...SEMENTES]).map((secao) => ({
      ...secao,
      arquivos: semRepetidos(secao.arquivos).sort(
        secao.tipo === "fotos" ? porNome : maisRecentePrimeiro,
      ),
    })),
  );
}
