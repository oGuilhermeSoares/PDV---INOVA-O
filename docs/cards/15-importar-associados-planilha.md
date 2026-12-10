# Card #15: importar associados em lote a partir de uma planilha

A equipe do PDV cadastra muitos associados, as lojas deles e o vínculo de cada loja com a sua pasta no SharePoint **de uma vez**, enviando uma planilha `.xlsx` ou `.csv` em `/admin/importar`. Antes de gravar, o portal mostra uma **prévia** linha por linha: o que será gravado, o que já existe e o que tem erro, com o motivo. Só a confirmação grava, e cancelar não grava nada.

A regra fica em `src/lib/importacao/`, as Server Actions em `src/app/admin/importar/acoes.ts`, a tela em `src/components/importacao/` e o modelo em `public/modelo-importacao-associados.csv`. O guia da tela está em [docs/design-system/componentes/ImportacaoDeAssociados.md](../design-system/componentes/ImportacaoDeAssociados.md).

> **Sobre o plano.** O architect entregou o plano em duas mensagens, e as duas chegaram cortadas (a segunda parou no item 1). O plano usado foi consolidado pelo orquestrador a partir do resumo do architect e do padrão dos cards #12, #17 e #20. As 7 decisões abaixo vêm desse plano consolidado.

## Passo a passo da importação

1. **Enviar.** O admin escolhe o arquivo em "Planilha de associados" e clica em "Ver prévia". O navegador confere a extensão e o tamanho com os mesmos limites do servidor (`PassoEnviar.tsx`) e guarda o `File`.
2. **Prévia.** A ação `previsualizarImportacao` (`acoes.ts:47-53`) lê o arquivo e chama `criarImportacao().previsualizar` (`importar.ts:145-163`), que:
   1. confere a sessão de admin (401) e o limite de taxa (429);
   2. lê a planilha, valida cada linha, casa as pastas com as subpastas de LOJAS ATENDIDAS e consulta o cadastro (`analisar.ts:133-253`). **Só consulta**: nada é gravado;
   3. devolve as linhas, o resumo, o agrupamento por associado, os avisos e uma **impressão** SHA-256.
3. **Revisar.** A tela mostra os quatro números (válidas, já existem, com erro, associados), a contagem de erros por tipo, os avisos, o agrupamento "Associados e lojas" e a lista das linhas (100 por vez, com o filtro "Mostrar só as linhas com erro").
4. **Cancelar** só descarta o estado da tela (`maquina.ts:51-54`): nenhuma ação é chamada.
5. **Confirmar.** "Confirmar importação de N linhas" abre um `DialogoConfirmacao`. Ao confirmar, a tela **reenvia o mesmo arquivo** com a impressão (`maquina.ts:84-104`). O servidor refaz toda a análise (`importar.ts:165-209`):
   - impressão vazia ou diferente da nova: **409**, nada gravado, e a resposta traz a prévia nova;
   - nenhuma linha sem erro: **400** ("Nenhuma linha pode ser gravada");
   - impressão igual: grava o plano que **ele mesmo recalculou**, numa transação, e devolve o que foi criado e as linhas que ficaram de fora;
   - restrição única violada na gravação (`ConflitoNaGravacao`): **409**, nada gravado, com a prévia nova.
6. **Concluir.** A tela mostra associados, lojas, pastas ligadas e e-mails gravados, quantas linhas já existiam e a lista das ignoradas com o motivo.

Hoje as duas ações respondem **503** ("A importação de associados ainda não está disponível."): as fábricas de `src/lib/importacao/dependencias.ts` lançam `DependenciasNaoConfiguradas` até os cards #4, #5/#7/#8, #6 e #10 existirem.

### Respostas das ações

As Server Actions não escolhem o status HTTP. Elas devolvem JSON com um campo `status` que imita o HTTP (`importar.ts:34-35`).

