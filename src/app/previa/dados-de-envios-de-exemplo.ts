import { modeloAvisoEnvioEquipe } from "@/lib/email/modelos/aviso-envio-equipe";
import type { ArquivoRecente } from "@/lib/envios/portas";
import { agruparEnvios } from "@/lib/envios/ultimos-envios";

import { FARMACIA_GERAL, JUMALTI } from "./dados-de-exemplo";

// Dados só da prévia da lista "Últimos envios" e do e-mail do aviso (card
// #21). O relógio é fixo, para os "há 2 horas" não mudarem a cada visita.

export const AGORA_DA_PREVIA = new Date("2026-11-26T15:00:00Z");

export const NOMES_DAS_LOJAS = {
  [JUMALTI.id]: JUMALTI.nome,
  [FARMACIA_GERAL.id]: FARMACIA_GERAL.nome,
};

const MIN = 60_000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;

let contador = 0;

function arquivos(
  lojaId: string,
  secao: ArquivoRecente["secao"],
  nomes: string[],
  bytes: number,
  haMs: number,
  avisado: boolean,
): ArquivoRecente[] {
  return nomes.map((nome, i) => ({
    envioId: `exemplo-${++contador}`,
    lojaId,
    secao,
    nome,
    tamanhoBytes: bytes,
    enviadoEm: new Date(AGORA_DA_PREVIA.getTime() - haMs - i * 5_000),
    avisado,
  }));
}

const fotos = (n: number, prefixo = "IMG") =>
  Array.from({ length: n }, (_, i) => `${prefixo}_${2041 + i}.HEIC`);

const UMA_LOJA: ArquivoRecente[] = [
  // Avisado: 12 fotos e 1 vídeo, há 2 horas.
  ...arquivos(JUMALTI.id, "depois", fotos(12), 3_400_000, 2 * HORA, true),
  ...arquivos(
    JUMALTI.id,
    "depois",
    ["VID_0008.MOV"],
    78_000_000,
    2 * HORA + 90_000,
    true,
  ),
  // Pendente: o e-mail falhou e o envio tenta de novo.
  ...arquivos(
    JUMALTI.id,
    "antes",
    fotos(4, "GONDOLA"),
    2_900_000,
    20 * MIN,
    false,
  ),
  // Uma foto só, ontem.
  ...arquivos(JUMALTI.id, "antes", ["vitrine.jpg"], 1_800_000, 1 * DIA, true),
  // Mais de 30 dias: só a data.
  ...arquivos(JUMALTI.id, "depois", fotos(3, "OUT"), 2_200_000, 40 * DIA, true),
];

const DUAS_LOJAS: ArquivoRecente[] = [
  ...UMA_LOJA,
  ...arquivos(
    FARMACIA_GERAL.id,
    "depois",
    fotos(8, "GERAL"),
    3_100_000,
    3 * DIA,
    true,
  ),
];

export const ENVIOS_DE_UMA_LOJA = agruparEnvios(
  UMA_LOJA,
  AGORA_DA_PREVIA,
  NOMES_DAS_LOJAS,
);
export const ENVIOS_DE_DUAS_LOJAS = agruparEnvios(
  DUAS_LOJAS,
  AGORA_DA_PREVIA,
  NOMES_DAS_LOJAS,
);
export const ENVIO_DE_UMA_FOTO = ENVIOS_DE_UMA_LOJA.slice(2, 3);

/** O e-mail que a equipe recebe: 12 fotos e 1 vídeo da Jumalti. */
export const EMAIL_DO_AVISO_DE_EXEMPLO = modeloAvisoEnvioEquipe({
  loja: JUMALTI.nome,
  secao: "Fotos depois",
  arquivos: [
    ...fotos(12).map((nome) => ({ nome, tamanhoBytes: 3_400_000 })),
    { nome: "VID_0008.MOV", tamanhoBytes: 78_000_000 },
  ],
  enviadoEm: new Date("2026-11-26T13:00:00Z"),
  linkPasta:
    "https://farmaciasassociadas.sharepoint.com/sites/SELLOUTEOPERAESDEPDV/Shared%20Documents/Fotos%20Depois",
});
