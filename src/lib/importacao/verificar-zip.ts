import { inflateRawSync } from "node:zlib";

import {
  CELULAS_MAXIMAS_DA_ABA,
  COLUNA_MAXIMA_DA_ABA,
  ENTRADAS_MAXIMAS_DO_ZIP,
  LINHA_MAXIMA_DA_ABA,
  TAMANHO_MAXIMO_DESCOMPACTADO,
} from "@/lib/importacao/limites";
import { PlanilhaRecusada } from "@/lib/importacao/tipos";

// Confere o .xlsx (que é um zip) antes de entregá-lo à biblioteca de leitura,
// contra o zip bomb: um arquivo pequeno que vira gigabytes ao descompactar.
//
// 1. Lê o diretório central à mão e soma os tamanhos descompactados que ele
//    declara: a soma tem de ficar abaixo de 20 MB.
// 2. A biblioteca (`read-excel-file`, que usa o `unzipper`) não lê o diretório
//    central: ela percorre os cabeçalhos locais do começo ao fim do arquivo,
//    confia no tamanho que cada um declara e já aloca um buffer desse tamanho.
//    Por isso o zip tem de ser "canônico": as entradas locais uma atrás da
//    outra, sem nada entre elas, na ordem e com o nome, o método e os tamanhos
//    do diretório central, e o diretório logo depois da última. Assim a
//    biblioteca lê exatamente o que foi conferido aqui.
// 3. Como o tamanho declarado pode mentir, descompacta cada entrada aqui, com
//    teto igual ao tamanho declarado, e confere se o resultado bate.
// 4. Confere o endereço das células e linhas dos XML (ver `LINHA_MAXIMA_DA_ABA`).

const ASSINATURA_DO_FIM = 0x06054b50;
const ASSINATURA_DO_DIRETORIO = 0x02014b50;
const ASSINATURA_LOCAL = 0x04034b50;
const ASSINATURA_DO_DESCRITOR = Buffer.from([0x50, 0x4b, 0x07, 0x08]);
const TAMANHO_DO_FIM = 22;
const TAMANHO_DO_LOCAL = 30;
/** Assinatura, CRC e os dois tamanhos: o que a biblioteca lê do descritor. */
const TAMANHO_DO_DESCRITOR = 16;
const COMENTARIO_MAXIMO = 0xffff;
const SEM_VALOR = 0xffffffff;
const BIT_CIFRADO = 0x0001;
const BIT_DO_DESCRITOR = 0x0008;

const recusar = (): never => {
  throw new PlanilhaRecusada(
    "zip",
    "O arquivo .xlsx está corrompido ou é grande demais depois de aberto. Salve a planilha de novo e tente outra vez.",
  );
};

const recusarDimensao = (): never => {
  throw new PlanilhaRecusada(
    "dimensao",
    "A planilha usa linhas ou colunas demais (pode haver formatação ou conteúdo perdido mais abaixo ou à direita). Copie só os dados para uma planilha nova e tente de novo.",
  );
};

type EntradaDoZip = {
  bits: number;
  metodo: number;
  compactado: number;
  declarado: number;
  deslocamentoLocal: number;
  nome: Uint8Array;
};

const comoBuffer = (bytes: Uint8Array): Buffer =>
  Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);

function localizarFim(vista: DataView, tamanho: number): number {
  const menor = Math.max(0, tamanho - TAMANHO_DO_FIM - COMENTARIO_MAXIMO);
  for (let i = tamanho - TAMANHO_DO_FIM; i >= menor; i--) {
    if (vista.getUint32(i, true) === ASSINATURA_DO_FIM) return i;
  }
  return recusar();
}