| `status` | Quando                                                                                                                         |
| -------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 200      | Prévia pronta, ou importação gravada                                                                                           |
| 400      | Sem arquivo, arquivo acima de 800 KB, planilha recusada inteira (tabela abaixo) ou nenhuma linha para gravar                   |
| 401      | Sem sessão de admin. A tela mostra o aviso com o link "Entrar como equipe"                                                     |
| 409      | A impressão não bate (a planilha, uma pasta ou o cadastro mudou) ou uma restrição única foi violada. Nada gravado; prévia nova |
| 429      | Limite de taxa estourado, com o tempo de espera. A planilha nem é lida                                                         |
| 500      | Falha inesperada. Mensagem genérica, "Nada foi gravado"                                                                        |
| 502      | O Graph falhou ao listar as pastas (`FalhaAoListarPastas`)                                                                     |
| 503      | Dependências não configuradas (hoje, sempre)                                                                                   |

## A planilha e o modelo

Uma linha por **loja**. As lojas do mesmo associado ficam juntas pelo nome dele.

| Coluna do modelo      | Obrigatória  | Também aceita no cabeçalho                                                  |
| --------------------- | ------------ | --------------------------------------------------------------------------- |
| `Nome do associado`   | sim          | `Associado`, `Nome associado`, `Nome`                                       |
| `CNPJ`                | sim          | `CNPJ da loja`, `CNPJ loja`                                                 |
| `Razão social`        | sim          | `Razao`                                                                     |
| `Nome fantasia`       | não          | `Fantasia`                                                                  |
| `Cidade`              | não          | `Município`                                                                 |
| `E-mails`             | sim (coluna) | `E-mail`, `Emails`, `Email`                                                 |
| `Pasta no SharePoint` | sim          | `Pasta`, `Nome da pasta`, `Pasta SharePoint`, `Nome da pasta no SharePoint` |

- A linha 1 é o cabeçalho. As colunas valem em qualquer ordem e são reconhecidas sem acento, sem diferença de maiúsculas e com `-`, `_` e `.` como espaço (`cabecalho.ts:27-69`).
- Faltando coluna obrigatória, a planilha inteira é recusada e a mensagem lista as que faltam. Coluna desconhecida ou repetida é ignorada, com o aviso `A coluna "Telefone" foi ignorada.`.
- A **coluna** `E-mails` é obrigatória, mas a célula pode ficar em branco numa linha: basta um e-mail em alguma loja do associado novo (veja "Validação").
- A célula de e-mails aceita vários, separados por `;`, `,`, espaço ou quebra de linha.

O **modelo** (`public/modelo-importacao-associados.csv`, link "Baixar modelo") é estático, UTF-8 com BOM, separado por `;` e tem só o cabeçalho:

```
Nome do associado;CNPJ;Razão social;Nome fantasia;Cidade;E-mails;Pasta no SharePoint
```

Exemplo de linha num CSV separado por `;` (a célula de e-mails vai entre aspas porque tem `;`; no Excel, basta digitar):

```
Maria Silva;11.222.333/0001-81;Silva Comércio Ltda;Farmácia da Maria Centro;Maringá;"maria@exemplo.com.br; contato@mariafarma.com.br";FARMACIA DA MARIA - CENTRO
```

## Regras de leitura

Todo o parse é feito no servidor.

**Limites** (`src/lib/importacao/limites.ts`):

| Limite                         | Valor                                                                         |
| ------------------------------ | ----------------------------------------------------------------------------- |
| Tamanho do arquivo             | 800 KB (a Server Action aceita 1 MB por padrão, e o limite não foi aumentado) |
| Linhas de dados                | 1000                                                                          |
| Colunas                        | 30                                                                            |
| Caracteres por célula          | 500 (acima disso, a célula vira `celula-ilegivel`)                            |
| `.xlsx` descompactado          | soma dos tamanhos declarados abaixo de 20 MB; no máximo 200 entradas no zip   |
| Endereço das células (`.xlsx`) | linha até 100 000, coluna até 16 384 e linha × coluna até 2 000 000           |
| Taxa                           | 20 prévias e 10 confirmações por hora, por admin                              |

**Extensão e conteúdo** (`ler-planilha.ts:21-43`): só `.xlsx` e `.csv`. O `.xlsx` precisa começar com `PK\x03\x04`; o `.csv` não pode começar assim nem ter byte nulo.

