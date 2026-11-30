import { obterDependencias } from "@/lib/acesso-a-arquivos/dependencias";
import { criarRotasDeArquivo } from "@/lib/acesso-a-arquivos/rotas";

// Abre o arquivo no navegador, depois de conferir que é do usuário (card #12).
export const dynamic = "force-dynamic";

export const GET = criarRotasDeArquivo(obterDependencias).ver;
