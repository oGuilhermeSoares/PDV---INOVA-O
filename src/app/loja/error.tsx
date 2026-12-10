"use client";

import { useEffect } from "react";
import { RotateCw } from "lucide-react";

import { BarraDaLoja } from "@/components/loja/BarraDaLoja";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";

/** Falha inesperada na área do associado (sessão ou banco fora do ar). */
export default function ErroDaLoja({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    // Só o nome: a mensagem pode trazer endereço ou dado interno.
    console.error(error instanceof Error ? error.name : typeof error);
  }, [error]);

  return (
    <div className="flex min-h-dvh flex-col">
      <BarraDaLoja />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-8">
        <EmptyState
          title="Não deu para abrir sua loja agora"
          description="Tente de novo em alguns minutos. Se continuar assim, avise o setor de PDV."
          action={
            <Button onClick={() => retry()}>
              <RotateCw aria-hidden="true" className="size-4" />
              Tentar de novo
            </Button>
          }
        />
      </main>
    </div>
  );
}