**CSV** (`ler-csv.ts`), seguindo a RFC 4180:

- aspas, aspas duplicadas (`""`) e quebra de linha dentro da célula; CRLF ou LF;
- o separador (`;`, `,` ou tab) é o que mais aparece fora das aspas na primeira linha. Empate: `;`;
- UTF-8 com ou sem BOM. Se não for UTF-8 válido, lê como windows-1252 (o que o Excel brasileiro grava);
- aspas que abrem e não fecham **recusam a planilha**, dizendo a linha em que abriram;
- aspas fora do começo da célula seguem o Excel: no meio da célula são literais (`x"y` fica `x"y`); depois de espaços, também; texto depois das aspas que fecham é anexado (`"x"y` fica `xy`).

**`.xlsx`** (`ler-xlsx.ts`), com `read-excel-file@9.3.20`:

- só a **primeira aba** é usada. Se houver outras, a prévia avisa: `A planilha tem 2 abas; só a primeira foi lida: Associados.`. A biblioteca ainda processa todas as abas, porque na versão 9.3.20 só `readXlsxFile` devolve os nomes delas; o custo fica limitado pelo `verificarZip`;
- fórmula vale pelo **valor em cache**, nunca pela fórmula;
- números chegam como o arquivo os guarda (texto), para o CNPJ não perder dígitos;
- data e booleano viram `celula-ilegivel`;
- célula mesclada: a parte vazia do intervalo fica em branco e cai em `campo-obrigatorio` quando a coluna é obrigatória.

**CNPJ que o Excel transformou em número** (`validar-linhas.ts:59-88`):

| O que a célula tem              | Resultado                                                                            |
| ------------------------------- | ------------------------------------------------------------------------------------ |
| `11222333000181` (14 dígitos)   | CNPJ `11222333000181`                                                                |
| `1234567000195` (13 dígitos)    | completado com zero à esquerda: `01234567000195`                                     |
| 15 dígitos ou mais              | `celula-ilegivel`: "CNPJ em formato numérico ilegível; formate a coluna como texto." |
| notação científica (`1.12E+13`) | `celula-ilegivel`, com a mesma mensagem                                              |
| número com decimal              | `celula-ilegivel` ("a célula tem data, número ou valor lógico no lugar de texto")    |

**Linhas:** as células são aparadas (`trim`). Linha toda em branco é pulada, e a numeração das seguintes não muda: o número da linha na prévia é o mesmo do Excel (o cabeçalho é a linha 1). As linhas em branco do fim são descartadas.

### Planilha recusada inteira (400)

| Código             | Quando                                                                                                                                   |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `extensao`         | Não termina em `.xlsx` nem `.csv`                                                                                                        |
| `tamanho`          | Passa de 800 KB                                                                                                                          |
| `conteudo`         | Os bytes não batem com a extensão                                                                                                        |
| `zip`              | O `.xlsx` não é um zip canônico, passa de 20 MB descompactado, tem mais de 200 entradas, zip64, criptografia ou método que não é 0 nem 8 |
| `dimensao`         | Uma célula ou linha do `.xlsx` passa dos limites de endereço                                                                             |
| `ilegivel`         | A biblioteca não leu o `.xlsx`, ele não tem abas, ou o `.csv` tem aspas sem fechar                                                       |
| `vazia`            | Nenhuma linha abaixo do cabeçalho                                                                                                        |
| `linhas`           | Mais de 1000 linhas de dados                                                                                                             |
| `colunas`          | Alguma linha com mais de 30 colunas                                                                                                      |
| `cabecalho`        | Uma célula da linha 1 não é texto                                                                                                        |
| `colunas-faltando` | Falta coluna obrigatória (a mensagem diz quais)                                                                                          |

## Validação: os motivos de erro por linha

Uma linha pode ter vários motivos. Linha com qualquer motivo fica com a situação `erro` e **não é gravada**. As outras ficam `valida` ("Será gravada") ou `ja-existe` ("Já existe").

