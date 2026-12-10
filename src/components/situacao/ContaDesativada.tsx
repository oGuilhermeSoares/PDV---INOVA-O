import { LockKeyhole } from "lucide-react";

import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { CONTATO_DA_EQUIPE } from "@/lib/situacao-do-associado/contato";

/**
 * A tela do associado suspenso (card #26). Neutra de propósito: não fala de
 * mensalidade nem mostra dado da loja, só manda falar com a equipe.
 */
export function ContaDesativada() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl items-center px-4 py-10">
      <Card elevado padding="lg" className="w-full">
        <EmptyState
          icon={LockKeyhole}
          title="Acesso suspenso"
          description="Fale com a equipe de PDV."
          action={
            <p className="text-apoio text-gray-600">{CONTATO_DA_EQUIPE}</p>
          }
        />
      </Card>
    </main>
  );
}
