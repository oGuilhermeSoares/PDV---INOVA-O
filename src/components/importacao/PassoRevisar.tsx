"use client";

import { useId, useState } from "react";
import { ArrowLeft, Check } from "lucide-react";

import { paraRegiaoDeAviso } from "@/components/importacao/aviso-da-tela";
import type { AvisoDaTela } from "@/components/importacao/tipos";
import { Aviso, RegiaoDeAviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { DialogoConfirmacao } from "@/components/ui/DialogoConfirmacao";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { StatusBadge, type GrupoStatus } from "@/components/ui/StatusBadge";
import { Table, TableCell, TableHead } from "@/components/ui/Table";
import { formatarCnpj } from "@/lib/cnpj";
import {
  ORDEM_DOS_MOTIVOS,
  ROTULO_DA_SITUACAO,
  ROTULO_DO_MOTIVO,
} from "@/lib/importacao/rotulos";
import type {
  LinhaDaPrevia,
  Previa,
  SituacaoDaLinha,
} from "@/lib/importacao/tipos";

const LINHAS_NA_PRIMEIRA_VEZ = 100;

const GRUPO_DA_SITUACAO: Record<SituacaoDaLinha, GrupoStatus> = {
  valida: "resolvido",
  "ja-existe": "cancelado",
  erro: "recusado",
};

const plural = (n: number, um: string, varios: string) =>
  `${n} ${n === 1 ? um : varios}`;

/** "11.222.333/0001-81" quando tem 14 caracteres; senão, o que veio. */
function cnpjParaMostrar(cnpj: string): string {
  return /^[0-9A-Z]{14}$/.test(cnpj) ? formatarCnpj(cnpj) : cnpj;
}

function Situacao({ linha }: { linha: LinhaDaPrevia }) {
  return (
    <StatusBadge grupo={GRUPO_DA_SITUACAO[linha.situacao]}>
      {ROTULO_DA_SITUACAO[linha.situacao]}
    </StatusBadge>
  );
}

function Motivos({ linha }: { linha: LinhaDaPrevia }) {
  if (linha.motivos.length === 0)
    return <span className="text-gray-500">—</span>;
  return (
    <ul className="space-y-1">
      {linha.motivos.map((motivo) => (
        <li key={`${motivo.codigo}-${motivo.mensagem}`}>{motivo.mensagem}</li>
      ))}
    </ul>
  );
}

function nomeDaPasta(linha: LinhaDaPrevia): string {
  return linha.dados.pastaNome ?? linha.dados.pasta;
}

/** No computador, uma tabela; no celular, um cartão por linha. */
function ListaDeLinhas({ linhas }: { linhas: LinhaDaPrevia[] }) {
  return (
    <>
      <div className="hidden overflow-x-auto rounded-2xl border border-gray-200 bg-white md:block">
        <Table>
          <thead>
            <tr>
              <TableHead>Linha</TableHead>
              <TableHead>Associado</TableHead>
              <TableHead>CNPJ</TableHead>
              <TableHead>Pasta</TableHead>
              <TableHead>Situação</TableHead>
              <TableHead>Motivos</TableHead>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {linhas.map((linha) => (
              <tr key={linha.numero} className="align-top">
                <TableCell className="tabular-nums">{linha.numero}</TableCell>
                <TableCell className="wrap-break-word">
                  {linha.dados.associado || "—"}
                </TableCell>
                <TableCell className="whitespace-nowrap tabular-nums">
                  {cnpjParaMostrar(linha.dados.cnpj)}
                </TableCell>
                <TableCell className="wrap-break-word">
                  {nomeDaPasta(linha) || "—"}
                </TableCell>
                <TableCell>
                  <Situacao linha={linha} />
                </TableCell>
                <TableCell>
                  <Motivos linha={linha} />
                </TableCell>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>

      <ul className="space-y-3 md:hidden">
        {linhas.map((linha) => (
          <li
            key={linha.numero}
            className="text-corpo rounded-2xl border border-gray-200 bg-white p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <p className="font-semibold wrap-break-word text-gray-900">
                <span className="tabular-nums">Linha {linha.numero}</span>
                {" · "}
                {linha.dados.associado || "Sem nome"}
              </p>
              <Situacao linha={linha} />
            </div>
            <p className="text-apoio mt-1 text-gray-600 tabular-nums">
              {cnpjParaMostrar(linha.dados.cnpj)}
            </p>
            <p className="text-apoio mt-1 wrap-break-word text-gray-600">
              Pasta: {nomeDaPasta(linha) || "—"}
            </p>
            {linha.motivos.length > 0 && (
              <div className="text-apoio mt-2 text-gray-900">
                <Motivos linha={linha} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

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

/** O passo 2: a prévia, com o que será gravado e o que deu erro. */
export function PassoRevisar({
  previa,
  nomeDoArquivo,
  pendente,
  aviso,
  aoConfirmar,
  aoCancelar,
}: {
  previa: Previa;
  nomeDoArquivo: string;
  pendente: boolean;
  aviso: AvisoDaTela | null;
  aoConfirmar: () => void;
  aoCancelar: () => void;
}) {
  const idDoFiltro = useId();
  const [soErros, setSoErros] = useState(false);
  const [mostrarTodas, setMostrarTodas] = useState(false);
  const [confirmando, setConfirmando] = useState(false);

  const { resumo } = previa;
  const aGravar = resumo.validas + resumo.jaExistem;
  const visiveis = soErros
    ? previa.linhas.filter((linha) => linha.situacao === "erro")
    : previa.linhas;
  const mostradas = mostrarTodas
    ? visiveis
    : visiveis.slice(0, LINHAS_NA_PRIMEIRA_VEZ);
  const motivos = ORDEM_DOS_MOTIVOS.filter(
    (codigo) => (resumo.porMotivo[codigo] ?? 0) > 0,
  );

  return (
    <div className="space-y-6">
      <Card padding="lg">
        <SectionTitle as="h2" tamanho="secao">
          Revisar antes de gravar
        </SectionTitle>
        <p className="text-corpo mt-2 wrap-break-word text-gray-600">
          Planilha{" "}
          <span className="font-semibold text-gray-900">{nomeDoArquivo}</span>.
          Nada foi gravado ainda.
        </p>

        <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Numero rotulo="Válidas" valor={resumo.validas} />
          <Numero rotulo="Já existem" valor={resumo.jaExistem} />
          <Numero rotulo="Com erro" valor={resumo.comErro} />
          <Numero rotulo="Associados" valor={resumo.associados} />
        </dl>

        {motivos.length > 0 && (
          <div className="mt-5">
            <SectionTitle as="h3">Erros por tipo</SectionTitle>
            <ul className="text-corpo mt-2 space-y-1 text-gray-700">
              {motivos.map((codigo) => (
                <li key={codigo}>
                  <span className="font-semibold text-gray-900 tabular-nums">
                    {resumo.porMotivo[codigo]}
                  </span>{" "}
                  {ROTULO_DO_MOTIVO[codigo]}
                </li>
              ))}
            </ul>
          </div>
        )}

        {previa.avisos.length > 0 && (
          <div className="mt-5 space-y-2">
            {previa.avisos.map((texto) => (
              <Aviso key={texto} tom="info">
                {texto}
              </Aviso>
            ))}
          </div>
        )}
      </Card>

      {previa.associados.length > 0 && (
        <Card padding="lg">
          <SectionTitle as="h3">Associados e lojas</SectionTitle>
          <p className="text-apoio mt-1 text-gray-600">
            Confira o agrupamento: as lojas com o mesmo nome de associado ficam
            juntas.
          </p>
          <ul className="text-corpo mt-3 divide-y divide-gray-200">
            {previa.associados.map((grupo) => (
              <li
                key={grupo.nome}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2"
              >
                <span className="font-semibold wrap-break-word text-gray-900">
                  {grupo.nome}
                  {grupo.existente && (
                    <span className="font-normal text-gray-600">
                      {" "}
                      (já cadastrado)
                    </span>
                  )}
                </span>
                <span className="text-apoio text-gray-600">
                  {plural(grupo.linhas.length, "loja", "lojas")} · linhas{" "}
                  {grupo.linhas.join(", ")}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <section aria-labelledby={`${idDoFiltro}-linhas`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionTitle as="h3" id={`${idDoFiltro}-linhas`}>
            Linhas da planilha
          </SectionTitle>
          {resumo.comErro > 0 && (
            <label
              htmlFor={idDoFiltro}
              className="text-corpo flex min-h-11 items-center gap-2 text-gray-900"
            >
              <input
                id={idDoFiltro}
                type="checkbox"
                checked={soErros}
                onChange={(evento) => setSoErros(evento.currentTarget.checked)}
                className="accent-primary-strong size-5"
              />
              Mostrar só as linhas com erro
            </label>
          )}
        </div>
        <div className="mt-3">
          <ListaDeLinhas linhas={mostradas} />
        </div>
        {mostradas.length < visiveis.length && (
          <div className="mt-3 text-center">
            <Button variant="secondary" onClick={() => setMostrarTodas(true)}>
              Mostrar as outras {visiveis.length - mostradas.length} linhas
            </Button>
          </div>
        )}
      </section>

      <RegiaoDeAviso aviso={paraRegiaoDeAviso(aviso)} />

      {aGravar === 0 ? (
        <div className="space-y-3">
          <Aviso tom="erro">
            Nenhuma linha pode ser gravada. Corrija a planilha e envie de novo.
          </Aviso>
          <Button variant="secondary" onClick={aoCancelar}>
            <ArrowLeft aria-hidden="true" className="size-5" />
            Voltar e escolher outra planilha
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          {resumo.comErro > 0 && (
            <Aviso tom="atencao">
              {plural(
                resumo.comErro,
                "linha com erro não será",
                "linhas com erro não serão",
              )}{" "}
              gravada{resumo.comErro === 1 ? "" : "s"}. Corrija a planilha e
              envie de novo, ou confirme só as demais.
            </Aviso>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button
              pending={pendente}
              iconeFinal={Check}
              onClick={() => setConfirmando(true)}
            >
              {pendente
                ? "Importando…"
                : `Confirmar importação de ${plural(aGravar, "linha", "linhas")}`}
            </Button>
            <Button variant="ghost" disabled={pendente} onClick={aoCancelar}>
              Cancelar
            </Button>
          </div>
        </div>
      )}

      {aGravar > 0 && (
        <DialogoConfirmacao
          aberto={confirmando}
          aoFechar={() => setConfirmando(false)}
          titulo={`Importar ${plural(aGravar, "linha", "linhas")}?`}
          descricao={`${plural(resumo.validas, "linha nova será gravada", "linhas novas serão gravadas")}${resumo.jaExistem > 0 ? `; ${plural(resumo.jaExistem, "já existe e não será duplicada", "já existem e não serão duplicadas")}` : ""}. ${resumo.comErro > 0 ? `${plural(resumo.comErro, "linha com erro fica", "linhas com erro ficam")} de fora. ` : ""}Depois de gravar, não dá para desfazer pela importação.`}
        >
          <Button
            variant="secondary"
            autoFocus
            onClick={() => setConfirmando(false)}
          >
            Voltar para a prévia
          </Button>
          <Button
            onClick={() => {
              setConfirmando(false);
              aoConfirmar();
            }}
          >
            Importar
          </Button>
        </DialogoConfirmacao>
      )}
    </div>
  );
}