| Motivo (`codigo`)            | Rótulo na tela                        | Quando                                                                                                               | Mensagem da linha                                                                                                    |
| ---------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `cnpj-invalido`              | CNPJ inválido                         | `validarCnpj` recusa: tamanho, caractere, todos iguais ou dígito verificador. Aceita o formatado e o alfanumérico    | "Os dígitos verificadores do CNPJ não conferem." (ou a do tamanho, caractere, repetido)                              |
| `cnpj-duplicado-na-planilha` | CNPJ repetido na planilha             | O mesmo CNPJ (já normalizado) em duas linhas ou mais. **Todas** são marcadas                                         | "Este CNPJ aparece em mais de uma linha da planilha."                                                                |
| `cnpj-ja-cadastrado`         | CNPJ já cadastrado em outro associado | O CNPJ já existe no cadastro, ligado a outro associado                                                               | "Este CNPJ já está cadastrado em outro associado."                                                                   |
| `campo-obrigatorio`          | Campo obrigatório em branco           | Falta nome do associado, CNPJ, razão social ou pasta; nome só de pontuação (`...`); associado novo sem nenhum e-mail | "Pasta no SharePoint é obrigatório." / "Informe pelo menos um e-mail para este associado, em alguma das lojas dele." |
| `email-invalido`             | E-mail inválido                       | Um dos e-mails da célula não passa no `z.email()`                                                                    | `E-mail inválido: "sem-arroba".`                                                                                     |
| `pasta-nao-encontrada`       | Pasta não encontrada                  | Nenhuma subpasta de LOJAS ATENDIDAS tem o mesmo nome normalizado                                                     | `A pasta "Drogaria Inexistente" não foi encontrada em LOJAS ATENDIDAS.`                                              |
| `pasta-ambigua`              | Pasta com nome repetido no SharePoint | Duas subpastas normalizam para o mesmo nome (`Loja 12` e `loja_12`)                                                  | `Mais de uma pasta em LOJAS ATENDIDAS tem o nome "Loja 12". Renomeie uma delas no SharePoint.`                       |
| `pasta-repetida`             | Pasta repetida na planilha            | A mesma pasta casada em linhas de CNPJs diferentes. Todas são marcadas                                               | "Esta pasta aparece em mais de uma loja da planilha."                                                                |
| `pasta-de-outro-associado`   | Pasta de outro associado              | A pasta já está ligada, no cadastro, a outro associado (ou a qualquer um, se o associado da linha é novo)            | "Esta pasta já está ligada a outro associado."                                                                       |
| `pasta-de-outra-loja`        | Pasta já ligada a outra loja          | A pasta já está ligada a outra loja (outro CNPJ) do **mesmo** associado                                              | "Esta pasta já está ligada a outra loja deste associado. Cada loja tem a sua pasta."                                 |
| `celula-ilegivel`            | Célula ilegível                       | Data, booleano ou número onde se espera texto; célula com mais de 500 caracteres; CNPJ numérico ilegível             | "Razão social: o texto da célula é longo demais."                                                                    |

Exemplos tirados do cenário de 12 linhas dos testes (`importar.test.ts:35-144`):

| Linha | Associado   | O que a linha tem de diferente                                                                     | Resultado                               |
| ----- | ----------- | -------------------------------------------------------------------------------------------------- | --------------------------------------- |
| 2 e 3 | Maria Silva | `Maria Silva` e `maria  silva`, pastas `FARMACIA DA MARIA - CENTRO` e `Farmácia da Maria – Zona 7` | válidas, um associado só com duas lojas |
| 4     | João Souza  | pasta `Drogaria São João`                                                                          | válida                                  |
| 5     | Ana Lima    | CNPJ com o último dígito trocado                                                                   | `cnpj-invalido`                         |
| 6     | Pedro Rocha | pasta `Drogaria Inexistente`                                                                       | `pasta-nao-encontrada`                  |
| 7     | Carla Dias  | pasta `Loja 12` (o SharePoint tem `Loja 12` e `loja_12`)                                           | `pasta-ambigua`                         |
| 8 e 9 | Rui e Paulo | o mesmo CNPJ nas duas                                                                              | `cnpj-duplicado-na-planilha` nas duas   |
| 10    | Lia Costa   | e-mail `sem-arroba`                                                                                | `email-invalido`                        |
| 11    | Teo Nunes   | CNPJ que já é de uma loja do associado Marcos                                                      | `cnpj-ja-cadastrado`                    |
| 12    | Zé Pinto    | pasta `Drogaria Ocupada`, já ligada à loja do Marcos                                               | `pasta-de-outro-associado`              |
| 13    | (em branco) | nome do associado vazio                                                                            | `campo-obrigatorio`                     |

