import type { ReactNode } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";

import { Logo } from "@/components/marca/Logo";
import { Aviso } from "@/components/ui/Aviso";
import { buttonStyles } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { SectionTitle } from "@/components/ui/SectionTitle";
import { VoltarLink } from "@/components/ui/VoltarLink";
import type { EstadoDoFormulario } from "@/lib/cadastro/formularios";
import { MENSAGENS } from "@/lib/cadastro/mensagens";
import type {
  AssociadoCadastrado,
  ResumoDoAssociado,
} from "@/lib/cadastro/portas";

import { AvisoDeSessao } from "./AvisoDeSessao";
import { BuscaDeAssociados } from "./BuscaDeAssociados";
import { DesativarAssociado } from "./DesativarAssociado";
import { FormularioDeAssociado } from "./FormularioDeAssociado";
import { FormularioDeLoja } from "./FormularioDeLoja";
import { ListaDeAssociados } from "./ListaDeAssociados";
import { LojasDoAssociado } from "./LojasDoAssociado";
import { SeloDaPasta, SeloDaSituacao, SeloDoEmail } from "./SelosDoAssociado";

/**
 * A moldura das telas da equipe: barra petróleo sólida (é tela de trabalho) e
 * o conteúdo numa coluna. Uma coluna no celular; a lista vira tabela no `md`.
 */
export function MolduraDoAdmin({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="superficie-escura bg-petroleo-900 sticky top-0 z-30 border-b border-white/8 text-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-8">
          <Link
            href="/admin/associados"
            className="flex min-h-11 items-center gap-2.5"
          >
            <span className="flex shrink-0 rounded-full bg-white p-1">
              <Logo tamanho={36} />
            </span>
            <span className="text-corpo font-bold">Portal PDV</span>
            <span className="text-apoio hidden text-white/72 sm:inline">
              · Equipe
            </span>
          </Link>
          <Link
            href="/admin/entrar"
            className="text-apoio inline-flex min-h-11 items-center gap-2 rounded-full px-4 font-semibold text-white/72 transition-colors hover:bg-white/8 hover:text-white"
          >
            Entrada da equipe
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-8 sm:py-10">
        {children}
      </main>
    </div>
  );
}

/** Quando a página não pode mostrar os dados: sem sessão, fora do ar ou erro. */
export function PaginaComAviso({
  titulo,
  voltar,
  status,
  erro,
}: {
  titulo: string;
  voltar?: { href: string; rotulo: string };
  status: 401 | 404 | 500 | 503;
  erro: string;
}) {
  return (
    <MolduraDoAdmin>
      {voltar && <VoltarLink href={voltar.href}>{voltar.rotulo}</VoltarLink>}
      <PageHeader title={titulo} />
      <div className="mt-6">
        {status === 401 ? (
          <AvisoDeSessao />
        ) : (
          <Aviso tom={status === 503 ? "atencao" : "erro"}>{erro}</Aviso>
        )}
      </div>
    </MolduraDoAdmin>
  );
}

/** /admin/associados: a busca e a lista. */
export function PaginaDaLista({
  associados,
  busca = "",
}: {
  associados: ResumoDoAssociado[];
  busca?: string;
}) {
  return (
    <MolduraDoAdmin>
      <PageHeader
        title="Associados"
        description="Os associados e as lojas de cada um. O código de login vai para os e-mails cadastrados aqui."
        actions={
          <Link href="/admin/associados/novo" className={buttonStyles()}>
            <Plus aria-hidden="true" className="size-5" />
            Novo associado
          </Link>
        }
      />
      <div className="mt-6">
        <BuscaDeAssociados texto={busca} total={associados.length} />
      </div>
      <div className="mt-6">
        <ListaDeAssociados associados={associados} busca={busca} />
      </div>
    </MolduraDoAdmin>
  );
}

