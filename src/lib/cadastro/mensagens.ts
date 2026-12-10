import { formatarCnpj, type MotivoCnpjInvalido } from "@/lib/cnpj";

// Os textos do cadastro de associados (card #7). Falam com a equipe do PDV e,
// sobre o associado, em terceira pessoa ("Ele não recebe mais códigos").

export const MENSAGENS = {
  nomeVazio: "Informe o nome do associado.",
  nomeTamanho: "O nome precisa ter entre 2 e 120 caracteres.",
  emailsVazio: "Informe pelo menos um e-mail.",
  emailsDemais: "Use no máximo 10 e-mails por associado.",
  semLoja: "Cadastre pelo menos uma loja para o associado.",
  razaoSocialVazia: "Informe a razão social da loja.",
  razaoSocialTamanho: "A razão social precisa ter entre 2 e 150 caracteres.",
  nomeFantasiaTamanho: "O nome fantasia pode ter no máximo 150 caracteres.",
  cidadeTamanho: "A cidade pode ter no máximo 100 caracteres.",
  ultimaLoja:
    "O associado precisa ter pelo menos uma loja. Desative o associado em vez de remover a última.",
  desativado: "Associado desativado. Ele não recebe mais códigos de login.",
  reativado: "Associado reativado.",
  semSessao: "Entre como equipe do PDV para gerenciar associados.",
  naoDisponivel: "O cadastro de associados ainda não está disponível.",
  naoEncontrado: "Associado não encontrado.",
  lojaNaoEncontrada: "Loja não encontrada.",
  interno: "Não foi possível salvar agora. Nada foi alterado.",
  cnpjRepetidoNoFormulario:
    "Este CNPJ aparece mais de uma vez neste cadastro. Cada loja tem um CNPJ só.",
} as const;

export function emailInvalido(email: string): string {
  return `O e-mail "${email}" não é válido. Confira e corrija.`;
}

const CNPJ_POR_MOTIVO: Record<MotivoCnpjInvalido, string> = {
  vazio: "Digite o CNPJ da loja.",
  tamanho: "O CNPJ tem 14 caracteres. Confira e digite de novo.",
  caractere: "O CNPJ só tem letras e números. Confira e digite de novo.",
  digito: "Este CNPJ não confere. Confira os números e digite de novo.",
  repetido: "Este CNPJ não confere. Confira os números e digite de novo.",
};

export function mensagemDoCnpjNoCadastro(motivo: MotivoCnpjInvalido): string {
  return CNPJ_POR_MOTIVO[motivo];
}

export function cnpjJaCadastrado(dono: {
  cnpj: string;
  razaoSocial: string;
  associadoNome: string;
}): string {
  return `O CNPJ ${formatarCnpj(dono.cnpj)} já está cadastrado na loja "${dono.razaoSocial}" do associado "${dono.associadoNome}".`;
}