Resultado da prévia: 12 linhas, 3 válidas, 9 com erro, 2 associados. A confirmação cria 2 associados, 3 lojas, 3 e-mails e 3 vínculos.

## Agrupamento por associado

- A **chave** do associado é o nome sem acento, em minúsculas, com espaços colapsados e sem pontuação nas pontas (`normalizar.ts:13-23`). `Maria Silva`, `maria  silva` e `MARIA SILVA.` são o mesmo associado.
- Nome que fica vazio depois de normalizado (só pontuação) é `campo-obrigatorio`: a chave vazia juntaria associados diferentes.
- As linhas com a mesma chave viram **um associado** com várias lojas. Os e-mails são somados, em minúsculas e sem repetir. O nome gravado é o da primeira linha, com espaços colapsados (`plano-de-gravacao.ts:13-35`).
- Associado novo precisa de pelo menos um e-mail em alguma das linhas dele que, fora isso, seriam gravadas. Associado que já existe não precisa de e-mail na planilha (`analisar.ts:196-213`).
- Se o associado já existe no cadastro (mesma chave), as lojas e os e-mails novos são **acrescentados** a ele.
- A prévia mostra o agrupamento ("Associados e lojas": nome, se já está cadastrado, quantas lojas e quais linhas) para o admin conferir antes de confirmar.

## Casamento de pasta

- O nome da planilha é comparado com as **subpastas diretas** de LOJAS ATENDIDAS (`SHAREPOINT_PASTA_LOJAS_ID`), que o card #4 vai listar.
- Os dois lados passam por `normalizarNomeDePasta` (`normalizar.ts:30-36`): NFKD, sem acento, sem caracteres invisíveis e de controle, em minúsculas, com espaços, hífens (também o travessão), sublinhados e pontos colapsados num espaço só, e `trim`.
- A comparação é **exata** sobre o nome normalizado. Não há casamento parcial: `Drogaria` não casa com `Drogaria Jumalti` (`casar-pastas.ts`).

| Planilha                     | SharePoint                   | Resultado              |
| ---------------------------- | ---------------------------- | ---------------------- |
| `FARMACIA DA MARIA - CENTRO` | `Farmácia da Maria - Centro` | casada                 |
| `Farmácia da Maria – Zona 7` | `Farmácia da Maria - Zona 7` | casada (travessão)     |
| `Drogaria`                   | `Drogaria Jumalti`           | `pasta-nao-encontrada` |
| `Loja 12`                    | `Loja 12` e `loja_12`        | `pasta-ambigua`        |
| em branco                    | (qualquer)                   | `campo-obrigatorio`    |

Depois de casada, a pasta é conferida contra o cadastro (`analisar.ts:178-193`). A pasta é única: só serve à loja a que já está ligada.

| A pasta casada já está ligada a…                 | Resultado                  |
| ------------------------------------------------ | -------------------------- |
| ninguém                                          | segue (vínculo novo)       |
| outro associado (ou o associado da linha é novo) | `pasta-de-outro-associado` |
| outra loja (outro CNPJ) do mesmo associado       | `pasta-de-outra-loja`      |
| a mesma loja (mesmo CNPJ, mesmo associado)       | `ja-existe` (idempotente)  |

O vínculo é **por loja**: cada linha (CNPJ) tem a sua pasta.

## Fluxo sem estado e a impressão

O servidor não guarda nada entre a prévia e a confirmação. O arquivo fica no navegador e é **reenviado** ao confirmar, e o servidor refaz a análise inteira.

