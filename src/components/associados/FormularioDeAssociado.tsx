"use client";

import { useActionState, useRef } from "react";
import { Save } from "lucide-react";

import { criarAssociado, salvarAssociado } from "@/app/admin/associados/acoes";
import { RegiaoDeAviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { Textarea } from "@/components/ui/Textarea";
import type { EstadoDoFormulario } from "@/lib/cadastro/formularios";

import { CamposDaLoja } from "./CamposDaLoja";
import { AvisoDeSessao } from "./AvisoDeSessao";
import { useFocoNoErro } from "./useFocoNoErro";

const VAZIO: EstadoDoFormulario = {};

type Props =
  | { modo: "novo"; estadoInicial?: EstadoDoFormulario }
  | {
      modo: "editar";
      associadoId: string;
      inicial: { nome: string; emails: string[] };
      estadoInicial?: EstadoDoFormulario;
    };

/**
 * Os dados do associado: nome e e-mails. No cadastro novo (`modo="novo"`),
 * também a primeira loja, porque o associado nasce com pelo menos uma. Na
 * edição (`modo="editar"`), só nome e e-mails; as lojas têm o próprio
 * formulário. `estadoInicial` mostra a tela num estado, para a prévia.
 */
export function FormularioDeAssociado(props: Props) {
  const { modo, estadoInicial = VAZIO } = props;
  const [estado, acao, enviando] = useActionState(
    modo === "novo" ? criarAssociado : salvarAssociado,
    estadoInicial,
  );
  const formulario = useRef<HTMLFormElement>(null);
  useFocoNoErro(estado, formulario);

  const inicial = modo === "editar" ? props.inicial : null;

  return (
    <form ref={formulario} action={acao} noValidate className="space-y-6">
      {modo === "editar" && (
        <input type="hidden" name="associadoId" value={props.associadoId} />
      )}

      <Card>
        {modo === "novo" && (
          <SectionTitle className="mb-4">Dados do associado</SectionTitle>
        )}
        <div className="grid gap-5 md:grid-cols-2">
          <Field
            id="nome"
            label="Nome do associado"
            obrigatorio
            erro={estado.erros?.nome}
          >
            {(controle) => (
              <Input
                {...controle}
                name="nome"
                defaultValue={estado.valores?.nome ?? inicial?.nome ?? ""}
                autoComplete="off"
              />
            )}
          </Field>
          <Field
            id="emails"
            label="E-mails"
            obrigatorio
            dica="Um por linha ou separados por vírgula ou ponto e vírgula. O código de login vai para eles."
            erro={estado.erros?.emails}
          >
            {(controle) => (
              <Textarea
                {...controle}
                name="emails"
                rows={3}
                defaultValue={
                  estado.valores?.emails ?? inicial?.emails.join("\n") ?? ""
                }
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
              />
            )}
          </Field>
        </div>
      </Card>

      {modo === "novo" && (
        <Card>
          <SectionTitle className="mb-4">Primeira loja</SectionTitle>
          <CamposDaLoja estado={estado} />
        </Card>
      )}

      <RegiaoDeAviso aviso={estado.aviso} />
      {estado.semSessao && <AvisoDeSessao />}

      <Button
        type="submit"
        size="lg"
        pending={enviando}
        className="w-full sm:w-auto"
      >
        <Save aria-hidden="true" className="size-5" />
        {modo === "novo"
          ? enviando
            ? "Cadastrando…"
            : "Cadastrar associado"
          : enviando
            ? "Salvando…"
            : "Salvar dados"}
      </Button>
    </form>
  );
}
