import type { ReactNode } from "react";

import { PageHeader } from "@/components/ui/PageHeader";

/** A moldura da página de importação: o `h1` e a largura do conteúdo. */
export function PaginaDeImportacao({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:py-14">
      <PageHeader
        title="Importar associados"
        description="Cadastre vários associados e as lojas deles de uma vez, a partir de uma planilha. Você confere tudo antes de gravar."
      />
      <div className="mt-8">{children}</div>
    </main>
  );
}