A impressão (`impressao.ts`) é `SHA-256( SHA-256(bytes do arquivo) + "\n" + JSON da prévia )`, em hexa. O JSON inclui cada linha com a situação, os motivos, os dados normalizados e a pasta casada (id e nome), o resumo, o agrupamento e os avisos.

**O que ela garante:**

- o que o admin viu é o que será gravado. Se, entre a prévia e a confirmação, o arquivo mudar (um byte já basta), uma pasta for renomeada no SharePoint ou um CNPJ for cadastrado e isso mudar o resultado da prévia, a confirmação devolve 409, não grava e mostra a prévia nova;
- uma confirmação sem impressão não grava (409);
- para o mesmo arquivo e o mesmo cadastro, a impressão é sempre a mesma (testado).

**O que ela não garante:**

- **não é controle de autorização** (conclusão do security). O servidor grava o plano que ele mesmo recalculou, nunca algo vindo do navegador; uma impressão forjada só pode levar a gravar o que o servidor já gravaria;
- não cobre o intervalo entre a análise da confirmação e a gravação. Esse intervalo fica com as restrições únicas do banco: violação vira `ConflitoNaGravacao` e 409, sem gravar nada;
- mudanças no cadastro que não alteram o resultado da prévia não disparam o 409 (e não precisam);
- não é segredo nem assinatura: só compara duas análises do mesmo servidor.

## Gravação

