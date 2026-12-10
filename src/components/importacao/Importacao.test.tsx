import { describe, expect, test } from "vitest";

import { ImportacaoDeAssociados } from "@/components/importacao/ImportacaoDeAssociados";
import { PassoConcluir } from "@/components/importacao/PassoConcluir";
import { PassoEnviar } from "@/components/importacao/PassoEnviar";
import { PassoRevisar } from "@/components/importacao/PassoRevisar";
import {
  CONCLUSAO_DE_EXEMPLO,
  PREVIA_DE_IMPORTACAO,
  PREVIA_SEM_ERROS,
  PREVIA_SO_COM_ERROS,
} from "@/app/previa/dados-de-importacao";
import { CAMINHO_DO_MODELO } from "@/lib/importacao/limites";
import { renderizar } from "@/testes/renderizar";

const SEM_ACOES = {
  previsualizar: async () => {
    throw new Error("não deveria ser chamada");
  },
  confirmar: async () => {
    throw new Error("não deveria ser chamada");
  },
};
const nada = () => {};

describe("a tela de importação", () => {
  test("mostra o passo a passo, com o passo atual marcado", () => {
    const html = renderizar(<ImportacaoDeAssociados acoes={SEM_ACOES} />);
    expect(html).toContain("Etapas da importação. Atual: Enviar planilha");
    expect(html).toContain("Revisar");
    expect(html).toContain("Concluir");
  });
});

describe("passo 1: enviar", () => {
  const html = renderizar(
    <PassoEnviar pendente={false} erro={null} aoEnviar={nada} />,
  );

  test("tem o campo de arquivo só para .xlsx e .csv", () => {
    expect(html).toMatch(/<input[^>]*type="file"/);
    expect(html).toContain('accept=".xlsx,.csv,');
  });

  test("diz os limites e as colunas esperadas", () => {
    expect(html).toContain("800 KB");
    expect(html).toContain("1000 linhas");
    expect(html).toContain("Pasta no SharePoint");
  });

  test("oferece o modelo para baixar", () => {
    expect(html).toMatch(
      new RegExp(`<a[^>]*href="${CAMINHO_DO_MODELO}"[^>]*download`),
    );
    expect(html).toContain("Baixar modelo");
  });

  test("o botão vira 'Lendo a planilha…' enquanto trabalha", () => {
    const lendo = renderizar(
      <PassoEnviar pendente erro={null} aoEnviar={nada} />,
    );
    expect(lendo).toContain("Lendo a planilha…");
    expect(lendo).toContain('aria-busy="true"');
  });

  test("mostra o erro de um aviso que volta do servidor", () => {
    const comErro = renderizar(
      <PassoEnviar
        pendente={false}
        erro={{ tom: "erro", texto: "Faltam colunas na linha 1: CNPJ." }}
        aoEnviar={nada}
      />,
    );
    expect(comErro).toContain("Faltam colunas na linha 1: CNPJ.");
    expect(comErro).toContain("data-regiao-de-aviso");
  });
});

describe("sessão que acabou", () => {
  test("o aviso leva um link para entrar de novo", () => {
    const html = renderizar(
      <PassoEnviar
        pendente={false}
        erro={{
          tom: "erro",
          texto: "Entre como equipe do PDV para importar associados.",
          precisaEntrar: true,
        }}
        aoEnviar={nada}
      />,
    );
    expect(html).toMatch(
      /<a[^>]*href="\/admin\/entrar"[^>]*>Entrar como equipe/,
    );
  });
});

