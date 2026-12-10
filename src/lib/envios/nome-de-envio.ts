import { TAMANHO_MAXIMO } from "@/lib/envios/limites";

// Regras do nome e do conteúdo de um arquivo enviado. Puras: o navegador usa
// as mesmas para avisar cedo, e o servidor confere de novo (nunca confia no
// que vem do navegador).

export type MotivoDoEnvioRecusado = "tipo" | "tamanho" | "vazio" | "invalido";

export type ResultadoDaValidacao =
  | { ok: true; nomeFinal: string; ext: string }
  | { ok: false; motivo: MotivoDoEnvioRecusado };

// A fonte única dos tipos aceitos: a tela (`src/lib/envio.ts`) e o servidor
// leem daqui. A extensão decide o tipo; o MIME declarado só barra o que é
// claramente de outro tipo (o navegador erra ou deixa vazio com frequência), e
// a defesa de verdade é a assinatura dos bytes, conferida no "concluir".

export const EXTENSOES_DE_FOTO = ["jpg", "jpeg", "png", "heic"];
export const EXTENSOES_DE_VIDEO = ["mp4", "mov"];

const MIMES_VAZIOS = ["", "application/octet-stream"];

/** Os MIMEs próprios de cada extensão, além do vazio e do octet-stream. */
const MIMES_POR_EXTENSAO: Record<string, readonly string[]> = {
  jpg: ["image/jpeg", "image/jpg", "image/pjpeg"],
  jpeg: ["image/jpeg", "image/jpg", "image/pjpeg"],
  png: ["image/png"],
  heic: [
    "image/heic",
    "image/heif",
    "image/heic-sequence",
    "image/heif-sequence",
  ],
  mp4: ["video/mp4"],
  mov: ["video/quicktime"],
};

export const EXTENSOES_ACEITAS = [...EXTENSOES_DE_FOTO, ...EXTENSOES_DE_VIDEO];

/** O `accept` do campo: a extensão vale no Windows, o tipo no celular. */
export const ACCEPT = [
  ...EXTENSOES_ACEITAS.map((e) => `.${e}`),
  "image/jpeg",
  "image/png",
  "image/heic",
  "video/mp4",
  "video/quicktime",
].join(",");

const TAMANHO_MAXIMO_DO_NOME = 120;
const RESERVADOS = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
// Controles (C0 e C1), aspas, * : < > ? / \ | e os que o SharePoint trata mal.
// Também os invisíveis e os de direção do texto (U+200B-200F, U+202A-202E,
// U+2066-2069, U+FEFF), que disfarçam a extensão ("foto\u202Egpj.exe").
const PROIBIDOS =
  /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff"*:<>?/\\|#%~]/g;

/** A extensão depois do último ponto, em minúsculas ("" sem ponto). */
export function extensaoDe(nome: string): string {
  const ponto = nome.lastIndexOf(".");
  return ponto < 0 ? "" : nome.slice(ponto + 1).toLowerCase();
}

function limparBase(base: string): string {
  return base
    .normalize("NFC")
    .replace(PROIBIDOS, "")
    .replace(/^[\s.]+|[\s.]+$/g, "");
}

/** Corta por code point, sem partir um emoji ao meio. */
function cortar(texto: string, maximo: number): string {
  const pontos = Array.from(texto);
  return pontos.length <= maximo ? texto : pontos.slice(0, maximo).join("");
}

/**
 * O nome que vai para o SharePoint: sem o que ele recusa, sem nomes reservados,
 * com até 120 caracteres e a extensão (em minúsculas) preservada. Não decide
 * se o tipo é aceito: isso é `validarArquivo`.
 */
export function sanitizarNome(nome: string): string {
  const original = nome.normalize("NFC");
  const ponto = original.lastIndexOf(".");
  const extBruta = ponto < 0 ? "" : original.slice(ponto + 1);
  const ext = limparBase(extBruta).toLowerCase().replace(/\s/g, "");
  const baseBruta = ext && ponto >= 0 ? original.slice(0, ponto) : original;

  let base = limparBase(baseBruta);
  const reservaDaExtensao = ext ? ext.length + 1 : 0;
  if (/^_vti_/i.test(base)) base = base.slice(1);
  // O reservado vale para o que vem antes do primeiro ponto ("CON.txt").
  const primeiro = base.split(".")[0];
  if (RESERVADOS.test(primeiro) || base.toLowerCase() === "forms") {
    base = `_${base}`;
  }
  base = limparBase(cortar(base, TAMANHO_MAXIMO_DO_NOME - reservaDaExtensao));
  if (base === "") base = "arquivo";
  return ext ? `${base}.${ext}` : base;
}