/** /admin/associados/novo: o associado e a primeira loja. */
export function PaginaDeNovoAssociado({
  estadoInicial,
}: {
  estadoInicial?: EstadoDoFormulario;
}) {
  return (
    <MolduraDoAdmin>
      <VoltarLink href="/admin/associados">Associados</VoltarLink>
      <PageHeader
        title="Novo associado"
        description="Cadastre o associado e a primeira loja. As outras lojas entram depois, na página dele."
      />
      <div className="mt-6">
        <FormularioDeAssociado modo="novo" estadoInicial={estadoInicial} />
      </div>
    </MolduraDoAdmin>
  );
}

/**
 * /admin/associados/[id]: os dados, as lojas e a situação. `editandoId` abre o
 * formulário de uma loja; `adicionandoLoja`, o de uma loja nova.
 */
export function PaginaDoAssociado({
  associado,
  editandoId,
  adicionandoLoja = false,
  estadoDaLoja,
  estadoDosDados,
}: {
  associado: AssociadoCadastrado;
  editandoId?: string;
  adicionandoLoja?: boolean;
  estadoDaLoja?: EstadoDoFormulario;
  estadoDosDados?: EstadoDoFormulario;
}) {
  const href = `/admin/associados/${associado.id}`;
  const quantas = associado.lojas.length;

  return (
    <MolduraDoAdmin>
      <VoltarLink href="/admin/associados">Associados</VoltarLink>
      <PageHeader
        title={associado.nome}
        description={`${quantas} ${quantas === 1 ? "loja" : "lojas"} cadastradas`}
      />
      <div className="mt-3 flex flex-wrap gap-2">
        <SeloDaSituacao ativo={associado.ativo} />
        <SeloDaPasta pastaLigada={associado.pastaLigada} />
        <SeloDoEmail emails={associado.emails} />
      </div>

      {!associado.ativo && (
        <Aviso tom="atencao" className="mt-6">
          Este associado está desativado. Ele não recebe mais códigos de login.
          Os dados continuam guardados, e dá para reativar abaixo.
        </Aviso>
      )}

      <section aria-labelledby="dados" className="mt-10">
        <SectionTitle id="dados" tamanho="secao" className="mb-4">
          Dados do associado
        </SectionTitle>
        <FormularioDeAssociado
          modo="editar"
          associadoId={associado.id}
          inicial={{ nome: associado.nome, emails: associado.emails }}
          estadoInicial={estadoDosDados}
        />
      </section>

      <section aria-labelledby="lojas" className="mt-10">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <SectionTitle id="lojas" tamanho="secao">
            Lojas
          </SectionTitle>
          {!adicionandoLoja && (
            <Link
              href={`${href}?novaLoja=1#nova-loja`}
              className={buttonStyles({ variant: "secondary" })}
            >
              <Plus aria-hidden="true" className="size-5" />
              Adicionar loja
            </Link>
          )}
        </div>
        <LojasDoAssociado
          associadoId={associado.id}
          lojas={associado.lojas}
          editandoId={editandoId}
          estadoInicial={estadoDaLoja}
        />
        {adicionandoLoja && (
          <div
            id="nova-loja"
            className="mt-6 scroll-mt-6 rounded-2xl border border-gray-200 bg-white p-4 sm:p-6"
          >
            <SectionTitle className="mb-4">Nova loja</SectionTitle>
            <FormularioDeLoja
              modo="adicionar"
              associadoId={associado.id}
              estadoInicial={estadoDaLoja}
            />
          </div>
        )}
      </section>

      <section aria-labelledby="acesso" className="mt-10">
        <SectionTitle id="acesso" tamanho="secao" className="mb-2">
          Acesso ao portal
        </SectionTitle>
        <p className="text-corpo mb-4 max-w-[72ch] text-gray-600">
          {associado.ativo
            ? "O associado entra com o CNPJ de uma das lojas e recebe o código nos e-mails cadastrados."
            : MENSAGENS.desativado}
        </p>
        <DesativarAssociado
          associadoId={associado.id}
          nome={associado.nome}
          ativo={associado.ativo}
        />
      </section>
    </MolduraDoAdmin>
  );
}
