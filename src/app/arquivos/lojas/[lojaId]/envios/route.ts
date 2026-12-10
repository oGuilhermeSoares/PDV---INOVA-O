import { obterDependencias } from "@/lib/envios/dependencias";
import { criarRotasDeEnvio } from "@/lib/envios/rotas";

// Começa o envio de um arquivo: devolve a sessão de envio do Graph e um token.
export const dynamic = "force-dynamic";

export const POST = criarRotasDeEnvio(obterDependencias).iniciar;
