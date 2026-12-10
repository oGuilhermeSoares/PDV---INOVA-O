"use client";

import { useEffect, type RefObject } from "react";

import type { EstadoDoFormulario } from "@/lib/cadastro/formularios";

/**
 * Quando o envio volta com erro, leva o foco ao primeiro campo com problema:
 * o que foi digitado continua lá, e a mensagem está ao lado.
 */
export function useFocoNoErro(
  estado: EstadoDoFormulario,
  formulario: RefObject<HTMLFormElement | null>,
) {
  useEffect(() => {
    if (!estado.erros || Object.keys(estado.erros).length === 0) return;
    formulario.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"]')
      ?.focus();
  }, [estado, formulario]);
}
