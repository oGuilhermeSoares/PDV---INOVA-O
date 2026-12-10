# Portal PDV · Farmácias Associadas

Site para o associado acompanhar a assessoria de PDV da sua loja. No portal ele vê os relatórios, o estudo de mercado, as fotos e os vídeos, e **envia novas fotos e vídeos** direto para a equipe, sem passar pelo WhatsApp.

A equipe do setor **SELL OUT E OPERAÇÕES DE PDV** continua trabalhando no SharePoint como hoje. O portal mostra ao associado as pastas da loja dele e grava nelas o que ele envia.

**Situação:** em desenvolvimento. A base do projeto está pronta (card [#1](https://github.com/oGuilhermeSoares/PDV---INOVA-O/issues/1)), e as telas chegam nos próximos cards.

## Onde está cada coisa

|                                  |                                                                                                                              |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Documentação completa do projeto | [docs/documentacao-do-projeto.md](docs/documentacao-do-projeto.md)                                                           |
| Quadro de tarefas                | [PDV - INOVAÇÃO](https://github.com/users/oGuilhermeSoares/projects/3)                                                       |
| Design inicial (13/11/2026)      | [docs/superpowers/specs/2026-11-13-portal-fotos-pdv-design.md](docs/superpowers/specs/2026-11-13-portal-fotos-pdv-design.md) |
| Design system                    | [docs/design-system/README.md](docs/design-system/README.md)                                                                 |

## Em resumo

| Hoje                                                                           | Com o portal                                                              |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| O associado manda fotos e vídeos pelo WhatsApp, e a equipe salva no SharePoint | O associado envia pelo portal, e os arquivos caem direto na pasta da loja |
| A equipe manda o relatório e o estudo de mercado por e-mail                    | O associado vê tudo no portal, e o e-mail leva só o aviso com o link      |

## Equipe

- **Setor de PDV** (Camila Couto): dona do processo e usuária da área de admin
- **Guilherme Soares** e **William**: desenvolvimento

## Tecnologia

Next.js 16, React 19, Prisma 7, Auth.js v5 (Microsoft Entra ID), Tailwind v4 e Microsoft Graph, para o SharePoint e os e-mails. A hospedagem ainda está em decisão no card [#2](https://github.com/oGuilhermeSoares/PDV---INOVA-O/issues/2).

## Design system

As telas seguem o [guia do design system](docs/design-system/README.md): a marca da Farmácias Associadas, painéis petróleo e títulos em Barlow, com o texto em Atkinson Hyperlegible Next. Os componentes ficam em `src/components/ui`.

A entrada do associado (`/entrar`) é uma página de apresentação, no estilo do [clinia.io](https://clinia.io/). O login fica no primeiro bloco; abaixo vêm a prévia da tela da loja, o que tem no portal, como funciona e as perguntas frequentes.

Depois de entrar, o associado vê a tela da loja (`src/components/loja`): os relatórios, o estudo de mercado e as fotos e vídeos de antes e depois. Ela é tela de trabalho e segue o design system do portal; o estilo do clinia fica só na entrada.

Cada arquivo da tela abre por uma rota do portal (card [#12](https://github.com/oGuilhermeSoares/PDV---INOVA-O/issues/12)): `/arquivos/[itemId]/ver`, `/baixar` e `/miniatura`. A rota confere a sessão e se o arquivo está numa pasta ligada ao associado (fora de "Interno"), e só então redireciona ao link do SharePoint ou repassa a miniatura. Arquivo de outro associado dá 404, igual a um que não existe, e o link do SharePoint nunca vai para a página. O setor usa as mesmas rotas. A lógica fica em `src/lib/acesso-a-arquivos`; as rotas respondem 503 até os cards #4, #5/#8 e #6/#10 ligarem as portas. Detalhes em [docs/cards/12-acesso-protegido-arquivos.md](docs/cards/12-acesso-protegido-arquivos.md).

A tela é alimentada pelo card [#11](https://github.com/oGuilhermeSoares/PDV---INOVA-O/issues/11): `/loja` leva à primeira loja do associado e `/loja/[lojaId]` mostra as seções lidas do SharePoint. O associado vem só da sessão, e uma loja que não é dele dá 404, igual a uma que não existe. Sem os cards #4, #5/#8 e #6/#10, a página diz que a área ainda não está disponível. A lógica fica em `src/lib/area-do-associado`; detalhes em [docs/cards/11-area-do-associado.md](docs/cards/11-area-do-associado.md).

O botão "Enviar fotos e vídeos" leva à tela de envio (`src/components/envio`). Nela o associado escolhe a loja e se o material é de antes ou de depois, escolhe os arquivos e acompanha uma barra por arquivo. O envio de verdade (card [#20](https://github.com/oGuilhermeSoares/PDV---INOVA-O/issues/20)) já está escrito: o navegador manda o arquivo em partes direto ao SharePoint, pela sessão de envio do Graph, e o portal confere tudo no servidor (`src/lib/envios`, `src/lib/envio-cliente`). O aviso único à equipe (card [#21](https://github.com/oGuilhermeSoares/PDV---INOVA-O/issues/21)) também está escrito: um e-mail por lote, com o link da pasta, e a lista "Últimos envios" da tela do associado no admin (`src/components/envio/UltimosEnvios.tsx`, ainda sem ligar à página). Ele só funciona quando os cards #3, #4, #5, #9 e #10 ligarem as portas, e as variáveis `ENVIO_SEGREDO` e `EMAIL_CAIXA_SETOR` estiverem preenchidas; até lá, as rotas `/arquivos/lojas/[lojaId]/envios` respondem 503. Detalhes e o roteiro do teste de CORS em [docs/cards/20-envio-fotos-videos.md](docs/cards/20-envio-fotos-videos.md).

A equipe cadastra associados e lojas em `/admin/associados` (`src/components/associados`, regras em `src/lib/cadastro`): a lista com busca, o cadastro novo e a página de cada associado, que pode ter várias lojas, cada uma com o seu CNPJ. Associado desativado não recebe código de login (`destinatariosDoCodigo`). Por enquanto, as ações respondem "o cadastro ainda não está disponível" até os cards [#5](https://github.com/oGuilhermeSoares/PDV---INOVA-O/issues/5) e [#6](https://github.com/oGuilhermeSoares/PDV---INOVA-O/issues/6). Veja [docs/cards/7-cadastro-associados-lojas.md](docs/cards/7-cadastro-associados-lojas.md).

A equipe cadastra muitos associados de uma vez em `/admin/importar` (`src/components/importacao`): envia uma planilha `.xlsx` ou `.csv`, confere a prévia (linhas válidas, CNPJs inválidos, duplicados e pastas não encontradas) e só então grava. O [modelo da planilha](public/modelo-importacao-associados.csv) é baixado na própria tela. A lógica fica em `src/lib/importacao`, e a gravação e a lista de pastas dependem dos cards #4, #5, #6, #7, #8 e #10 (detalhes em [docs/cards/15-importar-associados-planilha.md](docs/cards/15-importar-associados-planilha.md)); até lá, a tela responde "ainda não disponível".

O portal registra quando o associado entra e que arquivo abre ou baixa (card [#16](https://github.com/oGuilhermeSoares/PDV---INOVA-O/issues/16)): as rotas do #12 gravam o acesso permitido do associado, sem atrasar a entrega, e a equipe vê o último acesso na lista e o histórico na tela do associado (`src/lib/registro-de-acessos`, `src/components/acessos`, ainda sem ligar à página). Uma rota de cron (`/api/cron/limpar-acessos`, protegida por `CRON_SECRET`) apaga o que passou de 12 meses. Falta o banco (#5), o `registrarLogin` do #10 e o zip do #17. Detalhes em [docs/cards/16-registro-de-acessos.md](docs/cards/16-registro-de-acessos.md).

O download em .zip (card [#17](https://github.com/oGuilhermeSoares/PDV---INOVA-O/issues/17)) tem a parte do servidor pronta em `GET /arquivos/lojas/[lojaId]/zip`, com `?secao=` para baixar só uma seção. O zip é gerado em streaming, sem compressão, e a rota responde 413 acima de 500 MB, acima de 5.000 arquivos ou quando algum arquivo não informa o tamanho. A rota responde 503 até os cards #4 (SharePoint) e #10 (login) ligarem as dependências em `src/lib/arquivos/dependencias.ts`. Veja [docs/cards/17-baixar-tudo-zip.md](docs/cards/17-baixar-tudo-zip.md).

A equipe pode desativar um associado que não renovou a mensalidade (card [#26](https://github.com/oGuilhermeSoares/PDV---INOVA-O/issues/26)). A suspensão vale para todas as lojas dele e nada é apagado: reativar devolve o acesso. As rotas do #12 negam o associado suspenso antes de chamar o SharePoint (navegação vai para `/conta-desativada`; `img` e `fetch` recebem 403), e o admin nunca é bloqueado (`src/lib/situacao-do-associado`). Falta o banco (#5), a ação no cadastro (#7) e o aviso por e-mail no login (#10). Detalhes em [docs/cards/26-desabilitar-loja.md](docs/cards/26-desabilitar-loja.md).

Para ver as telas de entrada, a tela da loja, a de envio, o cadastro de associados e a importação e o registro de acessos em cada estado, e o catálogo de componentes, rode `npm run dev` e abra `/previa`. A prévia só existe no ambiente de desenvolvimento.

Quando a equipe sobe arquivo novo na pasta da loja, o portal junta tudo num aviso único e o manda depois de um tempo sem novidade (card [#18](https://github.com/oGuilhermeSoares/PDV---INOVA-O/issues/18), primeira parte). Um cron de 15 em 15 minutos (`/api/cron/verificar-novidades`, protegido por `CRON_SECRET`) lê o que mudou no SharePoint, e a equipe liga ou desliga o aviso por associado (`src/lib/aviso-automatico`, `src/components/aviso-automatico`, ainda sem ligar à página). Por enquanto o aviso vai para a equipe, não para o associado. Falta o Graph (#4), as listas (#5/#22), o login (#6) e o e-mail (#9/#21). Detalhes em [docs/cards/18-aviso-automatico.md](docs/cards/18-aviso-automatico.md).

## Como trabalhar neste repositório

1. Pegue um card em **Pronto para começar** no quadro e mova-o para **Em andamento**.
2. Crie uma branch a partir da `main`.
3. Abra um PR citando o card (`Closes #N`). O card vai para **Em revisão** e, depois do merge, para **Concluído**.

Antes de abrir o PR, rode os quatro gates (veja o [AGENTS.md](AGENTS.md)).

## Rodar localmente

### Pré-requisitos

- **Node.js 22 ou mais novo**
- **PostgreSQL** rodando na máquina. O banco de produção ainda vai ser decidido no card #2. Enquanto isso, o desenvolvimento usa Postgres.

### Passo a passo

1. Instale as dependências. O `prisma generate` roda sozinho no fim:

   ```bash
   npm install
   ```

2. Crie o usuário e o banco do portal no Postgres local, como superusuário:

   ```bash
   psql -h localhost -U postgres -c "CREATE ROLE portal_pdv LOGIN PASSWORD 'portal_pdv' CREATEDB;" -c "CREATE DATABASE portal_pdv OWNER portal_pdv;"
   ```

   O `CREATEDB` é necessário, porque o `prisma migrate dev` cria um banco temporário para comparar as migrations.

3. Copie o arquivo de variáveis e ajuste a `DATABASE_URL`, se o seu Postgres não estiver na porta 5432:

   ```bash
   cp .env.example .env
   ```

   Por enquanto só `DATABASE_URL`, `APP_URL` e `NODE_ENV` são obrigatórias. As outras ficam vazias até o card que as usa. Se faltar alguma obrigatória, o portal não sobe e avisa qual é.

4. Suba o portal:

   ```bash
   npm run dev
   ```

5. Abra o endereço que aparecer no terminal, normalmente <http://localhost:3000>. Para conferir o banco, abra `/api/saude`. A resposta deve ser `{"status":"ok","banco":"ok"}`.

### Comandos

| Comando              | Para que serve                                           |
| -------------------- | -------------------------------------------------------- |
| `npm run dev`        | Sobe o portal em modo desenvolvimento                    |
| `npm test`           | Roda os testes                                           |
| `npm run lint`       | Confere o código com o ESLint                            |
| `npm run typecheck`  | Confere os tipos do TypeScript                           |
| `npm run build`      | Gera o cliente Prisma e o build de produção              |
| `npm run format`     | Formata o código com o Prettier                          |
| `npm run db:migrate` | Cria e aplica migrations no banco local (a partir do #5) |
| `npm run db:studio`  | Abre o Prisma Studio para olhar o banco                  |

### Na máquina do Guilherme

O Postgres de desenvolvimento roda num cluster próprio na **porta 5433**, sem Docker. É o mesmo do Inventário. A `DATABASE_URL` do `.env` dele aponta para `localhost:5433/portal_pdv`.
