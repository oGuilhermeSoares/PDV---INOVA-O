"use client";

import { useActionState, useRef } from "react";
import Link from "next/link";
import { Plus, Save } from "lucide-react";

import { adicionarLoja, salvarLoja } from "@/app/admin/associados/acoes";
import { RegiaoDeAviso } from "@/components/ui/Aviso";
import { Button, buttonStyles } from "@/components/ui/Button";
import type { EstadoDoFormulario } from "@/lib/cadastro/formularios";
import type { LojaCadastrada } from "@/lib/cadastro/portas";

import { AvisoDeSessao } from "./AvisoDeSessao";
import { CamposDaLoja } from "./CamposDaLoja";
import { useFocoNoErro } from "./useFocoNoErro";

const VAZIO: EstadoDoFormulario = {};

type Props = { associadoId: string; estadoInicial?: EstadoDoFormulario } & (
  { modo: "adicionar" } | { modo: "editar"; loja: LojaCadastrada }
);

/**
 * Uma loja do associado, para adicionar (`modo="adicionar"`) ou editar
 * (`modo="editar"`, com o CNPJ só de leitura). Depois de salvar, a página
 * volta ao associado. "Cancelar" é um link para a mesma página, sem o
 * formulário aberto.
 */
export function FormularioDeLoja(props: Props) {
  const { associadoId, estadoInicial = VAZIO } = props;
  const editando = props.modo === "editar";
  const [estado, acao, enviando] = useActionState(
    editando ? salvarLoja : adicionarLoja,
    estadoInicial,
  );
  const formulario = useRef<HTMLFormElement>(null);
  useFocoNoErro(estado, formulario);

  return (
    <form ref={formulario} action={acao} noValidate className="space-y-5">
      <input type="hidden" name="associadoId" value={associadoId} />
      {props.modo === "editar" && (
        <input type="hidden" name="lojaId" value={props.loja.id} />
      )}

      <CamposDaLoja
        estado={estado}
        prefixo={props.modo === "editar" ? `${props.loja.id}-` : ""}
        somenteLeituraDoCnpj={editando}
        inicial={props.modo === "editar" ? props.loja : undefined}
      />

      <RegiaoDeAviso aviso={estado.aviso} />
      {estado.semSessao && <AvisoDeSessao />}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" pending={enviando}>
          {editando ? (
            <Save aria-hidden="true" className="size-5" />
          ) : (
            <Plus aria-hidden="true" className="size-5" />
          )}
          {editando
            ? enviando
              ? "Salvando…"
              : "Salvar loja"
            : enviando
              ? "Adicionando…"
              : "Adicionar loja"}
        </Button>
        <Link
          href={`/admin/associados/${associadoId}`}
          className={buttonStyles({ variant: "ghost" })}
        >
          Cancelar
        </Link>
      </div>
    </form>
  );
}