- Entram no plano só as linhas `valida` e `ja-existe` com pasta casada (`plano-de-gravacao.ts:18-20`). As linhas com erro ficam de fora e voltam na resposta (`ignoradas`), com o motivo.
- A tela mostra, antes do confirmar, quantas linhas serão gravadas, quantas já existem e quantas ficam de fora, e avisa que "Depois de gravar, não dá para desfazer pela importação."
- **Transação:** o gravador (`GravadorDaImportacao.gravar`, cards #5/#7/#8) grava o plano inteiro numa transação só, tudo ou nada.
- **Idempotência:** reimportar a mesma planilha não duplica nada. O CNPJ que já é do mesmo associado vira `ja-existe` (pode acrescentar e-mail novo); a loja, o e-mail e o vínculo iguais são ignorados pelo gravador.
- O `PlanoDeGravacao` traz cada associado (novo, com `existenteId: null`, ou existente), os e-mails somados e as lojas, cada uma com a pasta e `nova: false` quando a loja já existe.
- O `ResumoDaGravacao` traz `associadosCriados`, `lojasCriadas`, `emailsGravados` e `vinculosCriados`.

## Acesso

- As duas ações exigem sessão de admin. Sem ela, 401 e o aviso "Entre como equipe do PDV para importar associados.", com o link "Entrar como equipe" (`/admin/entrar`).
- O limite de taxa vem logo depois da sessão, antes de ler a planilha: a chave é `importacao:previa:<adminId>` ou `importacao:confirmacao:<adminId>`.
- O CSRF fica com a checagem de `Origin` que o Next faz nas Server Actions.
- A página `/admin/importar` ainda não está protegida no `proxy.ts`: isso é do card #6. Até lá, as ações respondem 503.
- Os logs levam só o nome do evento, o código da recusa, o nome do erro e contagens. **Nunca** CNPJ, e-mail, nome ou pasta (testado).

## Defesas do `.xlsx`

O `.xlsx` é um zip. Antes de entregá-lo à biblioteca, `verificarZip` (`verificar-zip.ts`) confere:

1. **Diretório central:** lido à mão. Recusa zip64, criptografia, mais de 200 entradas e soma dos tamanhos descompactados declarados a partir de 20 MB.
2. **Zip canônico:** a biblioteca (`read-excel-file`, que usa o `unzipper-esm`) **não lê o diretório central**. Ela percorre os cabeçalhos locais do começo ao fim e confia no tamanho que cada um declara. Por isso as entradas locais têm de vir uma atrás da outra, na ordem e com o nome, o método, as flags e os tamanhos do diretório central; o descritor de dados `PK\x07\x08` tem de estar exatamente no fim dos dados; e não pode haver bytes soltos entre a última entrada e o diretório.
3. **Descompactação com teto:** cada entrada é descompactada com `inflateRawSync` e `maxOutputLength` igual ao tamanho declarado, e o resultado tem de bater, porque o tamanho declarado pode mentir. Só os métodos 0 e 8 passam.
4. **Endereço das células:** `conferirEnderecos` lê os atributos `r` dos XML (também `x:r` e referências como `&#49;`) e recusa com `dimensao` quando a linha passa de 100 000, a coluna de 16 384 ou linha × coluna de 2 000 000. A biblioteca monta a aba como uma matriz cheia até a maior célula: uma só célula em `XFD1048576` derrubaria o processo.

O XML não processa DTD (o `saxen` ignora), então XXE e "billion laughs" não se aplicam.

### Acoplamento com `read-excel-file@9.3.20`

A defesa depende de **como esta versão** percorre o zip. Por isso:

- a versão está fixada em `9.3.20` no `package.json`, sem `^`;
- `ler-xlsx-ataques.test.ts` passa os ataques por `lerXlsx` inteiro (verificação mais biblioteca), com prazo de 3 s: entrada escondida de 30 MB (`zip`), cabeçalho local de 1,5 GB (`zip`), célula em `XFD1048576` (`dimensao`), `<row r="1e9">` (`dimensao`) e um caso de controle aceito;
- `fixture-excel.test.ts` lê `src/testes/fixtures/importacao-excel.xlsx`, gerado pelo Microsoft Excel, para provar que a regra do zip canônico aceita o que o Excel grava.

**Ao atualizar a biblioteca:** rode `npx vitest run src/lib/importacao` e releia `verificar-zip.ts` contra o código novo da biblioteca antes de aprovar.

Um teste de fumaça (rota temporária, `next build` e `next start`) confirmou que a biblioteca roda dentro do Next 16 sem `serverExternalPackages`. A rota foi removida depois.

## Decisões adotadas (a confirmar pelo Rodrigo)

As 7 primeiras são as perguntas do plano. O código segue o padrão sugerido em cada uma.

1. **Pasta em branco ou não encontrada é erro da linha** (`campo-obrigatorio` ou `pasta-nao-encontrada`), em vez de gravar a loja sem vínculo e ligar depois no #8.
2. **Obrigatórios:** nome do associado, CNPJ, razão social e pasta em cada linha, mais pelo menos um e-mail por associado **novo**. Nome fantasia e cidade são opcionais.
3. **Associado que já existe ganha as lojas e os e-mails novos**, em vez de a linha ser recusada.
4. **Só o modelo `.csv`**, sem modelo `.xlsx`.
5. **O vínculo da pasta é por loja**, não por associado.
6. **Limites:** 800 KB e 1000 linhas (mais 30 colunas, 500 caracteres por célula e 20 MB descompactados).
7. **A chave do associado é o nome normalizado**, e não uma coluna de código.
8. **Limites de dimensão do `.xlsx`** (pedido do security): linha até 100 000, coluna até 16 384 e área até 2 000 000.
9. **O nome do motivo `pasta-de-outra-loja`** (rótulo "Pasta já ligada a outra loja"), criado na correção do B1 do tester para a pasta que já pertence a outra loja do mesmo associado.

O reviewer também pediu para confirmar o comportamento de **gravar só as linhas sem erro** quando a planilha tem erros (em vez de recusar a planilha inteira).

## Contrato para os outros cards

As portas estão em `src/lib/importacao/portas.ts`. A ligação é feita só em `src/lib/importacao/dependencias.ts` (com `server-only`). Os dublês de `src/testes/importacao-em-memoria.ts` servem só aos testes.

- **#4 (Graph):** implementar `ListaDePastasDasLojas.listar()`, devolvendo `{ id, nome }` das **subpastas diretas** de `SHAREPOINT_PASTA_LOJAS_ID`. Erro do Graph vira 502 (`FalhaAoListarPastas`). Cada prévia e cada confirmação listam as pastas de novo: avaliar o custo.
- **#5, #7 e #8 (cadastro e gravação):**
  - `CadastroExistente.buscar({ cnpjs, nomesNormalizados, pastaIds })` devolve `cnpjs` (CNPJ → id do associado), `associados` (nome normalizado → id) e `pastas` (id da pasta → `{ associadoId, cnpj }`). Só consulta;
  - `GravadorDaImportacao.gravar(plano)` grava numa transação só, ignora o que já existe (loja, e-mail, vínculo igual) e lança `ConflitoNaGravacao` quando uma restrição única é violada: CNPJ de outro associado, ou pasta já ligada a outro CNPJ (de outro associado ou do mesmo);
  - o banco precisa de restrição única no CNPJ e na pasta do vínculo, e de uma forma de buscar o associado pelo nome normalizado;
  - escrever uma suíte de contrato do gravador para o adaptador real (sugestão do reviewer).
- **#6 (sessão do admin):** implementar `LeitorDeSessaoDoAdmin.ler()`, devolvendo `{ adminId }` ou `null`; conferir o papel de admin; cookie `SameSite`, `HttpOnly` e `Secure`; proteger `/admin/importar` no `proxy.ts`.
- **#10 (limite de taxa):** implementar `LimitadorDeTaxa.consumir(chave, { maximo, janelaMs })`, compartilhado entre instâncias, mais um limite por IP (recomendação do security).

## Riscos aceitos

- **A chave pelo nome** pode fundir dois associados diferentes com o mesmo nome, ou criar um associado novo por um erro de digitação. A prévia mostra o agrupamento para conferir.
- **O limite de 1 MB** da Server Action define o teto de 800 KB do arquivo.
- **A dependência nova** (`read-excel-file`) e o acoplamento da defesa do zip com a versão 9.3.20.
- **Todas as abas do `.xlsx` são processadas**, embora só a primeira seja usada; o custo fica limitado pelo `verificarZip`.
- **O casamento exato** de pasta pode recusar variações de nome (`Drogaria` não casa com `Drogaria Jumalti`).
- **O Graph é chamado** a cada prévia e a cada confirmação.
- **O arquivo é lido antes da sessão** (`acoes.ts:41`). O impacto é pequeno: o corpo tem no máximo 1 MB, e a análise só roda depois da sessão e do limite de taxa.
- **CSRF sem `Origin`:** o Next deixa passar a requisição sem o cabeçalho. Fica para o cookie `SameSite` do #6.

## Bloqueios por critério de aceite

| Critério                                                                          | Estado                                                                             |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Upload `.xlsx`/`.csv` com as colunas do card                                      | Feito e testado                                                                    |
| Prévia antes de gravar (válidas, CNPJ inválido, duplicados, pasta não encontrada) | Feito e testado                                                                    |
| Casar a pasta tolerando acento e maiúsculas                                       | Feito e testado; falta a lista real de pastas (#4)                                 |
| Modelo para baixar                                                                | Feito (`.csv`)                                                                     |
| ~10 linhas gravam associados, lojas e vínculos                                    | Lógica feita e testada com dublês (cenário de 12 linhas); falta o banco (#5/#7/#8) |
| Erros por linha com o motivo                                                      | Feito e testado                                                                    |
| Cancelar na prévia não grava                                                      | Feito e testado (na regra e na máquina de estados da tela)                         |
| Só o admin importa                                                                | Lógica feita e testada (401); falta a sessão (#6)                                  |

473 testes passam no projeto, 207 deles da importação. Até os cards #4, #5/#7/#8, #6 e #10 ligarem as portas, as duas ações respondem 503. Também precisam estar preenchidas `SHAREPOINT_DRIVE_ID` e `SHAREPOINT_PASTA_LOJAS_ID`.

## Ao fazer o merge

- Haverá conflitos com os cards #12, #17, #20 e #21 na `/previa` (`page.tsx` e `telas.tsx`), nos documentos e no `package-lock.json`. Regerar o lock com `npm install` depois de resolver o `package.json`.
- `DependenciasNaoConfiguradas` também existe nos cards #12, #17 e #20. Unificar quando todos estiverem na `main`.
- O PR leva `Refs #15`, não `Closes`: o card só fecha quando #4 a #8 e #10 existirem.
