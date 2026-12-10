"use client";

import { RotateCcw } from "lucide-react";

import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { formatarCnpj } from "@/lib/cnpj";
import type { RespostaDaConfirmacao } from "@/lib/importacao/importar";

type Concluida = Extract<RespostaDaConfirmacao, { status: 200 }>;

const cnpjParaMostrar = (cnpj: string) =>
  /^[0-9A-Z]{14}$/.test(cnpj) ? formatarCnpj(cnpj) : cnpj;

function Numero({ rotulo, valor }: { rotulo: string; valor: number }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
      <dt className="text-apoio text-gray-600">{rotulo}</dt>
      <dd className="font-titulo text-secao font-semibold text-gray-900 tabular-nums">
        {valor}
      </dd>
    </div>
  );
}

/** O passo 3: o que foi gravado e o que ficou de fora. */
export function PassoConcluir({
  resposta,
  aoRecomecar,
}: {
  resposta: Concluida;
  aoRecomecar: () => void;
}) {
  const { gravado, jaExistiam, ignoradas } = resposta;

  return (
    <div className="space-y-6">
      <Card padding="lg">
        <SectionTitle as="h2" tamanho="secao">
          Importação concluída
        </SectionTitle>
        <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Numero
            rotulo="Associados criados"
            valor={gravado.associadosCriados}
          />
          <Numero rotulo="Lojas criadas" valor={gravado.lojasCriadas} />
          <Numero rotulo="Pastas ligadas" valor={gravado.vinculosCriados} />
          <Numero rotulo="E-mails gravados" valor={gravado.emailsGravados} />
        </dl>
        {jaExistiam > 0 && (
          <div className="mt-5">
            <Aviso tom="info">
              {jaExistiam === 1
                ? "1 linha já estava no cadastro e não foi duplicada."
                : `${jaExistiam} linhas já estavam no cadastro e não foram duplicadas.`}
            </Aviso>
          </div>
        )}
      </Card>

      {ignoradas.length > 0 && (
        <Card padding="lg">
          <SectionTitle as="h3">
            {ignoradas.length === 1
              ? "1 linha ficou de fora"
              : `${ignoradas.length} linhas ficaram de fora`}
          </SectionTitle>
          <p className="text-apoio mt-1 text-gray-600">
            Corrija a planilha e envie de novo: as linhas que já foram gravadas
            não são duplicadas.
          </p>
          <ul className="text-corpo mt-3 divide-y divide-gray-200">
            {ignoradas.map((linha) => (
              <li key={linha.numero} className="py-3">
                <p className="font-semibold wrap-break-word text-gray-900">
                  <span className="tabular-nums">Linha {linha.numero}</span>
                  {" · "}
                  {linha.dados.associado || "Sem nome"}
                  <span className="font-normal text-gray-600 tabular-nums">
                    {" · "}
                    {cnpjParaMostrar(linha.dados.cnpj)}
                  </span>
                </p>
                <ul className="text-apoio mt-1 space-y-0.5 text-gray-700">
                  {linha.motivos.map((motivo) => (
                    <li key={`${motivo.codigo}-${motivo.mensagem}`}>
                      {motivo.mensagem}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Button variant="secondary" onClick={aoRecomecar}>
        <RotateCcw aria-hidden="true" className="size-5" />
        Importar outra planilha
      </Button>
    </div>
  );
}
