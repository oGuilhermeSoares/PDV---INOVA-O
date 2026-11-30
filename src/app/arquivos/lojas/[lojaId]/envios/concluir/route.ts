import { obterDependencias } from "@/lib/envios/dependencias";
import { criarRotasDeEnvio } from "@/lib/envios/rotas";

// Confere o arquivo que o navegador acabou de gravar no SharePoint e o registra.
export const dynamic = "force-dynamic";

export const POST = criarRotasDeEnvio(obterDependencias).concluir;
