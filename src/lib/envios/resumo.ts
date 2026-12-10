import {
  EXTENSOES_DE_FOTO,
  EXTENSOES_DE_VIDEO,
  extensaoDe,
} from "@/lib/envios/nome-de-envio";

// O resumo de um lote enviado (cards #20 e #21): quantas fotos, vídeos e
// outros arquivos, e o tamanho. Serve ao e-mail da equipe e à lista do admin.
// Os tipos são os mesmos que o #20 aceita no envio.

export type TipoMidia = "foto" | "video" | "outro";

export type ArquivoEnviado = { nome: string; tamanhoBytes: number };

export type ResumoEnvio = {
  fotos: number;
  videos: number;
  outros: number;
  total: number;
  tamanhoTotalBytes: number;
};

export function classificarMidia(nome: string): TipoMidia {
  const extensao = extensaoDe(nome);
  if (EXTENSOES_DE_FOTO.includes(extensao)) return "foto";
  if (EXTENSOES_DE_VIDEO.includes(extensao)) return "video";
  return "outro";
}

export function resumirEnvio(arquivos: readonly ArquivoEnviado[]): ResumoEnvio {
  const resumo: ResumoEnvio = {
    fotos: 0,
    videos: 0,
    outros: 0,
    total: 0,
    tamanhoTotalBytes: 0,
  };
  for (const arquivo of arquivos) {
    const tipo = classificarMidia(arquivo.nome);
    if (tipo === "foto") resumo.fotos++;
    else if (tipo === "video") resumo.videos++;
    else resumo.outros++;
    resumo.total++;
    resumo.tamanhoTotalBytes += arquivo.tamanhoBytes;
  }
  return resumo;
}

function plural(n: number, singular: string, formaPlural: string): string {
  return `${n} ${n === 1 ? singular : formaPlural}`;
}

/**
 * "12 fotos e 1 vídeo", "1 foto", "2 fotos, 1 vídeo e 1 outro arquivo". Ao
 * contrário de `descreverQuantidade` (da tela de envio, que só aceita foto e
 * vídeo), conta também os outros arquivos.
 */
export function descreverQuantidadesDoAviso(
  resumo: Pick<ResumoEnvio, "fotos" | "videos" | "outros">,
): string {
  const partes = [
    resumo.fotos > 0 && plural(resumo.fotos, "foto", "fotos"),
    resumo.videos > 0 && plural(resumo.videos, "vídeo", "vídeos"),
    resumo.outros > 0 &&
      plural(resumo.outros, "outro arquivo", "outros arquivos"),
  ].filter((parte): parte is string => parte !== false);
  if (partes.length === 0) return "nenhum arquivo";
  if (partes.length === 1) return partes[0];
  return `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}`;
}
