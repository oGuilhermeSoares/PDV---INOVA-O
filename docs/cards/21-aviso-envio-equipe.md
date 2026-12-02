# Card #21: avisar a equipe quando o associado enviar fotos e vídeos

> Card: [#21](https://github.com/oGuilhermeSoares/PDV---INOVA-O/issues/21) · Depende de: #20 (envio pelo portal) e #9 (e-mail pelo Graph)

Quando o associado envia fotos e vídeos pelo portal, a equipe de PDV recebe **um aviso único para o envio inteiro**, com a loja, a seção, as quantidades, o horário e o link da pasta no SharePoint. A tela do associado no admin mostra os últimos envios e se a equipe foi avisada.

## O que já está pronto

| Peça                     | Arquivo                                                                                                       | O que faz                                                                                                                                                                                                                                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Portas do e-mail         | [`src/lib/email/portas.ts`](../../src/lib/email/portas.ts)                                                    | `EmailMontado` e `EnviadorDeEmail` (lança quando a entrega falha)                                                                                                                                                                                                                                                                  |
| Enviador de e-mail       | [`src/lib/email/dependencias.ts`](../../src/lib/email/dependencias.ts)                                        | `criarEnviadorDeEmail()` lança `EmailNaoConfigurado` (do próprio módulo de e-mail, que não importa de `@/lib/envios`) até o #9; `criarAvisoDoLote` a traduz em `DependenciasNaoConfiguradas`. A porta `EnviadorDeEmail` é **contrato a alinhar com o #9**. Não há "modo console": ele faria o aviso parecer enviado                |
| Modelo do aviso          | [`src/lib/email/modelos/aviso-envio-equipe.ts`](../../src/lib/email/modelos/aviso-envio-equipe.ts)            | Monta o e-mail em HTML e em texto simples. Recusa link que não seja https de `*.sharepoint.com`. Escapa o HTML. Até 20 nomes, depois "e mais N"                                                                                                                                                                                    |
| Layout do e-mail         | [`src/lib/email/modelos/layout.ts`](../../src/lib/email/modelos/layout.ts)                                    | Só usa as cores de `src/lib/cores.ts` (nenhum hex no código, e um teste confere o contraste)                                                                                                                                                                                                                                       |
| Resumo do lote           | [`src/lib/envios/resumo.ts`](../../src/lib/envios/resumo.ts)                                                  | Conta fotos, vídeos e outros (tipos aceitos do #20) e escreve "12 fotos e 1 vídeo"                                                                                                                                                                                                                                                 |
| Aviso do lote            | [`src/lib/envios/avisar-equipe.ts`](../../src/lib/envios/avisar-equipe.ts)                                    | `criarAvisoDoLoteComEmail`: o `AvisoDoLote` que o `fecharLote` do #20 chama                                                                                                                                                                                                                                                        |
| Histórico (porta)        | [`src/lib/envios/portas.ts`](../../src/lib/envios/portas.ts)                                                  | `HistoricoDeEnvios` e `ArquivoRecente`: só leitura, contrato para o #5                                                                                                                                                                                                                                                             |
| Lista dos últimos envios | [`src/lib/envios/ultimos-envios.ts`](../../src/lib/envios/ultimos-envios.ts)                                  | `agruparEnvios` (pura) e `listarUltimosEnvios`                                                                                                                                                                                                                                                                                     |
| Componente da lista      | [`src/components/envio/UltimosEnvios.tsx`](../../src/components/envio/UltimosEnvios.tsx)                      | Tabela no computador, cartões no celular. Guia em [UltimosEnvios](../design-system/componentes/UltimosEnvios.md)                                                                                                                                                                                                                   |
| Datas                    | [`src/lib/tempo.ts`](../../src/lib/tempo.ts) e [`src/lib/tempo-relativo.ts`](../../src/lib/tempo-relativo.ts) | `formatarDataEHora` ("26/11/2026 09:45", igual à do #7) em `tempo.ts`, idêntica à do #7 (byte a byte, para o merge resolver sozinho); `formatarTempoRelativo` ("há 2 horas", "ontem") em arquivo próprio. "Ontem" e "há N dias" contam dias de calendário em Brasília, não blocos de 24 h; depois de 30 dias de calendário, `null` |
| Prévia                   | `/previa/ultimos-envios` e `/previa/email-do-aviso` (e variações)                                             | A lista em cada estado e o e-mail, num iframe. Só em desenvolvimento                                                                                                                                                                                                                                                               |

## Como o #20 usa

O `fecharLote` (rota `.../fechar`) é quem avisa. O navegador manda cada arquivo (`iniciar` e `concluir`) e, no fim da rodada, chama `fechar` **uma vez** com os `envioIds`. O `fecharLote` reserva os arquivos (lease de 5 minutos), agrupa por seção, pede o `linkDaPasta` ao armazenamento e chama `deps.aviso.avisar(DadosDoAviso)`.

**O adaptador precisa lançar quando o e-mail falha.** O `fecharLote` entende "resolveu sem erro" como "a equipe foi avisada" e marca os arquivos como avisados. Por isso `criarAvisoDoLoteComEmail` relança o erro (depois de registrar a falha), e o `fecharLote`:

1. devolve a reserva dos arquivos;
2. responde `200` com `avisado: false` (os arquivos já estão no SharePoint e não são afetados);
3. deixa um novo `fechar` tentar de novo, e só então marca como avisado.

Passos do `avisar`: sem arquivos, resolve sem enviar; sem `EMAIL_CAIXA_SETOR` (ausente, vazia ou só espaços), lança `CaixaDoSetorAusente` e também registra a linha JSON, sem chamar o enviador; monta o modelo (que valida o link); envia; se algo falhar, escreve **uma** linha JSON no log e relança:

```json
{
  "evento": "email_falhou",
  "modelo": "aviso-envio-equipe",
  "destinatarios": ["pd***@farmaciasassociadas.com.br"],
  "erro": "NomeDoErro",
  "em": "2026-11-26T15:00:00.000Z"
}
```

O log não leva nome de arquivo, link, token nem a mensagem do erro (o Graph pode pôr URL nela).

`criarAvisoDoLote()`, em `src/lib/envios/dependencias.ts`, junta `criarEnviadorDeEmail()` com `env.EMAIL_CAIXA_SETOR`. Enquanto o #9 não existir, lança `DependenciasNaoConfiguradas` e as rotas respondem 503.

## Lista dos últimos envios

A tela do associado no admin chama `listarUltimosEnvios` e passa o resultado ao `UltimosEnvios`:

```ts
const envios = await listarUltimosEnvios(historico, associado.id, {
  nomesDasLojas: { [loja.id]: loja.nome }, // as lojas do associado
}); // 10 por padrão, no máximo 50
```

```tsx
<UltimosEnvios envios={envios} />
```

Cada item: `quando` (`26/11/2026 09:45`), `quandoRelativo` (`há 2 horas`, `null` depois de 30 dias), `enviadoEm` (ISO, para o `<time dateTime>`), `loja`, `secao`, `quantidades`, `tamanho` e `aviso` (`"avisado"` mostra "Equipe avisada"; `"pendente"` mostra "Aviso pendente").

**Limitação: ainda não existe `loteId`.** O #20 grava um registro por arquivo e não diz a que lote ele pertence. Por isso `agruparEnvios` junta os arquivos da **mesma loja e da mesma seção** em que cada um chegou a até **10 minutos** do anterior. Dois envios seguidos da mesma seção, com menos de 10 minutos de intervalo, aparecem como um só; um envio muito longo (mais de 10 minutos sem nenhum arquivo terminar) aparece em dois. A janela encadeia (cada arquivo compara com o anterior). `ArquivoRecente` tem `loteId?` **opcional**: quando o #5/#22 o gravarem e o devolverem, a lista agrupa por ele; sem ele, vale a janela. O #20 **não** foi alterado para isso. Se o histórico devolve o máximo pedido, o grupo mais antigo (que pode estar cortado) é descartado. O selo é "Aviso pendente" se qualquer arquivo do grupo ainda não foi avisado.

Contrato para o #5: `HistoricoDeEnvios.listarRecentes(associadoId, limite)` devolve os arquivos do associado, **do mais recente para o mais antigo**, no máximo `limite` (a lista pede até 500).

A ligação em `/admin/associados/[id]` **não** está neste PR: ela depende do login da equipe (#6) e da tela do associado (#7). Este PR entrega o componente, a prévia e o contrato.

## Variáveis de ambiente

| Variável            | Para que serve                                                                                        | Exemplo                          |
| ------------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------- |
| `EMAIL_CAIXA_SETOR` | A caixa que **recebe** o aviso. É separada de `EMAIL_REMETENTE` (do #9, quem envia); pode ser a mesma | `pdv@farmaciasassociadas.com.br` |

Opcional no schema (`src/lib/env-schema.ts` e `.env.example`). Sem ela, o aviso falha, o envio responde `avisado: false` e tenta de novo no próximo `fechar`.

## Decisões a confirmar pelo Rodrigo

1. **E-mail** (escopo do card e do #9). Se a Camila preferir o Teams, a troca é só em `avisar-equipe.ts`; o resumo e o modelo continuam. Pergunta 3 da documentação, ainda aberta.
2. `EMAIL_CAIXA_SETOR` (destinatário) separada de `EMAIL_REMETENTE` (remetente, #9).
3. Sem `loteId` por enquanto: agrupamento por loja, seção e janela de 10 minutos (veja a limitação acima).
4. O selo da lista tem dois estados: "Equipe avisada" e "Aviso pendente". A falha fica coberta pelo log JSON e pela nova tentativa do #20.
5. Formato da data: o do #7 (`dd/mm/aaaa HH:mm`, horário de Brasília).
6. O e-mail usa só as cores de `src/lib/cores.ts`.
7. "Ontem" e "há N dias" por dia de calendário de Brasília.
8. `loteId` opcional em `ArquivoRecente` (contrato para o #5/#22).
9. A prévia do e-mail fica em `/previa/email-do-aviso` (iframe), sem script novo.
10. Um aviso **por seção** quando o mesmo `fechar` tem "antes" e "depois" (comportamento do #20; o card pede um aviso para o envio inteiro). Veja os riscos.

## O que falta

| Item                                                                           | Depende de |
| ------------------------------------------------------------------------------ | ---------- |
| `criarEnviadorDeEmail`: enviar de verdade pelo Microsoft Graph                 | #9 (e #3)  |
| `HistoricoDeEnvios` real e o `loteId`                                          | #5 e #22   |
| Ligar o `UltimosEnvios` em `/admin/associados/[id]`                            | #6 e #7    |
| **Decisão:** e-mail ou canal do Teams; qual caixa recebe (`EMAIL_CAIXA_SETOR`) | Camila     |

## Riscos

- **Aviso em duplicidade:** se o e-mail sai mas `marcarAvisados` falha, a reserva vence em 5 minutos e um novo `fechar` pode reenviar. O #20 já aceita isso (duplicar custa menos do que perder o aviso).
- **Empilhamento no PR #28:** esta branch parte da do #20. Faça o merge na ordem #17, #20, #21 ; o #7 não depende dele, mas **há sobreposição em `src/lib/tempo.ts`**: a adição de `formatarDataEHora` (e do teste) é idêntica à do #7, então o merge resolve sozinho. Se o #20 mudar, rebase aqui.
- **Conflito previsto com o #9 em `src/lib/email`:** o #9 também cria arquivos ali (envio pelo Graph, textos). Resolva mantendo `portas.ts` com `EmailNaoConfigurado` até o #9 ligar o enviador real, e alinhe a porta `EnviadorDeEmail`.
- **Um aviso por seção, não por envio inteiro:** quando o mesmo `fechar` traz arquivos de "antes" e de "depois", o `fecharLote` do #20 manda um aviso para cada seção. O card pede um aviso para o envio inteiro; o critério "10 fotos, 1 aviso" (uma seção) é atendido. Mudar isso é no #20.
- **Mais de 50 arquivos numa rodada (#20):** `LIMITE_DE_IDS_POR_LOTE = 50` no `fecharLote`. O cliente (`src/lib/envio-cliente/enviar-arquivo.ts`, `IDS_POR_FECHAR = 50`) fecha em blocos de 50, então uma rodada maior não é recusada, mas gera **um aviso por bloco**. Pendência do #20 se a equipe quiser um só aviso.
- **Link do SharePoint:** o aviso aceita só https em `*.sharepoint.com` (um rótulo, ASCII), sem usuário, senha nem porta. Restringir ao tenant da empresa fica pendente, com o endereço no env do #3.
- **Agrupamento por janela:** veja a limitação do `loteId`.

## Critérios de aceite e testes

| Critério                                               | Estado                                     | Onde está testado                                                                               |
| ------------------------------------------------------ | ------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| 10 fotos geram 1 aviso                                 | Feito                                      | `avisar-equipe.test.ts` ("10 fotos geram 1 aviso")                                              |
| O aviso tem o link que abre a pasta certa              | Feito                                      | `avisar-equipe.test.ts` (seção certa) e `aviso-envio-equipe.test.ts` (link https do SharePoint) |
| Os envios aparecem na tela do associado no admin       | Componente, prévia e contrato; falta ligar | `ultimos-envios.test.ts`, `UltimosEnvios.test.tsx`                                              |
| Falha no aviso fica registrada e não afeta os arquivos | Feito                                      | `avisar-equipe.test.ts` (log JSON, `avisado: false`, registros intactos, nova tentativa)        |

## Como testar

```bash
npm run lint
npm run typecheck
npm test
npm run build   # precisa de DATABASE_URL e APP_URL (veja o .env.example)
```

Para ver a lista e o e-mail: `npm run dev` e abra `/previa/ultimos-envios` e `/previa/email-do-aviso`.
