"use client";

import { useId, useState, type FormEvent } from "react";
import { Download, FileSpreadsheet } from "lucide-react";

import { RegiaoDeAviso } from "@/components/ui/Aviso";
import { Button, buttonStyles } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { fieldStyles } from "@/components/ui/Input";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { CAMPOS } from "@/lib/importacao/cabecalho";
import {
  ACCEPT_DO_ARQUIVO,
  CAMINHO_DO_MODELO,
  EXTENSOES_ACEITAS,
  LINHAS_MAXIMAS,
  TAMANHO_MAXIMO_DO_ARQUIVO,
} from "@/lib/importacao/limites";
import { paraRegiaoDeAviso } from "@/components/importacao/aviso-da-tela";
import type { AvisoDaTela } from "@/components/importacao/tipos";

const NOME_DAS_COLUNAS = Object.values(CAMPOS)
  .map((campo) => campo.rotulo)
  .join(", ");

/** Confere o arquivo no navegador, com os mesmos limites do servidor. */
function problemaDoArquivo(arquivo: File): string | null {
  const nome = arquivo.name.toLowerCase();
  if (!EXTENSOES_ACEITAS.some((extensao) => nome.endsWith(extensao))) {
    return "Escolha um arquivo .xlsx ou .csv.";
  }
  if (arquivo.size > TAMANHO_MAXIMO_DO_ARQUIVO) {
    return `O arquivo passa de ${TAMANHO_MAXIMO_DO_ARQUIVO / 1024} KB. Divida a planilha em arquivos menores.`;
  }
  return null;
}

/** O passo 1: escolher a planilha, ou baixar o modelo. */
export function PassoEnviar({
  pendente,
  erro,
  aoEnviar,
}: {
  pendente: boolean;
  /** O que o servidor respondeu da última tentativa. */
  erro: AvisoDaTela | null;
  aoEnviar: (arquivo: File) => void;
}) {
  const id = useId();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [problema, setProblema] = useState<string | null>(null);

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!arquivo) {
      setProblema("Escolha uma planilha .xlsx ou .csv.");
      return;
    }
    const encontrado = problemaDoArquivo(arquivo);
    setProblema(encontrado);
    if (!encontrado) aoEnviar(arquivo);
  }

  return (
    <Card padding="lg">
      <form onSubmit={enviar} noValidate>
        <SectionTitle as="h2" tamanho="secao">
          Enviar a planilha
        </SectionTitle>
        <p className="text-corpo mt-2 text-gray-600">
          Uma linha por loja. As lojas do mesmo associado ficam juntas pelo nome
          dele.
        </p>

        <div className="mt-6">
          <Field
            id={`${id}-arquivo`}
            label="Planilha de associados"
            dica={`Arquivo .xlsx ou .csv, com até ${TAMANHO_MAXIMO_DO_ARQUIVO / 1024} KB e ${LINHAS_MAXIMAS} linhas. Colunas: ${NOME_DAS_COLUNAS}.`}
            erro={problema}
          >
            {(controle) => (
              <input
                {...controle}
                type="file"
                accept={ACCEPT_DO_ARQUIVO}
                disabled={pendente}
                onChange={(evento) => {
                  const escolhido = evento.currentTarget.files?.[0] ?? null;
                  setArquivo(escolhido);
                  setProblema(escolhido ? problemaDoArquivo(escolhido) : null);
                }}
                className={`${fieldStyles} file:bg-primary file:mr-3 file:rounded-full file:border-0 file:px-4 file:py-1.5 file:font-semibold file:text-gray-950`}
              />
            )}
          </Field>
        </div>

        <RegiaoDeAviso aviso={paraRegiaoDeAviso(erro)} className="mt-4" />

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button type="submit" pending={pendente} iconeFinal={FileSpreadsheet}>
            {pendente ? "Lendo a planilha…" : "Ver prévia"}
          </Button>
          <a
            href={CAMINHO_DO_MODELO}
            download
            className={buttonStyles({ variant: "secondary" })}
          >
            <Download aria-hidden="true" className="size-5" />
            Baixar modelo
          </a>
        </div>
      </form>
    </Card>
  );
}
