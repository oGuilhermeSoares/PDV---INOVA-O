import {
  criarLimpadorDeAcessos,
  lerConfiguracaoDoRegistro,
} from "@/lib/registro-de-acessos/dependencias";
import { criarRotaDeLimpeza } from "@/lib/registro-de-acessos/rota-de-limpeza";

// Apaga os registros de acesso com mais de N meses (card #16). Protegida por
// `CRON_SECRET`; quem chama é o cron da hospedagem (veja docs/cards/16).
export const dynamic = "force-dynamic";

export const GET = criarRotaDeLimpeza({
  configuracao: lerConfiguracaoDoRegistro,
  limpador: criarLimpadorDeAcessos,
});
