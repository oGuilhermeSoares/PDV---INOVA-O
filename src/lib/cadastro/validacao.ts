import { normalizarCnpj, validarCnpj } from "@/lib/cnpj";
import {
  MENSAGENS,
  emailInvalido,
  mensagemDoCnpjNoCadastro,
} from "@/lib/cadastro/mensagens";
import type { NovaLoja } from "@/lib/cadastro/portas";

// As regras de validação do cadastro (card #7). Funções puras: recebem o que a
// pessoa digitou e devolvem o valor limpo ou as mensagens, por campo.

export type Validado<T> =
  { ok: true; valor: T } | { ok: false; erros: Record<string, string> };

export const MAXIMO_DE_EMAILS = 10;
// Parte local: letras, números e `!#$%&'*+/=?^_`{|}~-`, em blocos separados por
// um ponto só. Domínio: rótulos de letras, números e hífen (sem hífen nas
// pontas), separados por um ponto, com pelo menos um ponto.
const LOCAL = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const ROTULO = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;
const LIMITE_DO_TEXTO_DE_EMAILS = 3000;

function emailValido(email: string): boolean {
  if (email.length > 254) return false;
  const arroba = email.indexOf("@");
  if (arroba < 1 || arroba !== email.lastIndexOf("@")) return false;
  const local = email.slice(0, arroba);
  const rotulos = email.slice(arroba + 1).split(".");
  return (
    local.length <= 64 &&
    LOCAL.test(local) &&
    rotulos.length >= 2 &&
    rotulos.every((rotulo) => rotulo.length <= 63 && ROTULO.test(rotulo))
  );
}

const colapsar = (texto: string) => texto.trim().replace(/\s+/g, " ");

export function validarNome(texto: string): Validado<string> {
  const nome = colapsar(texto);
  if (nome === "") return { ok: false, erros: { nome: MENSAGENS.nomeVazio } };
  if (nome.length < 2 || nome.length > 120) {
    return { ok: false, erros: { nome: MENSAGENS.nomeTamanho } };
  }
  return { ok: true, valor: nome };
}

/** Aceita o texto do campo (`;`, `,`, espaço ou quebra de linha) ou uma lista. */
export function validarEmails(entrada: string | string[]): Validado<string[]> {
  // Um texto enorme não é uma lista de e-mails: recusa antes de separar. Não
  // corta no meio, porque o pedaço final poderia virar outro endereço válido.
  const texto = Array.isArray(entrada) ? entrada.join(";") : entrada;
  if (texto.length > LIMITE_DO_TEXTO_DE_EMAILS) {
    return { ok: false, erros: { emails: MENSAGENS.emailsDemais } };
  }
  const partes = texto.split(/[;,\s]+/);
  const emails = [
    ...new Set(
      partes.map((parte) => parte.trim().toLowerCase()).filter(Boolean),
    ),
  ];

  if (emails.length === 0) {
    return { ok: false, erros: { emails: MENSAGENS.emailsVazio } };
  }
  const ruim = emails.find((email) => !emailValido(email));
  if (ruim !== undefined) {
    return { ok: false, erros: { emails: emailInvalido(ruim) } };
  }
  if (emails.length > MAXIMO_DE_EMAILS) {
    return { ok: false, erros: { emails: MENSAGENS.emailsDemais } };
  }
  return { ok: true, valor: emails };
}

export type DadosDaLoja = {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia?: string;
  cidade?: string;
};

export type CamposDaLoja = Omit<NovaLoja, "cnpj">;

/** Razão social, nome fantasia e cidade: o que se pode editar numa loja. */
export function validarCamposDaLoja(
  dados: Omit<DadosDaLoja, "cnpj">,
): Validado<CamposDaLoja> {
  const erros: Record<string, string> = {};

  const razaoSocial = colapsar(dados.razaoSocial);
  if (razaoSocial === "") erros.razaoSocial = MENSAGENS.razaoSocialVazia;
  else if (razaoSocial.length < 2 || razaoSocial.length > 150) {
    erros.razaoSocial = MENSAGENS.razaoSocialTamanho;
  }

  const nomeFantasia = colapsar(dados.nomeFantasia ?? "");
  if (nomeFantasia.length > 150) {
    erros.nomeFantasia = MENSAGENS.nomeFantasiaTamanho;
  }
  const cidade = colapsar(dados.cidade ?? "");
  if (cidade.length > 100) erros.cidade = MENSAGENS.cidadeTamanho;

  if (Object.keys(erros).length > 0) return { ok: false, erros };
  return {
    ok: true,
    valor: {
      razaoSocial,
      nomeFantasia: nomeFantasia || null,
      cidade: cidade || null,
    },
  };
}

/** Valida a loja inteira e junta os erros de todos os campos. */
export function validarLoja(dados: DadosDaLoja): Validado<NovaLoja> {
  const cnpj = validarCnpj(dados.cnpj);
  const campos = validarCamposDaLoja(dados);

  const erros = {
    ...(cnpj.valido ? {} : { cnpj: mensagemDoCnpjNoCadastro(cnpj.motivo) }),
    ...(campos.ok ? {} : campos.erros),
  };
  if (!cnpj.valido || !campos.ok) return { ok: false, erros };
  return { ok: true, valor: { cnpj: cnpj.cnpj, ...campos.valor } };
}

/**
 * Formata o CNPJ enquanto a pessoa digita: "11.222.333/0001-81". Aceita letras
 * (CNPJ alfanumérico), passa tudo para maiúsculas e corta em 14 caracteres.
 */
export function mascararCnpjParaDigitacao(valor: string): string {
  // Filtra antes de passar para maiúsculas: "ß" viraria "SS" e passaria.
  const c = valor
    .replace(/[^0-9A-Za-z]/g, "")
    .toUpperCase()
    .slice(0, 14);
  let saida = c.slice(0, 2);
  if (c.length > 2) saida += `.${c.slice(2, 5)}`;
  if (c.length > 5) saida += `.${c.slice(5, 8)}`;
  if (c.length > 8) saida += `/${c.slice(8, 12)}`;
  if (c.length > 12) saida += `-${c.slice(12)}`;
  return saida;
}

/**
 * O que ficou colado no campo do CNPJ, sem o texto que vinha antes dele:
 * "CNPJ: 11.222.333/0001-81" vira "11.222.333/0001-81".
 */
export function extrairCnpjColado(texto: string): string {
  let colado = texto.trim();
  const doisPontos = colado.indexOf(":");
  if (doisPontos >= 0) colado = colado.slice(doisPontos + 1);
  return colado.replace(/^\s*cnpj\b[\s:.-]*/i, "").trim();
}

/** Sem acento, em minúsculas e com espaços colapsados: para comparar nomes. */
export function normalizarBusca(texto: string): string {
  return colapsar(texto).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** A busca parece um pedaço de CNPJ: 4 ou mais letras e números, sem acento. */
export function ehBuscaPorCnpj(texto: string): boolean {
  return /^[0-9A-Z]{4,}$/.test(normalizarCnpj(texto));
}