describe("passo 2: revisar", () => {
  const html = renderizar(
    <PassoRevisar
      previa={PREVIA_DE_IMPORTACAO}
      nomeDoArquivo="associados.xlsx"
      pendente={false}
      aviso={null}
      aoConfirmar={nada}
      aoCancelar={nada}
    />,
  );

  test("resume as linhas: válidas, já existentes e com erro", () => {
    expect(html).toContain("associados.xlsx");
    expect(html).toMatch(/Válidas<\/dt>\s*<dd[^>]*>3</);
    expect(html).toMatch(/Já existem<\/dt>\s*<dd[^>]*>1</);
    expect(html).toMatch(/Com erro<\/dt>\s*<dd[^>]*>4</);
  });

  test("conta os erros por tipo, com o nome de cada um", () => {
    expect(html).toContain("CNPJ inválido");
    expect(html).toContain("CNPJ repetido na planilha");
    expect(html).toContain("Pasta não encontrada");
  });

  test("a tabela tem uma linha por linha da planilha, com CNPJ formatado e motivo", () => {
    expect(html).toContain("11.222.333/0001-81");
    expect(html).toContain("Os dígitos verificadores do CNPJ não conferem.");
    expect(html).toContain("Farmácia da Maria - Zona 7");
    expect(html).toContain("Será gravada");
    expect(html).toContain("Já existe");
    expect(html).toContain("Com erro");
  });

  test("mostra o agrupamento: associado e as linhas dele", () => {
    expect(html).toContain("Farmácia da Maria");
    expect(html).toMatch(/2 lojas/);
  });

  test("avisa das colunas ignoradas", () => {
    expect(html).toContain("A coluna &quot;Telefone&quot; foi ignorada.");
  });

  test("tem o filtro de só erros, a confirmação com a contagem e o cancelar", () => {
    expect(html).toContain("Mostrar só as linhas com erro");
    expect(html).toContain("Confirmar importação de 4 linhas");
    expect(html).toContain("Cancelar");
  });

  test("diz que as linhas com erro ficam de fora", () => {
    expect(html).toContain("4 linhas com erro não serão gravadas");
  });

  test("no singular, confirma 1 linha", () => {
    const uma = renderizar(
      <PassoRevisar
        previa={{
          ...PREVIA_SEM_ERROS,
          linhas: PREVIA_SEM_ERROS.linhas.slice(0, 1),
          resumo: { ...PREVIA_SEM_ERROS.resumo, validas: 1, total: 1 },
        }}
        nomeDoArquivo="a.csv"
        pendente={false}
        aviso={null}
        aoConfirmar={nada}
        aoCancelar={nada}
      />,
    );
    expect(uma).toContain("Confirmar importação de 1 linha<");
  });

  test("sem nenhuma linha para gravar, não oferece a confirmação", () => {
    const vazio = renderizar(
      <PassoRevisar
        previa={PREVIA_SO_COM_ERROS}
        nomeDoArquivo="a.csv"
        pendente={false}
        aviso={null}
        aoConfirmar={nada}
        aoCancelar={nada}
      />,
    );
    expect(vazio).not.toContain("Confirmar importação");
    expect(vazio).toContain("Nenhuma linha pode ser gravada");
    expect(vazio).toContain("Voltar e escolher outra planilha");
  });

  test("planilha sem erros não mostra o filtro de erros nem o aviso de linhas de fora", () => {
    const limpa = renderizar(
      <PassoRevisar
        previa={PREVIA_SEM_ERROS}
        nomeDoArquivo="a.csv"
        pendente={false}
        aviso={null}
        aoConfirmar={nada}
        aoCancelar={nada}
      />,
    );
    expect(limpa).not.toContain("Mostrar só as linhas com erro");
    expect(limpa).not.toContain("não serão gravadas");
    expect(limpa).toContain("Confirmar importação de 3 linhas");
  });

  test("o aviso do servidor aparece (a planilha mudou)", () => {
    const mudou = renderizar(
      <PassoRevisar
        previa={PREVIA_DE_IMPORTACAO}
        nomeDoArquivo="a.csv"
        pendente={false}
        aviso={{ tom: "atencao", texto: "A planilha ou o cadastro mudou." }}
        aoConfirmar={nada}
        aoCancelar={nada}
      />,
    );
    expect(mudou).toContain("A planilha ou o cadastro mudou.");
  });

  test("enquanto grava, os botões ficam travados", () => {
    const gravando = renderizar(
      <PassoRevisar
        previa={PREVIA_DE_IMPORTACAO}
        nomeDoArquivo="a.csv"
        pendente
        aviso={null}
        aoConfirmar={nada}
        aoCancelar={nada}
      />,
    );
    expect(gravando).toContain("Importando…");
    expect(gravando).toMatch(/<button[^>]*disabled[^>]*>[^<]*Cancelar/);
  });
});

describe("passo 3: concluir", () => {
  const html = renderizar(
    <PassoConcluir resposta={CONCLUSAO_DE_EXEMPLO} aoRecomecar={nada} />,
  );

  test("diz o que foi gravado", () => {
    expect(html).toContain("Importação concluída");
    expect(html).toMatch(/Associados criados<\/dt>\s*<dd[^>]*>2</);
    expect(html).toMatch(/Lojas criadas<\/dt>\s*<dd[^>]*>3</);
    expect(html).toMatch(/Pastas ligadas<\/dt>\s*<dd[^>]*>3</);
  });

  test("lista as linhas que ficaram de fora, com o motivo", () => {
    expect(html).toContain("4 linhas ficaram de fora");
    expect(html).toContain("Os dígitos verificadores do CNPJ não conferem.");
  });

  test("avisa das linhas que já existiam", () => {
    expect(html).toContain("1 linha já estava no cadastro");
  });

  test("oferece importar outra planilha", () => {
    expect(html).toContain("Importar outra planilha");
  });
});
