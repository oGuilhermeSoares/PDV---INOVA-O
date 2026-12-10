import { crc32, deflateRawSync } from "node:zlib";

// Monta um .zip pequeno para os testes da importação. Serve também para forjar
// arquivos hostis: tamanho declarado que mente, entrada com método estranho.

export type EntradaDeZip = {
  nome: string;
  dados: Uint8Array;
  /** Compacta com deflate (método 8); o padrão guarda sem compactar. */
  deflate?: boolean;
  /** O tamanho descompactado que o zip declara, mentindo ou não. */
  tamanhoDeclarado?: number;
  /** Troca o método de compressão gravado (para um que ninguém suporta). */
  metodo?: number;
  /** Fica só no começo do arquivo, sem registro no diretório central. */
  escondida?: boolean;
  /** O tamanho descompactado que só o cabeçalho local declara. */
  tamanhoLocal?: number;
  /**
   * Grava os tamanhos num descritor depois dos dados (bit 3), com zeros no
   * cabeçalho local, como fazem os geradores que escrevem em fluxo.
   */
  descritor?: boolean;
};

function u16(valor: number): number[] {
  return [valor & 0xff, (valor >>> 8) & 0xff];
}

function u32(valor: number): number[] {
  return [
    valor & 0xff,
    (valor >>> 8) & 0xff,
    (valor >>> 16) & 0xff,
    (valor >>> 24) & 0xff,
  ];
}

export function criarZip(entradas: EntradaDeZip[]): Uint8Array {
  const partes: number[] = [];
  const central: number[] = [];

  for (const entrada of entradas) {
    const nome = Array.from(new TextEncoder().encode(entrada.nome));
    const compactado = entrada.deflate
      ? deflateRawSync(entrada.dados)
      : Buffer.from(entrada.dados);
    const metodo = entrada.metodo ?? (entrada.deflate ? 8 : 0);
    const tamanho = entrada.tamanhoDeclarado ?? entrada.dados.byteLength;
    const crc = crc32(entrada.dados);
    const deslocamento = partes.length;
    const bits = entrada.descritor ? 0x08 : 0;

    partes.push(
      ...u32(0x04034b50),
      ...u16(20),
      ...u16(bits),
      ...u16(metodo),
      ...u16(0),
      ...u16(0x21),
      ...u32(entrada.descritor ? 0 : crc),
      ...u32(entrada.descritor ? 0 : compactado.byteLength),
      ...u32(entrada.descritor ? 0 : (entrada.tamanhoLocal ?? tamanho)),
      ...u16(nome.length),
      ...u16(0),
      ...nome,
    );
    for (const byte of compactado) partes.push(byte);
    if (entrada.descritor) {
      partes.push(
        ...u32(0x08074b50),
        ...u32(crc),
        ...u32(compactado.byteLength),
        ...u32(tamanho),
      );
    }
    if (entrada.escondida) continue;

    central.push(
      ...u32(0x02014b50),
      ...u16(20),
      ...u16(20),
      ...u16(bits),
      ...u16(metodo),
      ...u16(0),
      ...u16(0x21),
      ...u32(crc),
      ...u32(compactado.byteLength),
      ...u32(tamanho),
      ...u16(nome.length),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u16(0),
      ...u32(0),
      ...u32(deslocamento),
      ...nome,
    );
  }

  const inicioDoDiretorio = partes.length;
  const registradas = entradas.filter((e) => !e.escondida).length;
  for (const byte of central) partes.push(byte);
  partes.push(
    ...u32(0x06054b50),
    ...u16(0),
    ...u16(0),
    ...u16(registradas),
    ...u16(registradas),
    ...u32(central.length),
    ...u32(inicioDoDiretorio),
    ...u16(0),
  );
  return Uint8Array.from(partes);
}
