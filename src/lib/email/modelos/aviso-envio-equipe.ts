import { z } from "zod";

import {
  botaoHtml,
  chipsHtml,
  COR,
  destaqueHtml,
  montarLayout,
  RODAPE_TEXTO,
} from "@/lib/email/modelos/layout";
import type { EmailMontado } from "@/lib/email/portas";
import { cortar, escaparHtml, linhaSimples } from "@/lib/email/texto";
import { formatarTamanho } from "@/lib/envio";
import { descreverQuantidadesDoAviso, resumirEnvio } from "@/lib/envios/resumo";
import type { DadosDoAviso } from "@/lib/envios/portas";
import { formatarDataEHora } from "@/lib/tempo";

/** Quantos nomes de arquivo aparecem no aviso antes do "e mais N". */
export const LIMITE_NOMES_NO_AVISO = 20;

/** Texto do associado ou da loja: numa linha só e sem caracteres de controle. */
const textoSimples = z.string().transform(linhaSimples).pipe(z.string().min(1));

/** O assunto não passa disto (os clientes de e-mail cortam por conta própria). */
export const LIMITE_DO_ASSUNTO = 150;

// Um nome de servidor do SharePoint: um rótulo só antes de `.sharepoint.com`
// (o tenant, ex.: `farmaciasassociadas`), em ASCII. Rótulo `xn--` (punycode)
// fica de fora, para não aceitar nomes que imitam outros com letras parecidas.
const SERVIDOR_DO_SHAREPOINT =
  /^(?!xn--)[a-z0-9]([a-z0-9-]*[a-z0-9])?\.sharepoint\.com$/;
// Espaços, controles e separadores: `new URL` os apaga, mas o texto simples do
// e-mail leva o link como veio.
const SEM_CONTROLES = /^[^\u0000-\u0020\u007f-\u009f\u2028\u2029]*$/;

/**
 * Só https, no servidor do SharePoint, sem usuário, senha nem porta. Restringir
 * ao tenant da empresa fica para quando o #3 trouxer o endereço no env.
 */
export function ehLinkDoSharePoint(valor: string): boolean {
  if (!SEM_CONTROLES.test(valor)) return false;
  let url: URL;
  try {
    url = new URL(valor);
  } catch {
    return false;
  }
  return (
    url.protocol === "https:" &&
    url.username === "" &&
    url.password === "" &&
    url.port === "" &&
    SERVIDOR_DO_SHAREPOINT.test(url.hostname)
  );
}

const dadosAviso = z.object({
  /** Nome da loja como a equipe conhece, ex.: "Drogaria Jumalti - Caxias do Sul". */
  loja: textoSimples,
  /** Seção de destino, ex.: "Fotos depois". */
  secao: textoSimples,
  arquivos: z
    .array(
      z.object({
        nome: textoSimples,
        tamanhoBytes: z.number().int().nonnegative(),
      }),
    )
    .min(1),
  enviadoEm: z.date(),
  /** `webUrl` da pasta no SharePoint, que a equipe abre com a conta dela. */
  linkPasta: z
    .string()
    .refine(
      ehLinkDoSharePoint,
      "O link da pasta precisa ser um endereço https do SharePoint.",
    ),
});

/** Monta o e-mail que avisa a equipe de PDV de um envio do associado (#21). */
export function modeloAvisoEnvioEquipe(entrada: DadosDoAviso): EmailMontado {
  const dados = dadosAviso.parse(entrada);
  const resumo = resumirEnvio(dados.arquivos);
  const quantidades = descreverQuantidadesDoAviso(resumo);
  const quando = formatarDataEHora(dados.enviadoEm);
  const tamanho = formatarTamanho(resumo.tamanhoTotalBytes);

  const assunto = cortar(
    `${dados.loja} enviou ${quantidades} para ${dados.secao}`,
    LIMITE_DO_ASSUNTO,
  );

  const nomesVisiveis = dados.arquivos
    .slice(0, LIMITE_NOMES_NO_AVISO)
    .map((a) => a.nome);
  const restantes = dados.arquivos.length - nomesVisiveis.length;
  const linhaRestantes =
    restantes > 0
      ? `e mais ${restantes} ${restantes === 1 ? "arquivo" : "arquivos"}`
      : null;

  const linhaTabela = (rotulo: string, valor: string) =>
    `<tr><td style="padding:10px 16px 10px 0;border-top:1px solid ${COR.borda};color:${COR.textoSuave};white-space:nowrap;vertical-align:top;">${rotulo}</td>` +
    `<td style="padding:10px 0;border-top:1px solid ${COR.borda};font-weight:600;color:${COR.texto};">${escaparHtml(valor)}</td></tr>`;

  // Selos só com o que veio: um envio só de fotos não mostra "0 vídeos".
  const chips = [
    resumo.fotos > 0
      ? descreverQuantidadesDoAviso({ ...resumo, videos: 0, outros: 0 })
      : null,
    resumo.videos > 0
      ? descreverQuantidadesDoAviso({ ...resumo, fotos: 0, outros: 0 })
      : null,
    resumo.outros > 0
      ? descreverQuantidadesDoAviso({ ...resumo, fotos: 0, videos: 0 })
      : null,
    tamanho,
  ].filter((c): c is string => c !== null);

  const conteudoHtml = `
${chipsHtml(chips)}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:12px;font-size:15px;">
${linhaTabela("Loja", dados.loja)}
${linhaTabela("Seção", dados.secao)}
${linhaTabela("Enviado em", quando)}
</table>
${botaoHtml("Abrir a pasta no SharePoint", dados.linkPasta)}
<p style="margin:0 0 8px;font-size:14px;font-weight:700;color:${COR.texto};">Arquivos recebidos</p>
<ul style="margin:0;padding-left:20px;font-size:14px;line-height:1.7;color:${COR.textoSuave};">
${nomesVisiveis.map((n) => `<li>${escaparHtml(n)}</li>`).join("\n")}
${linhaRestantes ? `<li>${linhaRestantes}</li>` : ""}
</ul>`;

  const texto = [
    `${dados.loja} enviou ${quantidades} para ${dados.secao}.`,
    `Os arquivos já estão na pasta da loja, em ${dados.secao}.`,
    "",
    `Loja:       ${dados.loja}`,
    `Seção:      ${dados.secao}`,
    `Arquivos:   ${quantidades} (${tamanho})`,
    `Enviado em: ${quando}`,
    "",
    "Abrir a pasta no SharePoint:",
    dados.linkPasta,
    "",
    "Arquivos recebidos:",
    ...nomesVisiveis.map((n) => `- ${n}`),
    ...(linhaRestantes ? [`- ${linhaRestantes}`] : []),
    "",
    RODAPE_TEXTO,
  ].join("\n");

  return {
    assunto,
    html: montarLayout({
      titulo: assunto,
      preheader: `${dados.secao} · ${quando}`,
      topo: {
        selo: "Envio do associado",
        tituloHtml: `${escaparHtml(dados.loja)} ${destaqueHtml(`enviou ${quantidades}.`)}`,
        subtitulo: `Os arquivos já estão na pasta da loja, em ${dados.secao}.`,
      },
      conteudoHtml,
    }),
    texto,
  };
}
