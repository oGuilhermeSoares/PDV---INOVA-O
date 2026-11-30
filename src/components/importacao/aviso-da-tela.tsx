import type { AvisoDaTela } from "@/components/importacao/tipos";

/** Passa o aviso da tela para a `RegiaoDeAviso`, com o link de entrar se precisar. */
export function paraRegiaoDeAviso(aviso: AvisoDaTela | null) {
  if (!aviso) return null;
  return {
    tom: aviso.tom,
    texto: aviso.precisaEntrar ? (
      <>
        {aviso.texto}{" "}
        <a href="/admin/entrar" className="font-semibold underline">
          Entrar como equipe
        </a>
      </>
    ) : (
      aviso.texto
    ),
  };
}
