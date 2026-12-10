# Card #16: registro de acessos

> Card: [#16](https://github.com/oGuilhermeSoares/PDV---INOVA-O/issues/16) · Depende de: #12 (acesso protegido aos arquivos) · Empilhado no PR do #12

O portal registra **quando o associado entrou** e **que arquivo abriu ou baixou**. A equipe vê o "último acesso" de cada associado na lista e o histórico completo na tela dele, no admin. Os registros com mais de 12 meses são apagados por uma rota de cron.

Pergunta que o card responde: "o associado já abriu o relatório?".

## O que já está pronto

| Peça              | Arquivo                                                                                                                                                                                                                                     | O que faz                                                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Portas            | [`src/lib/registro-de-acessos/portas.ts`](../../src/lib/registro-de-acessos/portas.ts)                                                                                                                                                      | `GravadorDeAcessos`, `LeitorDeAcessos`, `LimpadorDeAcessos`: **contrato para o #5**                                                    |
| Fábricas          | [`dependencias.ts`](../../src/lib/registro-de-acessos/dependencias.ts)                                                                                                                                                                      | Lançam `DependenciasNaoConfiguradas` até o #5. Também lê `CRON_SECRET` e `REGISTRO_ACESSOS_MESES`                                      |
| Registrar         | [`registrar.ts`](../../src/lib/registro-de-acessos/registrar.ts)                                                                                                                                                                            | `registrarLogin` (o #10 chama) e `registrarArquivoAberto` (o #12 e o #17 chamam). Nunca lançam                                         |
| Dedupe            | [`dedupe.ts`](../../src/lib/registro-de-acessos/dedupe.ts)                                                                                                                                                                                  | Janela de 10 minutos                                                                                                                   |
| Último acesso     | [`ultimo-acesso.ts`](../../src/lib/registro-de-acessos/ultimo-acesso.ts) e [`ultimos-acessos.ts`](../../src/lib/registro-de-acessos/ultimos-acessos.ts)                                                                                     | `formatarUltimoAcesso` e `carregarUltimosAcessos` (uma chamada para a lista inteira)                                                   |
| Histórico         | [`historico.ts`](../../src/lib/registro-de-acessos/historico.ts)                                                                                                                                                                            | `montarHistorico` e `carregarHistorico`                                                                                                |
| Retenção          | [`retencao.ts`](../../src/lib/registro-de-acessos/retencao.ts), [`rota-de-limpeza.ts`](../../src/lib/registro-de-acessos/rota-de-limpeza.ts) e [`src/app/api/cron/limpar-acessos/route.ts`](../../src/app/api/cron/limpar-acessos/route.ts) | `dataDeCorte` (meses de calendário) e a rota `GET /api/cron/limpar-acessos`, protegida por `CRON_SECRET`                               |
| Componentes       | [`UltimoAcesso`](../../src/components/acessos/UltimoAcesso.tsx) e [`HistoricoDeAcessos`](../../src/components/acessos/HistoricoDeAcessos.tsx)                                                                                               | A célula da lista e o histórico da tela do associado. Guia em [HistoricoDeAcessos](../design-system/componentes/HistoricoDeAcessos.md) |
| Prévia            | `/previa/historico-de-acessos` (e `-vazio`, `-indisponivel`) e `/previa/ultimo-acesso`                                                                                                                                                      | Só em desenvolvimento                                                                                                                  |
| Dublê para testes | [`src/testes/registro-de-acessos-em-memoria.ts`](../../src/testes/registro-de-acessos-em-memoria.ts)                                                                                                                                        | Gravador, leitor e limpador em memória                                                                                                 |

## Como o #12 registra

As rotas `ver`, `baixar` e `miniatura` (`src/lib/acesso-a-arquivos/rotas.ts`) chamam `registrarArquivoAberto` **depois** de decidir que o acesso é permitido. `conferirAcessoAoItem` passou a devolver, no resultado "permitido", a `sessao` e o `nome` do arquivo.

O registro roda com `after` do `next/server` (doc: `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/after.md`; vale em route handler): a resposta sai primeiro, e a gravação termina depois, dentro da vida da função e com tempo limite de 3 segundos (`TEMPO_DO_REGISTRO_MS`). Assim, um banco lento ou fora do ar **nunca atrasa nem impede** o redirecionamento ou os bytes. `criarRotasDeArquivo` ganhou um terceiro parâmetro opcional, `{ gravador, agendar }`, para os testes trocarem as duas peças; os `route.ts` não mudaram.

### Regras

- **Só o associado.** O admin (setor) abrindo um arquivo não entra no histórico do associado.
- **Só o acesso permitido.** Negado (404), sem sessão (401/login), erro do Graph (502), link do Graph ausente ou inválido e erro de sessão não gravam nada. O registro vem depois de validar o link do Graph.
- **`ver` grava "abriu"; `baixar` grava "baixou".**
- **Miniatura:** só `tamanho=grande` conta como "abriu" (o visualizador do #11 usa essa para HEIC). `pequena`, `media`, sem `tamanho` e valor inválido não contam: são a vitrine da loja, não uma abertura.
- **Dedupe.** O `Range` **não** entra na regra: o 302 vai ao Graph, então quem manda `Range: bytes=1-` baixa o arquivo inteiro do mesmo jeito, e ignorar essa requisição deixaria um download sem registro. Só vale a janela do servidor: duas ações iguais do mesmo associado no mesmo item em até **10 minutos** viram uma (`existeArquivoDesde`). Ações diferentes (abriu e baixou) e associados diferentes não se anulam. Sob concorrência pode haver duplicidade; isso é aceito.
- **Sem IP e sem user-agent.** O registro guarda só associado, item, nome do arquivo, ação, loja (quando houver) e hora. O CNPJ do login é o que o associado digitou, só com os caracteres do CNPJ.
- **Logs sem dados.** Se a gravação falha, sai **uma** linha JSON `{"evento":"registro-de-acesso-falhou","tipo":"arquivo","erro":"NomeDoErro"}`. Nada de id, CNPJ, nome do arquivo, link do Graph ou mensagem do erro. Se o gravador ainda não estiver ligado (#5), a rota entrega o arquivo sem registrar e sem barulho.

## Contrato com os outros cards

### #5 (modelo de dados)

Implementar as três portas com o Prisma e trocar as fábricas de `dependencias.ts`. Sugestão: **duas tabelas** (o documento do projeto fala em `RegistroAcesso`; o #5 decide, mas duas tabelas deixam o índice certo para cada consulta). Sem `String[]`, sem `@db.*` (banco portável).

```prisma
model AcessoLogin {
  id          String   @id @default(cuid())
  associadoId String
  associado   Associado @relation(fields: [associadoId], references: [id], onDelete: Cascade)
  cnpjUsado   String
  em          DateTime @default(now())

  @@index([associadoId, em])
  @@index([em])
}

model AcessoArquivo {
  id          String   @id @default(cuid())
  associadoId String
  associado   Associado @relation(fields: [associadoId], references: [id], onDelete: Cascade)
  lojaId      String?
  itemId      String
  nome        String
  acao        String   // "abriu" | "baixou"
  em          DateTime @default(now())

  @@index([associadoId, em])
  @@index([associadoId, itemId, acao, em])
  @@index([em])
}
```

- `gravarLogin` e `gravarArquivo`: um `create`.
- `existeArquivoDesde`: existe linha com `associadoId`, `itemId`, `acao` e `em >= desde`? (o índice `[associadoId, itemId, acao, em]` serve a ela).
- `ultimoAcessoPorAssociado(ids)`: **uma** consulta agrupada para todos os ids, devolvendo o maior `em` entre as duas tabelas (`null` se nunca). Nada de uma consulta por linha da lista.
- `historico(associadoId, limite)`: junta as duas tabelas, do mais recente para o mais antigo, no máximo `limite`.
- `apagarAnterioresA(data)`: apaga `em < data` nas duas tabelas e devolve o total.
- **Gravação idempotente.** O dedupe (`existeArquivoDesde` e depois `gravarArquivo`) não é atômico: duas requisições simultâneas podem gravar duas linhas. O #5 deve tornar `gravarArquivo` idempotente: chave única de associado + item + ação + balde de 10 minutos (`em` arredondado para baixo), com `createMany({ skipDuplicates: true })` ou `upsert`.
- **Exclusão em cascata** ao excluir o associado (`onDelete: Cascade` nas duas tabelas).
- **Limite de tamanho na coluna `nome`** (por exemplo 255 caracteres): o nome vem do SharePoint e o portal o trunca ou recusa o excesso. O histórico já tira controles e caracteres bidi na hora de mostrar.

### #10 (login do associado)

Depois de um login que deu certo, chamar:

```ts
await registrarLogin(criarGravadorDeAcessos(), {
  associadoId,
  cnpjUsado: cnpjDoFormulario, // o que o associado digitou
});
```

Nunca lança, então não precisa de `try`. Um login que falhou **não** é registrado.

### #7 (admin: associados)

Este PR **não** mexe em `/admin/associados` (é do #7). Para ligar:

- **Lista:** `const { porAssociado, indisponivel } = await carregarUltimosAcessos(criarLeitorDeAcessos, ids)` com os ids da página (uma chamada só), e na célula `<UltimoAcesso valor={indisponivel ? undefined : porAssociado[associado.id]} />`. Sem registro mostra "Nunca acessou"; leitura indisponível mostra um traço.
- **Tela do associado, `/admin/associados/[id]`:** `const { itens, indisponivel } = await carregarHistorico(criarLeitorDeAcessos, associado.id, 50)` e `<HistoricoDeAcessos itens={itens} indisponivel={indisponivel} />`.

"Último acesso" é o mais **recente entre login e arquivo** (aberto ou baixado).

### #17 (baixar tudo em .zip)

**Pendência.** O zip do #17 não passa pelas rotas do #12, então hoje não gera registro. Ao entregar o zip, o #17 deve chamar `registrarArquivoAberto(gravador, { associadoId, itemId, nome, acao: "baixou" })` (um registro por zip, com o nome do zip ou da pasta). **Sem isso, a dor original ("o associado abriu o zip?") não fica resolvida.** Este PR não mexe no #17.

## Retenção (12 meses)

- `REGISTRO_ACESSOS_MESES` (opcional, inteiro de 1 a 60; sem valor, **12**).
- `GET /api/cron/limpar-acessos` apaga o que tem mais de N meses de calendário (`dataDeCorte`: 31/03 menos 1 mês é 28/02, ou 29/02 em ano bissexto) e responde `200 {"apagados": N}`.
- Protegida por `CRON_SECRET` (opcional no env, **mínimo de 32 caracteres, sem espaços**; gere com `openssl rand -hex 32`). O cron manda `Authorization: Bearer <CRON_SECRET>`, e o portal compara em tempo constante.
  - sem `CRON_SECRET` configurado: **503** (nunca fica aberta);
  - sem cabeçalho ou com segredo errado: **401**;
  - limpador ainda não ligado (#5): **503**;
  - falha ao apagar: **500**, com só o nome do erro no log.
- **Sem `vercel.json` neste PR**, porque a hospedagem (#2) ainda não foi decidida. Se for a Vercel, o agendamento semanal é:

  ```json
  {
    "crons": [{ "path": "/api/cron/limpar-acessos", "schedule": "0 6 * * 0" }]
  }
  ```

  A Vercel manda o `CRON_SECRET` sozinha no cabeçalho `Authorization`. Em outra hospedagem, qualquer agendador que faça um `GET` com esse cabeçalho serve.

## Antes de ligar em produção

O gravador de verdade (#5) só deve ser ligado em produção quando **o cron estiver agendado e o `CRON_SECRET` forte estiver configurado** (#2 e #13). Sem isso, a retenção de 12 meses fica só no papel, e o portal guardaria dados pessoais (CNPJ e nomes de arquivos acessados) por tempo indefinido, o que é um problema de LGPD.

**Proxy ou middleware de login.** Se o #10 ou o #2 criar um `src/proxy.ts` que exija login, `/api/cron/*` precisa ficar **fora do matcher**: o cron não tem sessão, e a rota já se protege sozinha com o `CRON_SECRET`. Se ficar dentro, a limpeza nunca roda.

## Variáveis de ambiente

| Variável                 | Para que serve                  | Valor                              |
| ------------------------ | ------------------------------- | ---------------------------------- |
| `REGISTRO_ACESSOS_MESES` | Quantos meses o registro guarda | 1 a 60; sem valor, 12              |
| `CRON_SECRET`            | Segredo da rota de limpeza      | 32 caracteres ou mais, sem espaços |

As duas são opcionais no schema (`src/lib/env-schema.ts` e `.env.example`).

## Decisões fechadas pelo Rodrigo

1. "Último acesso" é o mais recente entre login e arquivo (aberto ou baixado).
2. A limpeza dos 12 meses é uma rota protegida por `CRON_SECRET`, já neste PR, sem `vercel.json`.
3. O zip do #17 **não** é mexido aqui: fica como contrato (veja acima).

## Decisões a confirmar pelo Rodrigo

1. A miniatura `grande` conta como "abriu"; `pequena` e `media` não.
2. Dedupe só pela janela de 10 minutos por associado, item e ação, sem olhar o `Range` (qualquer `Range` grava, porque o 302 entrega o arquivo inteiro). Duplicidade sob concorrência é aceita.
3. Não guardar IP nem user-agent.
4. Prazo padrão de 12 meses, configurável de 1 a 60 em `REGISTRO_ACESSOS_MESES`.
5. O associado **não** vê o próprio histórico (só o admin).
6. Duas tabelas sugeridas para o #5 (`AcessoLogin` e `AcessoArquivo`) em vez de uma `RegistroAcesso`.
7. O CNPJ do login é guardado normalizado: maiúsculas, sem pontuação e **com as letras preservadas** (o CNPJ alfanumérico da Receita), e não "só dígitos".
8. O nome do arquivo no histórico perde controles e caracteres bidi (um nome como "fatura" + U+202E + "fdp.exe" não pode aparecer como "faturaexe.pdf"), e a tela o mostra num `<bdi>`.
9. A gravação depois da resposta tem tempo limite de 3 segundos (`TEMPO_DO_REGISTRO_MS`); passou disso, o acesso se perde e o log traz só `TempoEsgotado`.

## O que falta

| Item                                                                    | Depende de |
| ----------------------------------------------------------------------- | ---------- |
| Gravador, leitor e limpador de verdade (Prisma)                         | #5         |
| `registrarLogin` depois do login do associado                           | #10        |
| Ligar `UltimoAcesso` e `HistoricoDeAcessos` em `/admin/associados`      | #6 e #7    |
| Registrar o zip como "baixou"                                           | #17        |
| Agendar o cron (`vercel.json` ou outro agendador) e preencher o segredo | #2 e #13   |

## Riscos

- **Sem o #17, o zip não aparece** no histórico (veja acima).
- **Duplicidade sob concorrência:** duas requisições simultâneas podem passar pela checagem de dedupe e gravar duas linhas. Aceito.
- **`ver` e `baixar` fazem o mesmo 302** (TODO do #12): o registro distingue as duas pela rota, não pelo que o navegador fez com o arquivo.
- **Registro depois da resposta:** se a função for encerrada antes de a gravação terminar, o acesso se perde. É o preço de nunca atrasar a entrega.
- **Ordem do merge:** #12, depois #16, depois ligar no #7. O #16 muda `rotas.ts` e `conferir-acesso.ts` do #12; se o #12 mudar, rebase aqui. `src/lib/tempo.ts` e `tempo-relativo.ts` são idênticos aos do #7 e do #21 (byte a byte), então o merge resolve sozinho.

## Critérios de aceite e testes

| Critério                                                                 | Estado                                              | Onde está testado                                                                                  |
| ------------------------------------------------------------------------ | --------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| O associado abre um arquivo e o acesso aparece no histórico              | Feito (com o dublê; falta o banco, #5)              | `rotas-registram.test.ts` ("/ver grava 'abriu' ... e aparece no histórico"), `historico.test.ts`   |
| A lista mostra o último acesso de cada associado, sem consulta por linha | Feito como contrato e componente; falta ligar       | `ultimos-acessos.test.ts` ("uma só chamada para vários associados"), `HistoricoDeAcessos.test.tsx` |
| Registros com mais de 12 meses são apagados                              | Feito (rota e regra); falta o banco e o agendamento | `retencao.test.ts`, `rota-de-limpeza.test.ts`                                                      |
| O registro não atrasa nem derruba a entrega                              | Feito                                               | `rotas-registram.test.ts` ("o registro nunca atrapalha a entrega")                                 |
| Negado, sem sessão, 502 e admin não registram                            | Feito                                               | `rotas-registram.test.ts` ("não registra")                                                         |

## Como testar

```bash
npm run lint
npm run typecheck
npm test
npm run build   # precisa de DATABASE_URL e APP_URL (veja o .env.example)
```

Para ver os componentes: `npm run dev` e abra `/previa/historico-de-acessos` e `/previa/ultimo-acesso`.
