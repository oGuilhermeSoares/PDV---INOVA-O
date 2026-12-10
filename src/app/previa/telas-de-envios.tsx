import type { ReactNode } from "react";

import { UltimosEnvios } from "@/components/envio/UltimosEnvios";
import { PageHeader } from "@/components/ui/PageHeader";

import {
  EMAIL_DO_AVISO_DE_EXEMPLO,
  ENVIOS_DE_DUAS_LOJAS,
  ENVIOS_DE_UMA_LOJA,
  ENVIO_DE_UMA_FOTO,
} from "./dados-de-envios-de-exemplo";

// As telas do card #21 na prévia: a lista "Últimos envios" da tela do
// associado no admin (em cada estado) e o e-mail que a equipe recebe.

type ItemDaPrevia = { titulo: string; grupo: "Envio"; tela: ReactNode };

function pagina(titulo: string, descricao: string, conteudo: ReactNode) {
  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:py-16">
      <PageHeader title={titulo} description={descricao} />
      <div className="mt-8">{conteudo}</div>
    </main>
  );
}

const LISTA = "A lista da tela do associado no admin.";

export const TELAS_DE_ENVIOS: Record<string, ItemDaPrevia> = {
  "ultimos-envios": {
    titulo: "Últimos envios (avisado, pendente, 1 foto, vários)",
    grupo: "Envio",
    tela: pagina(
      "Últimos envios",
      LISTA,
      <UltimosEnvios envios={ENVIOS_DE_UMA_LOJA} />,
    ),
  },
  "ultimos-envios-duas-lojas": {
    titulo: "Últimos envios, associado com duas lojas",
    grupo: "Envio",
    tela: pagina(
      "Últimos envios",
      `${LISTA} Com mais de uma loja, aparece o nome da loja.`,
      <UltimosEnvios envios={ENVIOS_DE_DUAS_LOJAS} />,
    ),
  },
  "ultimos-envios-uma-foto": {
    titulo: "Últimos envios, uma foto só",
    grupo: "Envio",
    tela: pagina(
      "Últimos envios",
      LISTA,
      <UltimosEnvios envios={ENVIO_DE_UMA_FOTO} />,
    ),
  },
  "ultimos-envios-vazio": {
    titulo: "Últimos envios, nenhum ainda",
    grupo: "Envio",
    tela: pagina("Últimos envios", LISTA, <UltimosEnvios envios={[]} />),
  },
  "ultimos-envios-indisponivel": {
    titulo: "Últimos envios, indisponível",
    grupo: "Envio",
    tela: pagina(
      "Últimos envios",
      LISTA,
      <UltimosEnvios envios={[]} indisponivel />,
    ),
  },
  "email-do-aviso": {
    titulo: "E-mail do aviso para a equipe",
    grupo: "Envio",
    tela: pagina(
      "E-mail do aviso para a equipe",
      `Assunto: ${EMAIL_DO_AVISO_DE_EXEMPLO.assunto}`,
      <iframe
        title="Prévia do e-mail do aviso para a equipe"
        srcDoc={EMAIL_DO_AVISO_DE_EXEMPLO.html}
        sandbox=""
        className="h-[760px] w-full rounded-2xl border border-gray-200 bg-white"
      />,
    ),
  },
};
