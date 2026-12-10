import {
  criarPecasDaVerificacao,
  lerConfiguracaoDoAviso,
} from "@/lib/aviso-automatico/dependencias";
import { criarRotaDeVerificacao } from "@/lib/aviso-automatico/rota-de-verificacao";

// Verifica os arquivos novos e manda o aviso (card #18). Protegida por
// `CRON_SECRET`; quem chama é o cron da hospedagem, a cada 15 minutos (veja
// docs/cards/18). A execução para de começar trabalho novo aos 45 s.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = criarRotaDeVerificacao({
  configuracao: lerConfiguracaoDoAviso,
  dependencias: criarPecasDaVerificacao,
});