function lerDiretorio(bytes: Uint8Array): {
  entradas: EntradaDoZip[];
  inicioDoDiretorio: number;
} {
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < TAMANHO_DO_FIM) return recusar();

  const fim = localizarFim(vista, bytes.byteLength);
  const quantidade = vista.getUint16(fim + 10, true);
  const tamanhoDoDiretorio = vista.getUint32(fim + 12, true);
  const inicioDoDiretorio = vista.getUint32(fim + 16, true);

  // Zip64 (campos cheios) não é o que o Excel grava para uma lista de lojas.
  // O diretório termina onde o fim começa: é ali que a biblioteca para.
  if (
    quantidade === 0 ||
    quantidade === 0xffff ||
    quantidade > ENTRADAS_MAXIMAS_DO_ZIP ||
    tamanhoDoDiretorio === SEM_VALOR ||
    inicioDoDiretorio === SEM_VALOR ||
    inicioDoDiretorio + tamanhoDoDiretorio !== fim
  ) {
    return recusar();
  }

  const entradas: EntradaDoZip[] = [];
  let posicao = inicioDoDiretorio;
  for (let i = 0; i < quantidade; i++) {
    if (
      posicao + 46 > fim ||
      vista.getUint32(posicao, true) !== ASSINATURA_DO_DIRETORIO
    ) {
      return recusar();
    }
    const tamanhoDoNome = vista.getUint16(posicao + 28, true);
    const proxima =
      posicao +
      46 +
      tamanhoDoNome +
      vista.getUint16(posicao + 30, true) +
      vista.getUint16(posicao + 32, true);
    if (proxima > fim) return recusar();

    const entrada: EntradaDoZip = {
      bits: vista.getUint16(posicao + 8, true),
      metodo: vista.getUint16(posicao + 10, true),
      compactado: vista.getUint32(posicao + 20, true),
      declarado: vista.getUint32(posicao + 24, true),
      deslocamentoLocal: vista.getUint32(posicao + 42, true),
      nome: bytes.subarray(posicao + 46, posicao + 46 + tamanhoDoNome),
    };
    if (
      (entrada.bits & BIT_CIFRADO) !== 0 ||
      entrada.compactado === SEM_VALOR ||
      entrada.declarado === SEM_VALOR ||
      entrada.deslocamentoLocal === SEM_VALOR
    ) {
      return recusar();
    }
    entradas.push(entrada);
    posicao = proxima;
  }
  if (posicao !== fim) return recusar();
  return { entradas, inicioDoDiretorio };
}

/**
 * Lê o cabeçalho local que começa em `posicao` como a biblioteca o lerá, e
 * confere se ele diz o mesmo que o diretório central. Devolve os dados
 * compactados e onde a próxima entrada tem de começar.
 */
function lerEntradaLocal(
  bytes: Uint8Array,
  vista: DataView,
  entrada: EntradaDoZip,
  posicao: number,
): { dados: Uint8Array; proxima: number } {
  if (
    entrada.deslocamentoLocal !== posicao ||
    posicao + TAMANHO_DO_LOCAL > bytes.byteLength ||
    vista.getUint32(posicao, true) !== ASSINATURA_LOCAL
  ) {
    return recusar();
  }
  const bits = vista.getUint16(posicao + 6, true);
  const metodo = vista.getUint16(posicao + 8, true);
  const compactado = vista.getUint32(posicao + 18, true);
  const declarado = vista.getUint32(posicao + 22, true);
  const tamanhoDoNome = vista.getUint16(posicao + 26, true);
  const inicioDoNome = posicao + TAMANHO_DO_LOCAL;
  const inicio =
    inicioDoNome + tamanhoDoNome + vista.getUint16(posicao + 28, true);
  const fim = inicio + entrada.compactado;
  if (fim > bytes.byteLength) return recusar();

  const mascara = BIT_CIFRADO | BIT_DO_DESCRITOR;
  if (
    (bits & mascara) !== (entrada.bits & mascara) ||
    metodo !== entrada.metodo ||
    !comoBuffer(
      bytes.subarray(inicioDoNome, inicioDoNome + tamanhoDoNome),
    ).equals(entrada.nome)
  ) {
    return recusar();
  }
  const dados = bytes.subarray(inicio, fim);

  // Os tamanhos estão no cabeçalho local: a biblioteca lê `compactado` bytes
  // e aloca `declarado` bytes. Os dois têm de ser os do diretório central.
  if ((bits & BIT_DO_DESCRITOR) === 0 || compactado !== 0) {
    if (compactado !== entrada.compactado || declarado !== entrada.declarado) {
      recusar();
    }
    return { dados, proxima: fim };
  }

  // Tamanhos no descritor, depois dos dados: a biblioteca lê até achar a
  // assinatura do descritor. Ela tem de estar logo depois dos dados, e não
  // antes.
  if (
    declarado !== 0 ||
    comoBuffer(dados).indexOf(ASSINATURA_DO_DESCRITOR) !== -1 ||
    fim + TAMANHO_DO_DESCRITOR > bytes.byteLength ||
    !comoBuffer(bytes.subarray(fim, fim + 4)).equals(ASSINATURA_DO_DESCRITOR)
  ) {
    return recusar();
  }
  return { dados, proxima: fim + TAMANHO_DO_DESCRITOR };
}