function mimeSemParametros(tipo: string): string {
  return tipo.split(";")[0].trim().toLowerCase();
}

/** Confere nome, tipo declarado e tamanho. A assinatura dos bytes vem depois. */
export function validarArquivo({
  nome,
  tamanho,
  tipo,
}: {
  nome: string;
  tamanho: number;
  tipo: string;
}): ResultadoDaValidacao {
  const ext = extensaoDe(nome);
  const mimes = Object.hasOwn(MIMES_POR_EXTENSAO, ext)
    ? MIMES_POR_EXTENSAO[ext]
    : undefined;
  if (!mimes) return { ok: false, motivo: "tipo" };
  const mime = mimeSemParametros(tipo);
  if (!MIMES_VAZIOS.includes(mime) && !mimes.includes(mime)) {
    return { ok: false, motivo: "tipo" };
  }
  if (!Number.isInteger(tamanho)) return { ok: false, motivo: "invalido" };
  if (tamanho <= 0) return { ok: false, motivo: "vazio" };
  if (tamanho > TAMANHO_MAXIMO) return { ok: false, motivo: "tamanho" };
  return { ok: true, nomeFinal: sanitizarNome(nome), ext };
}

function comecaCom(
  bytes: Uint8Array,
  esperado: number[],
  deslocamento = 0,
): boolean {
  if (bytes.length < deslocamento + esperado.length) return false;
  return esperado.every((b, i) => bytes[deslocamento + i] === b);
}

const ascii = (texto: string) => Array.from(texto, (c) => c.charCodeAt(0));
const MARCAS_DO_MOV = ["ftyp", "moov", "wide", "mdat", "free", "skip"];
/** As marcas (`brand`) que só imagens HEIF/HEIC usam, depois do `ftyp`. */
const MARCAS_DE_HEIC = [
  "heic",
  "heix",
  "hevc",
  "hevx",
  "heim",
  "heis",
  "mif1",
  "msf1",
];

function marcaDoFtyp(bytes: Uint8Array): string | null {
  if (bytes.length < 12 || !comecaCom(bytes, ascii("ftyp"), 4)) return null;
  return String.fromCharCode(...bytes.subarray(8, 12));
}

/** Os primeiros bytes combinam com o que a extensão promete? */
export function assinaturaConfere(ext: string, bytes: Uint8Array): boolean {
  switch (ext) {
    case "jpg":
    case "jpeg":
      return comecaCom(bytes, [0xff, 0xd8, 0xff]);
    case "png":
      return comecaCom(bytes, [0x89, 0x50, 0x4e, 0x47]);
    case "heic": {
      // A marca separa HEIC de MP4 renomeado: os dois começam com `ftyp`.
      const marca = marcaDoFtyp(bytes);
      return marca !== null && MARCAS_DE_HEIC.includes(marca);
    }
    case "mp4":
      // Há marcas demais de MP4 (isom, mp42, avc1, 3gp4...) para listar sem
      // recusar vídeo bom; recusa-se só o que é claramente imagem HEIC.
      return (
        comecaCom(bytes, ascii("ftyp"), 4) &&
        !MARCAS_DE_HEIC.includes(marcaDoFtyp(bytes) ?? "")
      );
    case "mov": {
      const marca = marcaDoFtyp(bytes);
      if (marca !== null) return !MARCAS_DE_HEIC.includes(marca);
      return MARCAS_DO_MOV.some((m) => comecaCom(bytes, ascii(m), 4));
    }
    default:
      return false;
  }
}

/**
 * O nome que o SharePoint deu ao arquivo é o `nomeFinal` do token ou uma
 * variação de rename ("foto 1.jpg", "foto (1).jpg")? Sem diferenciar caixa.
 */
export function nomeDeEnvioConfere(nomeFinal: string, nome: string): boolean {
  const esperado = nomeFinal.toLowerCase();
  const visto = nome.toLowerCase();
  if (esperado === visto) return true;
  const ponto = esperado.lastIndexOf(".");
  const base = ponto < 0 ? esperado : esperado.slice(0, ponto);
  const ext = ponto < 0 ? "" : esperado.slice(ponto);
  if (!visto.startsWith(base) || !visto.endsWith(ext)) return false;
  if (visto.length <= base.length + ext.length) return false;
  const meio = visto.slice(base.length, visto.length - ext.length);
  return /^ (\d+|\(\d+\))$/.test(meio);
}
