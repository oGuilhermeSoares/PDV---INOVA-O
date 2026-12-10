import type { Metadata } from "next";

import {
  confirmarImportacao,
  previsualizarImportacao,
} from "@/app/admin/importar/acoes";
import { ImportacaoDeAssociados } from "@/components/importacao/ImportacaoDeAssociados";
import { PaginaDeImportacao } from "@/components/importacao/PaginaDeImportacao";

export const metadata: Metadata = { title: "Importar associados" };

// Quando o card #6 proteger /admin no proxy.ts, esta página fica atrás do login.
// Enquanto isso, as ações respondem 503 ("ainda não disponível").
export default function ImportarAssociados() {
  return (
    <PaginaDeImportacao>
      <ImportacaoDeAssociados
        acoes={{
          previsualizar: previsualizarImportacao,
          confirmar: confirmarImportacao,
        }}
      />
    </PaginaDeImportacao>
  );
}
