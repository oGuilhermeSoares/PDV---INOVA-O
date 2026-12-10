"use client";

import { useState, type ComponentProps } from "react";

import { Input } from "@/components/ui/Input";
import {
  extrairCnpjColado,
  mascararCnpjParaDigitacao,
} from "@/lib/cadastro/validacao";

/**
 * Campo do CNPJ com a máscara aplicada enquanto a pessoa digita
 * ("11.222.333/0001-81"). Aceita letras: o CNPJ alfanumérico da Receita, emitido
 * desde julho de 2026, por isso o teclado é de texto, em maiúsculas.
 */
export function CampoCnpj({
  defaultValue = "",
  ...props
}: Omit<ComponentProps<typeof Input>, "value" | "defaultValue" | "onChange"> & {
  defaultValue?: string;
}) {
  const [valor, setValor] = useState(mascararCnpjParaDigitacao(defaultValue));

  return (
    <Input
      {...props}
      value={valor}
      onChange={(evento) =>
        setValor(mascararCnpjParaDigitacao(evento.target.value))
      }
      onPaste={(evento) => {
        // "CNPJ: 11.222.333/0001-81": o que vem antes do número é descartado.
        const colado = evento.clipboardData.getData("text");
        const limpo = extrairCnpjColado(colado);
        if (limpo === colado.trim()) return;
        evento.preventDefault();
        setValor(mascararCnpjParaDigitacao(limpo));
      }}
      type="text"
      inputMode="text"
      autoCapitalize="characters"
      autoCorrect="off"
      autoComplete="off"
      spellCheck={false}
    />
  );
}
