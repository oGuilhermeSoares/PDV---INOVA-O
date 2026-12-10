import {
  montarHistorico,
  type ItemDoHistorico,
} from "@/lib/registro-de-acessos/historico";
import type { RegistroDeAcesso } from "@/lib/registro-de-acessos/portas";
import {
  formatarUltimoAcesso,
  type UltimoAcessoFormatado,
} from "@/lib/registro-de-acessos/ultimo-acesso";

// Dados de exemplo do card #16 para a prévia. O "agora" é fixo, para a prévia
// mostrar sempre os mesmos tempos relativos ("há 2 horas", "ontem").

const AGORA = new Date("2026-12-02T15:00:00Z"); // 12:00 em Brasília
const antes = (ms: number) => new Date(AGORA.getTime() - ms);
const HORA = 60 * 60_000;
const DIA = 24 * HORA;

const REGISTROS: RegistroDeAcesso[] = [
  {
    tipo: "arquivo",
    id: "r1",
    em: antes(2 * HORA),
    itemId: "i1",
    nome: "Relatório de vendas - novembro.pdf",
    acao: "baixou",
  },
  {
    tipo: "arquivo",
    id: "r2",
    em: antes(2 * HORA + 5 * 60_000),
    itemId: "i2",
    nome: "IMG_0412.jpg",
    acao: "abriu",
  },
  {
    tipo: "login",
    id: "r3",
    em: antes(2 * HORA + 8 * 60_000),
    cnpjUsado: "12345678000190",
  },
  {
    tipo: "arquivo",
    id: "r4",
    em: antes(DIA + HORA),
    itemId: "i3",
    nome: "Planograma da gôndola.pdf",
    acao: "abriu",
  },
  {
    tipo: "login",
    id: "r5",
    em: antes(9 * DIA),
    cnpjUsado: "12345678000190",
  },
  {
    tipo: "arquivo",
    id: "r6",
    em: antes(45 * DIA),
    itemId: "i4",
    nome: "Fotos da assessoria - antes.zip",
    acao: "baixou",
  },
];

export const HISTORICO_DE_EXEMPLO: ItemDoHistorico[] = montarHistorico(
  REGISTROS,
  AGORA,
);

export const ULTIMOS_ACESSOS_DE_EXEMPLO: {
  nome: string;
  valor: UltimoAcessoFormatado;
}[] = [
  {
    nome: "Drogaria Jumalti",
    valor: formatarUltimoAcesso(antes(2 * HORA), AGORA),
  },
  {
    nome: "Farmácia Geral",
    valor: formatarUltimoAcesso(antes(DIA + HORA), AGORA),
  },
  {
    nome: "Drogaria Central",
    valor: formatarUltimoAcesso(antes(45 * DIA), AGORA),
  },
  { nome: "Farmácia Nova", valor: formatarUltimoAcesso(null, AGORA) },
];
