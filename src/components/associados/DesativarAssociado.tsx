"use client";

import { useState } from "react";
import { Ban, RotateCcw } from "lucide-react";

import {
  desativarAssociado,
  reativarAssociado,
} from "@/app/admin/associados/acoes";
import { avisar } from "@/components/ui/Avisos";
import { Button } from "@/components/ui/Button";
import { DialogoConfirmacao } from "@/components/ui/DialogoConfirmacao";

/**
 * Desativar bloqueia o login do associado; os dados continuam guardados.
 * Desativar pede confirmação (o botão só abre o diálogo, e o envio fica dentro
 * dele, com os botões desabilitados enquanto envia). Reativar é direto: não
 * perde nada. O resultado vira um aviso flutuante (`avisar`), que sobrevive à
 * troca de botão depois da atualização da página.
 */
export function DesativarAssociado({
  associadoId,
  nome,
  ativo,
}: {
  associadoId: string;
  nome: string;
  ativo: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [enviando, setEnviando] = useState(false);

  async function enviar(dados: FormData) {
    setEnviando(true);
    try {
      const acao = ativo ? desativarAssociado : reativarAssociado;
      const estado = await acao({}, dados);
      if (estado.aviso) avisar(estado.aviso.texto, estado.aviso.tom);
    } finally {
      setEnviando(false);
      setAberto(false);
    }
  }

  if (!ativo) {
    return (
      <form action={enviar}>
        <input type="hidden" name="associadoId" value={associadoId} />
        <Button type="submit" pending={enviando}>
          <RotateCcw aria-hidden="true" className="size-5" />
          {enviando ? "Reativando…" : "Reativar associado"}
        </Button>
      </form>
    );
  }

  return (
    <div>
      <Button variant="secondary" onClick={() => setAberto(true)}>
        <Ban aria-hidden="true" className="size-5" />
        Desativar associado
      </Button>
      <DialogoConfirmacao
        aberto={aberto}
        aoFechar={() => setAberto(false)}
        titulo={`Desativar ${nome}?`}
        descricao="Desativar bloqueia o login deste associado. Os dados e o histórico continuam guardados. Você pode reativar quando quiser."
      >
        <form action={enviar} className="flex flex-wrap justify-end gap-2">
          <input type="hidden" name="associadoId" value={associadoId} />
          <Button
            variant="secondary"
            disabled={enviando}
            onClick={() => setAberto(false)}
          >
            Manter ativo
          </Button>
          <Button type="submit" variant="danger-solid" pending={enviando}>
            {enviando ? "Desativando…" : "Desativar associado"}
          </Button>
        </form>
      </DialogoConfirmacao>
    </div>
  );
}
