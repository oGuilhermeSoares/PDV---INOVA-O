"use client";

import { useState } from "react";

import type { Destino, EnviarArquivo } from "@/lib/envio";
import { criarClienteDoPortal } from "@/lib/envio-cliente/cliente-do-portal";
import { criarEnvioAoPortal } from "@/lib/envio-cliente/enviar-arquivo";

/**
 * O envio de verdade, para a tela de envio. `enviar` pede a sessão ao portal,
 * manda as partes direto ao SharePoint e confirma; guarda o `envioId` de cada
 * arquivo por loja. `fechar(destino)` avisa a equipe, uma vez, do que foi
 * enviado àquela loja. Nenhum dos dois guarda a `uploadUrl` em lugar nenhum.
 *
 * A assinatura é um contrato com a tela: `enviar` segue `EnviarArquivo`, e a
 * tela recebe `fechar` como prop opcional.
 */
export function useEnvioAoPortal(): {
  enviar: EnviarArquivo;
  fechar: (destino: Destino) => Promise<void>;
} {
  // Uma instância por tela: guarda os envioId até o aviso.
  const [envio] = useState(() =>
    criarEnvioAoPortal({ cliente: criarClienteDoPortal() }),
  );
  return envio;
}
