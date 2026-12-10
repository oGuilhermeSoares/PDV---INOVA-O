# ImportacaoDeAssociados

A tela em que a equipe cadastra vários associados e as lojas deles de uma vez, a partir de uma planilha `.xlsx` ou `.csv` (card #15). Os componentes ficam em [`src/components/importacao/`](../../../src/components/importacao/), a página em [`src/app/admin/importar/`](../../../src/app/admin/importar/), e as regras sem tela (leitura, validação, casamento de pastas e gravação) em [`src/lib/importacao/`](../../../src/lib/importacao/).

É tela de trabalho da área de admin: `PageHeader`, cartões e tabela do design system, sem a decoração dos painéis da marca.

## ImportacaoDeAssociados

```tsx
<ImportacaoDeAssociados
  acoes={{ previsualizar, confirmar }} // as Server Actions (ou as de mentira da prévia)
  estadoInicial={...} // só a prévia usa: abre direto num passo
/>
```

Um [Stepper](Stepper.md) com três passos ("Enviar planilha", "Revisar" e "Concluir") fica em cima, e o foco vai para o passo novo a cada troca. O arquivo escolhido fica no navegador; a confirmação o reenvia com a impressão da prévia.

Quem monta a tela na página é a `PaginaDeImportacao` (o `h1` "Importar associados" e a largura). Na prévia, o [`ImportacaoDaPrevia`](../../../src/app/previa/ImportacaoDaPrevia.tsx) troca as ações por versões de mentira, com dados de exemplo.

## Passo 1: enviar (`PassoEnviar`)

- Um campo de arquivo (`.xlsx` ou `.csv`) dentro de um [Field](Field.md), com a dica dos limites (800 KB e 1000 linhas) e das colunas.
- O arquivo é conferido no navegador (extensão e tamanho) com os mesmos limites do servidor, que confere de novo.
- "Ver prévia" (vira "Lendo a planilha…" enquanto trabalha) e o link "Baixar modelo", que leva ao `public/modelo-importacao-associados.csv`.
- O que o servidor recusar (planilha sem coluna, sessão que acabou, serviço fora do ar) volta numa `RegiaoDeAviso`, perto do botão.

## Passo 2: revisar (`PassoRevisar`)

De cima para baixo:

1. o resumo, em quatro números (válidas, já existem, com erro e associados) e a contagem dos erros por tipo, com o nome de cada um (por exemplo, "Pasta já ligada a outra loja" quando a pasta pertence a outra loja do cadastro);
2. os avisos que não impedem a importação, como "A coluna "Telefone" foi ignorada." ou "A planilha tem 2 abas; só a primeira foi lida: Lojas.";
3. o agrupamento "Associados e lojas", para conferir quem ficou com quantas lojas;
4. as linhas da planilha: uma tabela no computador e um cartão por linha no celular, com o número da linha, o associado, o CNPJ formatado, a pasta casada, a situação num [StatusBadge](StatusBadge.md) ("Será gravada", "Já existe" ou "Com erro") e o motivo de cada erro. O filtro "Mostrar só as linhas com erro" só aparece quando há erro, e a lista mostra 100 linhas de cada vez;
5. os botões "Confirmar importação de N linhas" e "Cancelar". O primeiro abre um [DialogoConfirmacao](DialogoConfirmacao.md), em que o foco começa em "Voltar para a prévia".

Sem nenhuma linha para gravar, a confirmação some, e o aviso diz "Nenhuma linha pode ser gravada", com o botão "Voltar e escolher outra planilha". Se a planilha ou o cadastro mudou desde a prévia, a tela mostra a prévia nova com um aviso, e nada foi gravado.

## Passo 3: concluir (`PassoConcluir`)

Os números do que foi criado (associados, lojas, pastas ligadas e e-mails), o aviso das linhas que já estavam no cadastro, a lista das linhas que ficaram de fora com o motivo, e o botão "Importar outra planilha".

## Acessibilidade

- Cada erro tem texto, e a situação tem forma própria no `StatusBadge`: nada depende só da cor.
- O erro do campo de arquivo tem `role="alert"`; o que volta do servidor usa `aria-live="polite"`.
- O filtro é um `checkbox` com rótulo, e os botões têm pelo menos 44 px de altura.

## Estados na prévia

`/previa/importar-enviar`, `importar-recusada`, `importar-previa`, `importar-previa-sem-erros`, `importar-previa-so-erros`, `importar-mudou` e `importar-concluido`.