function descompactar(entrada: EntradaDoZip, dados: Uint8Array): Uint8Array {
  if (entrada.metodo === 0) {
    if (entrada.compactado !== entrada.declarado) recusar();
    return dados;
  }
  if (entrada.metodo !== 8) return recusar();
  let descompactado: Buffer;
  try {
    descompactado = inflateRawSync(dados, {
      maxOutputLength: Math.max(entrada.declarado, 1),
    });
  } catch {
    return recusar();
  }
  if (descompactado.byteLength !== entrada.declarado) recusar();
  return descompactado;
}

/** O que a biblioteca lê do zip (o resto ela descarta sem descompactar). */
function bibliotecaLe(nome: string): boolean {
  return nome.endsWith(".xml") || nome.endsWith(".xml.rels");
}

// Um atributo `r` (com ou sem prefixo, como `x:r`), que é onde a biblioteca
// lê o endereço da linha (`<row r="5">`) e da célula (`<c r="B5">`). A busca
// pega também o que não é atributo de verdade: na dúvida, confere a mais.
const ATRIBUTO_R = /(?<![A-Za-z0-9_.-])(?<!xmlns:)r\s*=\s*(["'])/g;
const REFERENCIA_NUMERICA = /&#(\d+);|&#x([0-9a-f]+);/gi;

function decodificarReferencias(valor: string): string {
  return valor.replace(REFERENCIA_NUMERICA, (_, decimal, hexa) =>
    String.fromCharCode(
      decimal !== undefined ? Number(decimal) : parseInt(hexa, 16),
    ),
  );
}

/** A mesma conta da biblioteca: "B5" -> [5, 2]; `null` se ela recusaria. */
function enderecoDaCelula(valor: string): [number, number] | null {
  let coluna = 0;
  for (let i = 0; i < valor.length; i++) {
    const codigo = valor.charCodeAt(i);
    if (codigo >= 48 && codigo <= 57) {
      const linha = Number(valor.slice(i));
      return Number.isNaN(linha) ? null : [linha, coluna];
    }
    coluna = coluna * 26 + codigo - 64;
  }
  return null;
}

/**
 * A biblioteca monta a aba como uma matriz cheia até a maior linha e a maior
 * coluna que encontrar. Recusa o XML cujo endereço mais distante passa do
 * limite, antes que a biblioteca tente alocar a matriz.
 */
function conferirEnderecos(xml: string): void {
  let maiorLinha = 0;
  let maiorColuna = 0;
  const semFechamento = new Set<string>();

  for (const achado of xml.matchAll(ATRIBUTO_R)) {
    const aspa = achado[1];
    if (semFechamento.has(aspa)) continue;
    const inicio = achado.index + achado[0].length;
    const fim = xml.indexOf(aspa, inicio);
    if (fim === -1) {
      semFechamento.add(aspa);
      continue;
    }
    const valor = decodificarReferencias(xml.slice(inicio, fim));
    if (valor.trim() === "") continue;

    // `<row r>` vira número direto; `<c r>` passa pela conta do endereço.
    const comoLinha = Number(valor);
    if (!Number.isNaN(comoLinha)) maiorLinha = Math.max(maiorLinha, comoLinha);
    const endereco = enderecoDaCelula(valor);
    if (endereco) {
      maiorLinha = Math.max(maiorLinha, endereco[0]);
      maiorColuna = Math.max(maiorColuna, endereco[1]);
    }
  }

  if (
    !(maiorLinha <= LINHA_MAXIMA_DA_ABA) ||
    !(maiorColuna <= COLUNA_MAXIMA_DA_ABA) ||
    !(maiorLinha * Math.max(maiorColuna, 1) <= CELULAS_MAXIMAS_DA_ABA)
  ) {
    recusarDimensao();
  }
}

/** Lança `PlanilhaRecusada` se o zip não for confiável; não devolve nada. */
export function verificarZip(bytes: Uint8Array): void {
  const { entradas, inicioDoDiretorio } = lerDiretorio(bytes);
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  const soma = entradas.reduce((total, e) => total + e.declarado, 0);
  if (soma >= TAMANHO_MAXIMO_DESCOMPACTADO) recusar();

  const decodificador = new TextDecoder();
  let posicao = 0;
  for (const entrada of entradas) {
    const { dados, proxima } = lerEntradaLocal(bytes, vista, entrada, posicao);
    posicao = proxima;
    const descompactado = descompactar(entrada, dados);
    if (bibliotecaLe(decodificador.decode(entrada.nome))) {
      conferirEnderecos(decodificador.decode(descompactado));
    }
  }
  // Nada escondido entre a última entrada e o diretório central.
  if (posicao !== inicioDoDiretorio) recusar();
}
