import { Clock, Store } from "lucide-react";

import { EmptyState } from "@/components/ui/EmptyState";

import { BarraDaLoja } from "./BarraDaLoja";

const ESTADOS = {
  indisponivel: {
    icone: Clock,
    titulo: "Sua área ainda não está disponível",
    descricao:
      "Estamos terminando de ligar o portal à sua loja. Volte em alguns dias.",
  },
  "sem-lojas": {
    icone: Store,
    titulo: "Nenhuma loja ligada ao seu cadastro",
    descricao:
      "Avise o setor de PDV para ligar a pasta da sua loja ao seu acesso.",
  },
} as const;

/** A área do associado sem loja para mostrar: página inteira, com a barra. */
export function EstadoDaArea({ estado }: { estado: keyof typeof ESTADOS }) {
  const { icone, titulo, descricao } = ESTADOS[estado];
  return (
    <div className="flex min-h-dvh flex-col">
      <BarraDaLoja />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-8">
        <EmptyState icon={icone} title={titulo} description={descricao} />
      </main>
    </div>
  );
}
