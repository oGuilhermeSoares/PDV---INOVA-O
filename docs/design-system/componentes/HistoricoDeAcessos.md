# HistoricoDeAcessos e UltimoAcesso

Os dois componentes do registro de acessos (card #16), para a área do setor. Ficam em [`src/components/acessos`](../../../src/components/acessos). Só desenham: [`carregarHistorico`](../../../src/lib/registro-de-acessos/historico.ts) e [`carregarUltimosAcessos`](../../../src/lib/registro-de-acessos/ultimos-acessos.ts) entregam os dados prontos.

**Quando usar:** na tela do associado no admin (`HistoricoDeAcessos`) e numa coluna da lista de associados (`UltimoAcesso`). Não é para a tela do associado: ele não vê o próprio histórico.

```tsx
<HistoricoDeAcessos itens={itens} /> // `titulo` muda o título; `indisponivel` mostra o erro
<UltimoAcesso valor={porAssociado[associado.id]} /> // dentro de uma célula da tabela
```

## HistoricoDeAcessos

Componente de servidor, sem estado. Por dentro: um [Card](Card.md), um [SectionTitle](SectionTitle.md) com o ícone `History`, e a lista.

- **Computador (a partir de `md`):** [Table](Table.md) com Quando, O que aconteceu e Arquivo, e um `caption` só para leitor de tela.
- **Celular:** uma lista de cartões, com o selo, a descrição ("Abriu foto.jpg") e a data.
- **Selo:** um [Badge](Badge.md) com ícone e texto, para a ação não depender só da cor: "Entrou" (`LogIn`, teal claro), "Abriu" (`Eye`, cinza) e "Baixou" (`Download`, laranja claro). No login, a descrição leva o CNPJ usado.
- **Quando:** `<time dateTime>` com a data no horário de Brasília e, embaixo, o tempo relativo ("há 2 horas"), que some depois de 30 dias.
- **Sem acessos:** [EmptyState](EmptyState.md) "Nenhum acesso ainda".
- **`indisponivel`:** um [Aviso](Aviso.md) de erro, em vez do estado vazio, para não dizer que não há acessos quando não deu para ler.

## UltimoAcesso

A célula da coluna "Último acesso". Mostra a data num `<time dateTime>` com o relativo embaixo; "Nunca acessou" quando não há registro; e um traço (com "Último acesso indisponível" para leitor de tela) quando `valor` é `undefined`, isto é, quando a leitura falhou. O último acesso é o mais recente entre entrar no portal e abrir ou baixar um arquivo.

Só usam tokens de cor. A prévia está em `/previa/historico-de-acessos` (e `-vazio`, `-indisponivel`) e `/previa/ultimo-acesso`.
