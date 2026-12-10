import "server-only";

import { criarCadastro } from "@/lib/cadastro/cadastro";
import { obterDependencias } from "@/lib/cadastro/dependencias";

/** O cadastro ligado às dependências reais, para as páginas e as ações. */
export const cadastro = criarCadastro(obterDependencias);
