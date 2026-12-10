import { Field } from "@/components/ui/Field";
import { Input } from "@/components/ui/Input";
import type { EstadoDoFormulario } from "@/lib/cadastro/formularios";
import { formatarCnpj } from "@/lib/cnpj";

import { CampoCnpj } from "./CampoCnpj";

export type ValoresDaLoja = {
  cnpj?: string | null;
  razaoSocial?: string | null;
  nomeFantasia?: string | null;
  cidade?: string | null;
};

/**
 * Os campos de uma loja: CNPJ, razão social, nome fantasia e cidade. Uma coluna
 * no celular e duas a partir do `md`. Na edição o CNPJ é só leitura: ele
 * identifica a loja e não muda. `prefixo` mantém os `id` únicos quando há mais
 * de um formulário de loja na página.
 */
export function CamposDaLoja({
  estado,
  inicial = {},
  somenteLeituraDoCnpj = false,
  prefixo = "",
}: {
  estado: EstadoDoFormulario;
  inicial?: ValoresDaLoja;
  somenteLeituraDoCnpj?: boolean;
  prefixo?: string;
}) {
  const valor = (campo: keyof ValoresDaLoja) =>
    estado.valores?.[campo] ?? inicial[campo] ?? "";
  const erro = (campo: string) => estado.erros?.[campo];

  return (
    <div className="grid gap-5 md:grid-cols-2">
      {somenteLeituraDoCnpj ? (
        <Field
          id={`${prefixo}cnpj`}
          label="CNPJ"
          dica="O CNPJ não muda. Para usar outro, adicione uma nova loja."
        >
          {(controle) => (
            <Input
              {...controle}
              readOnly
              value={formatarCnpj(valor("cnpj"))}
              className="bg-gray-50"
            />
          )}
        </Field>
      ) : (
        <Field
          id={`${prefixo}cnpj`}
          label="CNPJ da loja"
          obrigatorio
          dica="Com ou sem pontuação. Pode ter letras."
          erro={erro("cnpj")}
        >
          {(controle) => (
            <CampoCnpj {...controle} name="cnpj" defaultValue={valor("cnpj")} />
          )}
        </Field>
      )}

      <Field
        id={`${prefixo}razaoSocial`}
        label="Razão social"
        obrigatorio
        erro={erro("razaoSocial")}
      >
        {(controle) => (
          <Input
            {...controle}
            name="razaoSocial"
            defaultValue={valor("razaoSocial")}
            autoComplete="off"
          />
        )}
      </Field>

      <Field
        id={`${prefixo}nomeFantasia`}
        label="Nome fantasia"
        opcional
        erro={erro("nomeFantasia")}
      >
        {(controle) => (
          <Input
            {...controle}
            name="nomeFantasia"
            defaultValue={valor("nomeFantasia")}
            autoComplete="off"
          />
        )}
      </Field>

      <Field
        id={`${prefixo}cidade`}
        label="Cidade"
        opcional
        erro={erro("cidade")}
      >
        {(controle) => (
          <Input
            {...controle}
            name="cidade"
            defaultValue={valor("cidade")}
            autoComplete="off"
          />
        )}
      </Field>
    </div>
  );
}
