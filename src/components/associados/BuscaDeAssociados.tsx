import Link from "next/link";
import { Search } from "lucide-react";

import { Button, buttonStyles } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";

/**
 * A busca da lista: um formulário GET (`?q=`), que funciona sem JavaScript e
 * deixa o endereço compartilhável. Procura pelo nome (sem acento nem
 * maiúsculas) ou por um pedaço do CNPJ. `total` é o número de resultados, lido
 * pelo leitor de tela.
 */
export function BuscaDeAssociados({
  texto,
  total,
}: {
  texto: string;
  total: number;
}) {
  return (
    <>
      <form
        method="get"
        action="/admin/associados"
        role="search"
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
      >
        <div className="min-w-0 flex-1">
          <Field id="q" label="Buscar por nome, loja ou CNPJ">
            {(controle) => (
              <Input
                {...controle}
                type="search"
                name="q"
                defaultValue={texto}
                autoComplete="off"
                enterKeyHint="search"
              />
            )}
          </Field>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">
            <Search aria-hidden="true" className="size-5" />
            Buscar
          </Button>
          {texto && (
            <Link
              href="/admin/associados"
              className={buttonStyles({ variant: "ghost" })}
            >
              Limpar busca
            </Link>
          )}
        </div>
      </form>
      <p role="status" className="sr-only">
        {total === 1
          ? "1 associado encontrado"
          : `${total} associados encontrados`}
      </p>
    </>
  );
}
