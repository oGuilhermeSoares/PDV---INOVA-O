import "server-only";

import { TAMANHO_DA_PARTE } from "@/lib/envios/limites";
import { validarArquivo } from "@/lib/envios/nome-de-envio";
import type { DependenciasDoEnvio } from "@/lib/envios/portas";
import { ehSecaoDeEnvio } from "@/lib/envios/secoes";
import { assinarToken, criarPayload } from "@/lib/envios/token";
import { uploadUrlValida } from "@/lib/envios/url-de-envio";

// Começa o envio de um arquivo: confere quem pede, o que pede e a pasta, e
// devolve a sessão de envio do Graph com um token assinado. O navegador manda
// só a seção, o nome, o tamanho e o tipo; a pasta, o drive e o nome final
// são decisão do servidor.

/** O teto de inícios por associado, para segurar quem inunda a API. */
export const ENVIOS_POR_HORA = 200;
export const JANELA_DO_LIMITE_MS = 60 * 60 * 1000;

export type EntradaDoInicio = {
  secao: string;
  nome: string;
  tamanho: number;
  tipo: string;
};

export type ResultadoDoInicio =
  | {
      tipo: "ok";
      uploadUrl: string;
      token: string;
      nomeFinal: string;
      tamanhoDaParte: number;
    }
  | { tipo: "sem-sessao" }
  | { tipo: "nao-encontrado" }
  | { tipo: "invalido"; mensagem: string }
  | { tipo: "sem-pasta" }
  | { tipo: "limite"; tentarDeNovoEmMs: number };

const MENSAGENS = {
  tipo: "Este tipo de arquivo não é aceito. Envie JPG, PNG, HEIC, MP4 ou MOV.",
  tamanho: "O arquivo é maior que 1 GB e não pode ser enviado.",
  vazio: "O arquivo está vazio.",
  invalido: "Os dados do arquivo são inválidos.",
} as const;

export async function iniciarEnvio(
  deps: DependenciasDoEnvio,
  req: Request,
  lojaId: string,
  entrada: EntradaDoInicio,
): Promise<ResultadoDoInicio> {
  const loja = await deps.checagem.lojaDoUsuario(req, lojaId);
  if (loja === "sem-sessao") return { tipo: "sem-sessao" };
  if (loja === null) return { tipo: "nao-encontrado" };

  if (!ehSecaoDeEnvio(entrada.secao)) {
    return { tipo: "invalido", mensagem: "Escolha antes ou depois." };
  }
  const arquivo = validarArquivo(entrada);
  if (!arquivo.ok) {
    return { tipo: "invalido", mensagem: MENSAGENS[arquivo.motivo] };
  }

  const limite = await deps.limitador.tentar(
    `envio:${loja.associadoId}`,
    ENVIOS_POR_HORA,
    JANELA_DO_LIMITE_MS,
  );
  if (!limite.ok) {
    return { tipo: "limite", tentarDeNovoEmMs: limite.tentarDeNovoEmMs };
  }

  const pasta = await deps.armazenamento.encontrarPastaDaSecao(
    loja.id,
    entrada.secao,
    req.signal,
  );
  if (!pasta) return { tipo: "sem-pasta" };

  const sessao = await deps.armazenamento.criarSessaoDeEnvio({
    driveId: pasta.driveId,
    pastaItemId: pasta.pastaItemId,
    nome: arquivo.nomeFinal,
    tamanho: entrada.tamanho,
    conflito: "rename",
  });

  // Nunca repassa ao navegador um endereço que não seja do SharePoint.
  if (!uploadUrlValida(sessao.uploadUrl)) {
    const erro = new Error(
      "A sessão de envio veio com um endereço inesperado.",
    );
    erro.name = "UploadUrlInvalida";
    throw erro;
  }

  const payload = criarPayload(
    {
      associadoId: loja.associadoId,
      lojaId: loja.id,
      secao: entrada.secao,
      driveId: pasta.driveId,
      pastaItemId: pasta.pastaItemId,
      nomeFinal: arquivo.nomeFinal,
      tamanho: entrada.tamanho,
      ext: arquivo.ext,
    },
    (deps.agora ?? (() => new Date()))(),
    new Date(sessao.expiraEm),
  );

  return {
    tipo: "ok",
    uploadUrl: sessao.uploadUrl,
    token: assinarToken(payload, deps.segredo),
    nomeFinal: arquivo.nomeFinal,
    tamanhoDaParte: TAMANHO_DA_PARTE,
  };
}
