import { obterDependencias } from "@/lib/envios/dependencias";
import { criarRotasDeEnvio } from "@/lib/envios/rotas";

// Fecha o lote: um aviso único para a equipe com os arquivos enviados.
export const dynamic = "force-dynamic";

export const POST = criarRotasDeEnvio(obterDependencias).fechar;
