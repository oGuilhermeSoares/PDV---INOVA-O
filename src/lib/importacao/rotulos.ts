import type { CodigoDoMotivo, SituacaoDaLinha } from "@/lib/importacao/tipos";

// Os textos curtos da tela de importação (card #15): o nome de cada motivo de
// erro, para o resumo da prévia, e o da situação de cada linha.

export const ROTULO_DO_MOTIVO: Record<CodigoDoMotivo, string> = {
  "cnpj-invalido": "CNPJ inválido",
  "cnpj-duplicado-na-planilha": "CNPJ repetido na planilha",
  "cnpj-ja-cadastrado": "CNPJ já cadastrado em outro associado",
  "campo-obrigatorio": "Campo obrigatório em branco",
  "email-invalido": "E-mail inválido",
  "pasta-nao-encontrada": "Pasta não encontrada",
  "pasta-ambigua": "Pasta com nome repetido no SharePoint",
  "pasta-repetida": "Pasta repetida na planilha",
  "pasta-de-outro-associado": "Pasta de outro associado",
  "pasta-de-outra-loja": "Pasta já ligada a outra loja",
  "celula-ilegivel": "Célula ilegível",
};

/** A ordem em que o resumo lista os motivos: os do card primeiro. */
export const ORDEM_DOS_MOTIVOS: CodigoDoMotivo[] = [
  "cnpj-invalido",
  "cnpj-duplicado-na-planilha",
  "pasta-nao-encontrada",
  "cnpj-ja-cadastrado",
  "campo-obrigatorio",
  "email-invalido",
  "pasta-ambigua",
  "pasta-repetida",
  "pasta-de-outro-associado",
  "pasta-de-outra-loja",
  "celula-ilegivel",
];

export const ROTULO_DA_SITUACAO: Record<SituacaoDaLinha, string> = {
  valida: "Será gravada",
  "ja-existe": "Já existe",
  erro: "Com erro",
};
