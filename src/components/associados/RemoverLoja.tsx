"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";

import { removerLoja } from "@/app/admin/associados/acoes";
import { avisar } from "@/components/ui/Avisos";
import { Button } from "@/components/ui/Button";
import { DialogoConfirmacao } from "@/components/ui/DialogoConfirmacao";

/**
 * "Remover loja" com confirmação: o envio só acontece dentro do diálogo, que
 * fica com os botões desabilitados enquanto envia. O resultado vira um aviso
 * flutuante (`avisar`), porque ao remover a loja este componente sai da página.
 */
export function RemoverLoja({
  associadoId,
  lojaId,
  nomeDaLoja,
}: {
  associadoId: string;
  lojaId: string;
  nomeDaLoja: string;
}) {
  const [aberto, setAberto] = useState(false);
  const [enviando, setEnviando] = useState(false);

  async function enviar(dados: FormData) {
    setEnviando(true);
    try {
      const estado = await removerLoja({}, dados);
      if (estado.aviso) avisar(estado.aviso.texto, estado.aviso.tom);
    } finally {
      setEnviando(false);
      setAberto(false);
    }
  }

  return (
    <div>
      <Button
        variant="danger"
        size="sm"
        aria-label={`Remover loja ${nomeDaLoja}`}
        onClick={() => setAberto(true)}
      >
        <Trash2 aria-hidden="true" className="size-4" />
        Remover loja
      </Button>
      <DialogoConfirmacao
        aberto={aberto}
        aoFechar={() => setAberto(false)}
        titulo={`Remover a loja ${nomeDaLoja}?`}
        descricao="A loja sai do cadastro e o CNPJ dela fica livre para outro cadastro. A pasta e os arquivos no SharePoint não são apagados. Isso não dá para desfazer."
      >
        <form action={enviar} className="flex flex-wrap justify-end gap-2">
          <input type="hidden" name="associadoId" value={associadoId} />
          <input type="hidden" name="lojaId" value={lojaId} />
          <Button
            variant="secondary"
            disabled={enviando}
            onClick={() => setAberto(false)}
          >
            Manter loja
          </Button>
          <Button type="submit" variant="danger-solid" pending={enviando}>
            {enviando ? "Removendo…" : "Remover loja"}
          </Button>
        </form>
      </DialogoConfirmacao>
    </div>
  );
}
