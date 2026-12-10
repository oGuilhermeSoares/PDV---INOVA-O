import { CORES } from "@/lib/cores";
import { escaparHtml } from "@/lib/email/texto";

/**
 * As cores do e-mail, todas tiradas de `src/lib/cores.ts` (a fonte única do
 * portal): nada de hex aqui, nem cor nova. E-mail não lê CSS do site, então
 * os valores entram inline; os nomes abaixo só dizem o papel de cada cor.
 */
export const COR = {
  primary: CORES.primary,
  primaryLight: CORES["primary-light"],
  link: CORES["primary-strong"],
  laranja: CORES.realce,
  /** Topo escuro: degradê de `heroInicio` para `heroFim`, com brilho `heroBrilho`. */
  heroInicio: CORES["petroleo-800"],
  heroFim: CORES["petroleo-900"],
  heroBrilho: CORES["petroleo-950"],
  heroTextoSuave: CORES["gray-300"],
  seloFundo: CORES["petroleo-800"],
  seloBorda: CORES["petroleo-700"],
  seloCheck: CORES.primary,
  texto: CORES["gray-900"],
  textoSuave: CORES["gray-600"],
  tinta: CORES["gray-950"],
  borda: CORES["gray-200"],
  fundo: CORES["gray-50"],
  branco: CORES.white,
} as const;

/** E-mail não carrega fonte da web de forma confiável: usamos as do sistema. */
export const FONTE =
  "'Segoe UI', Roboto, 'Helvetica Neue', Helvetica, Arial, sans-serif";

type Layout = {
  /** Vai no `<title>` e serve de contexto para leitores de tela. */
  titulo: string;
  /** Linha de prévia que o Gmail e o Outlook mostram ao lado do assunto. */
  preheader: string;
  /** Topo escuro: selo e título (HTML já escapado, ver `destaqueHtml`). */
  topo: { selo: string; tituloHtml: string; subtitulo?: string };
  /** HTML já montado e escapado do cartão branco. */
  conteudoHtml: string;
};

/**
 * Esqueleto comum dos e-mails do portal, no visual da tela de entrada:
 * topo escuro com selo e título, cartão branco arredondado e rodapé.
 *
 * Usa tabelas e estilos inline, que é o que o Outlook e o Gmail renderizam de
 * forma confiável. Degradês e cantos arredondados são "melhoria progressiva":
 * no Outlook do Windows viram cor sólida e cantos retos, sem quebrar nada.
 */
export function montarLayout({
  titulo,
  preheader,
  topo,
  conteudoHtml,
}: Layout): string {
  const fundoTopo =
    `background-color:${COR.heroFim};` +
    `background-image:linear-gradient(135deg, ${COR.heroInicio} 0%, ${COR.heroFim} 55%, ${COR.heroBrilho} 100%);`;

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escaparHtml(titulo)}</title>
</head>
<body style="margin:0;padding:0;background:${COR.fundo};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escaparHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COR.fundo};">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">

<tr><td bgcolor="${COR.heroFim}" style="${fundoTopo}border-radius:20px;padding:24px 28px 32px;font-family:${FONTE};">
<p style="margin:0 0 20px;font-size:15px;color:${COR.branco};"><strong>Portal PDV</strong><span style="color:${COR.heroTextoSuave};">&nbsp;·&nbsp;Farmácias Associadas</span></p>
${seloHtml(topo.selo)}
<h1 style="margin:16px 0 0;font-size:26px;line-height:1.25;font-weight:700;color:${COR.branco};">${topo.tituloHtml}</h1>
${topo.subtitulo ? `<p style="margin:10px 0 0;font-size:15px;line-height:1.5;color:${COR.heroTextoSuave};">${escaparHtml(topo.subtitulo)}</p>` : ""}
</td></tr>

<tr><td style="height:12px;line-height:12px;font-size:0;">&nbsp;</td></tr>

<tr><td style="background:${COR.branco};border:1px solid ${COR.borda};border-radius:16px;padding:28px;font-family:${FONTE};font-size:16px;line-height:1.5;color:${COR.texto};">
${conteudoHtml}
</td></tr>

<tr><td align="center" style="padding:20px 16px 0;font-family:${FONTE};font-size:12px;line-height:1.6;color:${COR.textoSuave};">
Setor SELL OUT E OPERAÇÕES DE PDV · Farmácias Associadas<br>
Este e-mail foi enviado automaticamente. Não é preciso responder.
</td></tr>

</table>
</td></tr>
</table>
</body>
</html>`;
}

/** Trecho do título em laranja, como o "num lugar só." da tela de entrada. */
export function destaqueHtml(texto: string): string {
  return `<span style="color:${COR.laranja};">${escaparHtml(texto)}</span>`;
}

/** Selo escuro com check, igual aos da tela de entrada ("Relatórios da assessoria"). */
function seloHtml(rotulo: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="background:${COR.seloFundo};border:1px solid ${COR.seloBorda};border-radius:999px;padding:6px 14px;font-family:${FONTE};font-size:13px;font-weight:700;color:${COR.branco};">
<span aria-hidden="true" style="color:${COR.seloCheck};">&#10003;</span>&nbsp; ${escaparHtml(rotulo)}
</td></tr></table>`;
}

/** Selos claros para números ("12 fotos", "1 vídeo"), a versão clara dos selos do topo. */
export function chipsHtml(rotulos: readonly string[]): string {
  const chips = rotulos
    .map(
      (r) =>
        `<td style="padding:0 8px 8px 0;"><span style="display:inline-block;background:${COR.primaryLight};color:${COR.link};border-radius:999px;padding:5px 12px;font-family:${FONTE};font-size:13px;font-weight:700;">${escaparHtml(r)}</span></td>`,
    )
    .join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${chips}</tr></table>`;
}

/**
 * Botão em pílula turquesa com a seta num círculo escuro, igual ao "Enviar
 * código" da tela de entrada. Texto escuro sobre o turquesa: contraste ~9:1.
 */
export function botaoHtml(rotulo: string, href: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0;">
<tr><td style="background:${COR.primary};border-radius:999px;">
<a href="${escaparHtml(href)}" style="display:inline-block;padding:12px 12px 12px 26px;font-family:${FONTE};font-size:16px;font-weight:700;line-height:28px;color:${COR.tinta};text-decoration:none;">${escaparHtml(rotulo)}&nbsp;&nbsp;<span aria-hidden="true" style="display:inline-block;width:28px;height:28px;line-height:28px;border-radius:999px;background:${COR.tinta};color:${COR.primary};text-align:center;font-size:15px;">&#8594;</span></a>
</td></tr>
</table>`;
}

/** Rodapé comum da versão em texto simples. */
export const RODAPE_TEXTO = `--
Setor SELL OUT E OPERAÇÕES DE PDV · Farmácias Associadas
Este e-mail foi enviado automaticamente. Não é preciso responder.`;
