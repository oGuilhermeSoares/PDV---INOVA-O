import { obterDependencias } from "@/lib/acesso-a-arquivos/dependencias";
import { criarRotasDeArquivo } from "@/lib/acesso-a-arquivos/rotas";

// Baixa o arquivo, depois de conferir que é do usuário (card #12).
export const dynamic = "force-dynamic";

export const GET = criarRotasDeArquivo(obterDependencias).baixar;
