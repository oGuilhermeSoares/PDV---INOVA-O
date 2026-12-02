# UltimosEnvios

A lista dos últimos envios de fotos e vídeos de um associado, para a tela dele no admin (card #21). Fica em [`src/components/envio/UltimosEnvios.tsx`](../../../src/components/envio/UltimosEnvios.tsx). Só desenha: [`listarUltimosEnvios`](../../../src/lib/envios/ultimos-envios.ts) entrega os itens prontos.

**Quando usar:** na tela do associado no admin, depois do cadastro. Não é para a tela do associado (ele vê os arquivos na tela da loja).

```tsx
<UltimosEnvios envios={envios} /> // `titulo` muda o título; `indisponivel` mostra o erro
```

Componente de servidor, sem estado. Por dentro: um [Card](Card.md), um [SectionTitle](SectionTitle.md) com o ícone `Images`, e a lista.

- **Computador (a partir de `md`):** [Table](Table.md) com Quando, Seção, Arquivos e Aviso. A coluna Loja só aparece quando os envios são de mais de uma loja.
- **Celular:** uma lista de cartões, com a quantidade em destaque e o selo embaixo.
- **Quando:** `<time dateTime>` com a data no horário de Brasília e, embaixo, o tempo relativo ("há 2 horas"), que some depois de 30 dias.
- **Selo do aviso:** [StatusBadge](StatusBadge.md). "Equipe avisada" é `resolvido`; "Aviso pendente" é `aguardando`. A situação se lê pelo texto e pelo ícone, sem depender da cor.
- **Sem envios:** [EmptyState](EmptyState.md) "Nenhum envio ainda".
- **`indisponivel`:** um [Aviso](Aviso.md) de erro, em vez do estado vazio, para não dizer que não há envios quando não deu para ler.

Só usa tokens de cor. A prévia está em `/previa/ultimos-envios` (e `-duas-lojas`, `-uma-foto`, `-vazio`, `-indisponivel`).
