// Normalização de nomes na importação (card #15). Duas variantes, porque servem
// a coisas diferentes: o nome do associado é a chave que agrupa as lojas dele, e
// o nome da pasta é comparado com as subpastas de LOJAS ATENDIDAS.

function semAcento(texto: string): string {
  return texto.normalize("NFKD").replace(/\p{M}/gu, "");
}

/**
 * A chave do associado: sem acento, sem diferença de maiúsculas, espaços
 * colapsados e sem pontuação nas pontas.
 */
export function normalizarNomeDeAssociado(nome: string): string {
  const letrasENumeros = /[\p{L}\p{N}]/u;
  const caracteres = [...semAcento(nome).toLowerCase().replace(/\s+/g, " ")];
  // Um laço só, de cada ponta para dentro: uma regex com `+` nas duas pontas
  // custa tempo quadrático num texto longo só de pontuação.
  let inicio = 0;
  let fim = caracteres.length;
  while (inicio < fim && !letrasENumeros.test(caracteres[inicio])) inicio++;
  while (fim > inicio && !letrasENumeros.test(caracteres[fim - 1])) fim--;
  return caracteres.slice(inicio, fim).join("");
}

/**
 * O nome da pasta para comparar: NFKD, sem diacríticos, sem caracteres
 * ignoráveis (invisíveis e de controle), em minúsculas, e com espaços, hífens
 * (também o travessão), sublinhados e pontos colapsados num espaço só.
 */
export function normalizarNomeDePasta(nome: string): string {
  return semAcento(nome)
    .replace(/\p{Cf}/gu, "")
    .toLowerCase()
    .replace(/[\s\-_.‐-―\p{Cc}]+/gu, " ")
    .trim();
}
