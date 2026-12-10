import type { ReactNode } from "react";

import {
  PaginaComAviso,
  PaginaDaLista,
  PaginaDeNovoAssociado,
  PaginaDoAssociado,
} from "@/components/associados/Paginas";
import { MENSAGENS } from "@/lib/cadastro/mensagens";

import {
  ASSOCIADOS_DE_EXEMPLO,
  ASSOCIADO_DESATIVADO,
  ASSOCIADO_JUMAUTI,
} from "./dados-de-exemplo";

type ItemDoAdmin = { titulo: string; grupo: "Admin"; tela: ReactNode };

const NOVO_COM_DADOS = {
  nome: "Rede Jumauti",
  emails: "dono@jumauti.com.br",
  razaoSocial: "Drogaria Jumauti Ltda",
  nomeFantasia: "Drogaria Jumauti",
  cidade: "Caxias do Sul",
};

/** Cadastro de associados e lojas (card #7), em cada estado. */
export const TELAS_DO_ADMIN: Record<string, ItemDoAdmin> = {
  "admin-associados": {
    titulo: "Associados, lista (completo, sem pasta, sem e-mail, desativado)",
    grupo: "Admin",
    tela: <PaginaDaLista associados={ASSOCIADOS_DE_EXEMPLO} />,
  },
  "admin-associados-vazia": {
    titulo: "Associados, nenhum cadastrado",
    grupo: "Admin",
    tela: <PaginaDaLista associados={[]} />,
  },
  "admin-associados-sem-resultado": {
    titulo: "Associados, busca sem resultado",
    grupo: "Admin",
    tela: <PaginaDaLista associados={[]} busca="zzz" />,
  },
  "admin-associados-indisponivel": {
    titulo: "Associados, cadastro ainda não disponível",
    grupo: "Admin",
    tela: (
      <PaginaComAviso
        titulo="Associados"
        status={503}
        erro={MENSAGENS.naoDisponivel}
      />
    ),
  },
  "admin-associados-novo": {
    titulo: "Novo associado",
    grupo: "Admin",
    tela: <PaginaDeNovoAssociado />,
  },
  "admin-associados-novo-cnpj-invalido": {
    titulo: "Novo associado, CNPJ inválido",
    grupo: "Admin",
    tela: (
      <PaginaDeNovoAssociado
        estadoInicial={{
          erros: {
            cnpj: "Este CNPJ não confere. Confira os números e digite de novo.",
          },
          valores: { ...NOVO_COM_DADOS, cnpj: "11.222.333/0001-82" },
        }}
      />
    ),
  },
  "admin-associados-novo-cnpj-duplicado": {
    titulo: "Novo associado, CNPJ já cadastrado",
    grupo: "Admin",
    tela: (
      <PaginaDeNovoAssociado
        estadoInicial={{
          erros: {
            cnpj: 'O CNPJ 11.222.333/0001-81 já está cadastrado na loja "Drogaria Jumauti Ltda" do associado "Rede Jumauti".',
          },
          valores: {
            ...NOVO_COM_DADOS,
            nome: "Outra Rede",
            cnpj: "11.222.333/0001-81",
          },
        }}
      />
    ),
  },
  "admin-associado": {
    titulo: "Associado com Drogaria Jumauti e Farmácia Geral",
    grupo: "Admin",
    tela: <PaginaDoAssociado associado={ASSOCIADO_JUMAUTI} />,
  },
  "admin-associado-editando-loja": {
    titulo: "Associado, editando uma loja",
    grupo: "Admin",
    tela: (
      <PaginaDoAssociado
        associado={ASSOCIADO_JUMAUTI}
        editandoId="loja-farmacia-geral"
      />
    ),
  },
  "admin-associado-nova-loja": {
    titulo: "Associado, adicionando uma loja (CNPJ já usado)",
    grupo: "Admin",
    tela: (
      <PaginaDoAssociado
        associado={ASSOCIADO_JUMAUTI}
        adicionandoLoja
        estadoDaLoja={{
          erros: {
            cnpj: 'O CNPJ 11.222.333/0001-81 já está cadastrado na loja "Drogaria Jumauti Ltda" do associado "Rede Jumauti".',
          },
          valores: {
            cnpj: "11.222.333/0001-81",
            razaoSocial: "Outra Drogaria Ltda",
          },
        }}
      />
    ),
  },
  "admin-associado-desativado": {
    titulo: "Associado desativado",
    grupo: "Admin",
    tela: <PaginaDoAssociado associado={ASSOCIADO_DESATIVADO} />,
  },
};
