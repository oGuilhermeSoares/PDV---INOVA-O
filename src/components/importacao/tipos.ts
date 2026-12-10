import type { TomDoAviso } from "@/components/ui/Aviso";

/** Um aviso que a tela de importação mostra, vindo do servidor ou do navegador. */
export type AvisoDaTela = {
  tom: TomDoAviso;
  texto: string;
  /** A sessão acabou: o aviso leva um link para entrar de novo. */
  precisaEntrar?: boolean;
};
