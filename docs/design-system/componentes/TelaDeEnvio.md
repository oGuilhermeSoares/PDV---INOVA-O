# TelaDeEnvio

A tela em que o associado envia fotos e vídeos para a pasta da loja, no lugar do WhatsApp. Os componentes ficam em [`src/components/envio/`](../../../src/components/envio/), e as regras sem tela (tipos aceitos, tamanho, resumo, fila e fase), em [`src/lib/envio.ts`](../../../src/lib/envio.ts).

É tela de trabalho, como a [tela da loja](TelaDaLoja.md): a mesma barra e a mesma faixa petróleo lisa, sem a decoração dos painéis.

A tela não sabe para onde o arquivo vai: recebe `enviar` (um arquivo) e `fechar` (o lote). Na prévia, os dois são simulados; na página de verdade, vêm do envio para o SharePoint (segunda parte do card #20).

## TelaDeEnvio

```tsx
<TelaDeEnvio
  lojas={[{ id, nome, href }]} // todas as lojas do associado; href = tela da loja
  lojaId={id} // a loja de onde ele veio
  enviar={enviarArquivo} // a função que envia um arquivo (veja abaixo)
  fechar={fecharLote} // opcional: fecha o lote no fim de cada rodada
/>
```

Ela recebe uma função, então só pode ser montada a partir de um componente cliente. Na prévia, quem monta é o [`EnvioDaPrevia`](../../../src/app/previa/EnvioDaPrevia.tsx).

De cima para baixo:

1. a [BarraDaLoja](TelaDaLoja.md#barradaloja);
2. a faixa petróleo, com o [VoltarLink](VoltarLink.md) "Sua loja" no tom escuro, o `h1` "Enviar fotos e vídeos" e a linha "Os arquivos vão direto para a pasta da loja, na qualidade original.";
3. o passo 1, "Para onde vão" (`EscolhaDoDestino`);
4. o passo 2, "Fotos e vídeos" (`AreaDeArquivos`);
5. a barra de ação, presa embaixo da tela, com o botão principal;
6. o rodapé.

Os passos são cartões com o número num círculo teal e o título em `h2`. O leitor de tela ouve "Passo 1: Para onde vão".

## Passo 1: para onde vão

- **Loja:** com uma loja só, ela aparece escrita. Com duas ou mais, vira um [Select](Select.md) já na loja de onde o associado veio.
- **Antes ou depois:** a pergunta "As fotos e os vídeos são de antes ou de depois da assessoria?", com dois cartões de escolha, "Antes" (como a loja estava) e "Depois" (como a loja ficou). São `radio` num `fieldset`, e o marcado fica com borda `primary-strong` e fundo `primary-light`.
- **Nada vem marcado.** A foto na seção errada dá retrabalho para a equipe.

A escolha de antes ou depois é a pergunta 1 da Camila (documentação, seção 16), e fica num componente só, a `EscolhaDoMomento`. Se tudo for para uma pasta "Enviadas pelo associado", sai esse componente e muda o texto do cartão de sucesso. O resto fica.

## Passo 2: fotos e vídeos

- **Escolher:** o botão "Escolher fotos e vídeos" abre o campo de arquivo, que fica escondido e fora do teclado. No celular, abre a galeria ou a câmera: o `accept` lista tipos de imagem e de vídeo, e o Android e o iOS oferecem as duas origens. O campo **não** tem `capture`: com ele, o celular abriria só a câmera e esconderia a galeria, de onde vem a maior parte das fotos.
- **Arrastar:** no computador, dá para arrastar os arquivos para a área tracejada, que fica teal enquanto algo passa por cima.
- **O que entra:** JPG, PNG, HEIC, MP4 ou MOV, até 1 GB cada. A conferência é pela extensão, sem diferenciar maiúsculas.
- **Repetidos:** o mesmo arquivo escolhido duas vezes entra uma vez só. Dois arquivos diferentes com o mesmo nome entram os dois; no SharePoint, o segundo é renomeado.

### Cada arquivo

A linha tem a miniatura, o nome inteiro (quebra a linha, nunca é cortado), o tipo e o tamanho ("Foto · 4,2 MB"), e a situação:

| Situação | O que aparece                                                                                          |
| -------- | ------------------------------------------------------------------------------------------------------ |
| Pronto   | "Tirar"                                                                                                |
| Recusado | O motivo, em `status-recusado` com o `CircleAlert`, e "Tirar"                                          |
| Na fila  | "Na fila" (durante o envio, esperando a vez)                                                           |
| Enviando | A barra (`role="progressbar"`, trilho `primary-light`, preenchimento `primary-strong`) e a porcentagem |
| Enviado  | "Enviado", em `status-resolvido` com o `CircleCheck`. Não tem "Tirar"                                  |
| Falhou   | O motivo do erro (veja [Falha](#o-envio)), e "Tirar"                                                   |

Os motivos de recusa:

- "Este tipo de arquivo não é aceito. Envie JPG, PNG, HEIC, MP4 ou MOV.";
- "Maior que 1 GB. Este arquivo não vai ser enviado.";
- "O arquivo está vazio.".

O tamanho é escrito em base 1000, como o celular mostra.

A miniatura existe só para a foto aceita, criada com `URL.createObjectURL` e liberada ao tirar o arquivo ou sair da tela. Vídeo, e HEIC que o navegador não abre, ficam com o [ícone do tipo](ArquivoIcon.md).

Abaixo de 640 px, o "Tirar" desce para a linha de baixo, alinhado com o nome: ao lado, ele espremeria o nome e o motivo numa coluna estreita (como no [ItemDeArquivo](TelaDaLoja.md#itemdearquivo)).

"Tirar" tem o nome do arquivo no nome acessível ("Tirar IMG_2041.HEIC"). Ele nunca aparece no que já foi enviado: o associado não apaga o que mandou (pergunta 4 da documentação).

## O envio

- **O botão diz quanto vai:** "Enviar 12 fotos e 1 vídeo", sem contar os recusados. Sem arquivo válido, diz "Enviar fotos e vídeos".
- **O que falta:** "Enviar" confere os dois passos:
  - sem antes ou depois, o erro aparece embaixo da pergunta e o foco vai para o primeiro cartão;
  - sem arquivo válido, o erro aparece no passo 2 e o foco vai para "Escolher".
- **Ordem:** até três arquivos ao mesmo tempo (`ENVIOS_SIMULTANEOS`, em [`rodada.ts`](../../../src/components/envio/rodada.ts)), na ordem da escolha. Quando um termina, o próximo da fila entra no lugar. Cada linha tem a própria barra; as que esperam dizem "Na fila".
- **Durante o envio:**
  - o botão fica ocupado ("Enviando…");
  - o passo 1 e o "Escolher" ficam desabilitados;
  - o "Tirar" some;
  - embaixo do botão (ao lado, no computador), o texto discreto "Mantenha esta tela aberta até terminar.", com o ícone `MonitorSmartphone`, em `gray-600`. Ele não fica na região ao vivo: o "Enviando…" do botão já avisa;
  - a tela pede ao navegador para não apagar (veja [Tela acesa](#tela-acesa));
  - o leitor de tela ouve "3 de 13 enviados" a cada arquivo que termina, numa região só (`aria-live="polite"`, `aria-atomic="true"`), e não a cada pedaço das barras: com três subindo juntos, seria um falatório.
- **Falha:** quando um arquivo falha, os outros seguem. A linha dele mostra o motivo: a frase do `Error` que o `enviar` lançou, que deve vir em pt-BR para o associado. Erro do navegador (o `TypeError` do `fetch`, `DOMException`), sem texto ou que não seja `Error` vira a padrão, "Não foi enviado. A conexão caiu no meio do envio." (`mensagemDoErro`). No fim, um [Aviso](Aviso.md) de erro diz quantos não foram ("1 arquivo não foi enviado. Confira a internet e tente de novo."). O botão vira "Tentar de novo", que manda só os que faltam, de novo em até três de cada vez.
- **Fechar o lote:** no fim de cada rodada (o primeiro "Enviar" e cada "Tentar de novo"), se pelo menos um arquivo foi, a tela chama `fechar(destino)` uma vez. O botão segue "Enviando…" até ele responder. Se `fechar` falhar, nada muda na tela: os arquivos já estão na pasta, e nenhum vira "falhou".
- **Concluído:** os passos saem e entra o cartão de sucesso, com o título "12 fotos e 1 vídeo enviados" (que recebe o foco), onde eles estão, a loja, "Ver na tela da loja" e "Enviar mais fotos e vídeos". "Enviar mais" limpa a lista, desmarca o antes ou depois e leva o foco à pergunta.

## Tela acesa

No celular, a tela que apaga sozinha pode suspender a aba e parar o envio. Enquanto o envio roda, a tela pede `navigator.wakeLock.request("screen")` (`useTelaAcesa`, em [`telaAcesa.ts`](../../../src/components/envio/telaAcesa.ts)):

- é melhor esforço: sem suporte (Safari antigo, Firefox) ou com o pedido negado (economia de bateria), o envio segue sem;
- o navegador solta o pedido quando a aba some; quando ela volta a ficar visível, a tela pede de novo;
- ao terminar (bem, com falha ou saindo), a tela libera o pedido.

O texto "Mantenha esta tela aberta até terminar." vale para quem não tem o Wake Lock.

## Sair no meio do envio

A `ProtecaoDeSaida` segura a saída enquanto o envio roda.

- **Fechar ou recarregar a aba:** dispara o aviso do navegador (`beforeunload`).
- **Clicar num link da página** ("Sua loja", "Sair"): abre o [DialogoConfirmacao](DialogoConfirmacao.md) "Sair antes de terminar o envio?", com "Continuar enviando" e "Sair e parar o envio". O clique é pego em captura no `document`, antes do roteador do Next.
- **Ctrl, Cmd ou Shift + clique, e links com `target="_blank"`:** abrem a outra aba sem perguntar, porque o envio segue.

O botão de voltar do celular não passa por aqui: o roteador do Next não avisa antes de trocar de página. Fica para a segunda parte do #20.

## O ponto de troca

```ts
type EnviarArquivo = (
  arquivo: File,
  destino: { lojaId: string; momento: "antes" | "depois" },
  opcoes: { aoProgredir: (fracao: number) => void; sinal: AbortSignal },
) => Promise<void>;
```

A função rejeita quando o envio falha, com `new Error("frase para o associado")`, e com o `sinal` abortado quando o associado sai. O mesmo `sinal` vale para os três envios da rodada.

```ts
type FecharLote = (destino: Destino) => Promise<void>;
```

Opcional. Chamada uma vez no fim de cada rodada em que algum arquivo foi. A rejeição é engolida pela tela.

- **Na prévia:** a barra anda em dez passos e termina bem; o `fechar` espera 300 ms. Na `envio-falha-no-meio`, um arquivo para no meio com erro na primeira vez.
- **Na segunda parte do #20:** a função pede ao portal a sessão de envio (`createUploadSession`) na pasta certa e manda o arquivo em partes. A tela não muda.

## Prévia

Em `/previa`, no grupo "Envio de fotos e vídeos". Em todas, dá para escolher arquivos de verdade e ver o envio simulado.

- `envio`: vazio, com uma loja;
- `envio-varias-lojas`: com o campo de escolha da loja;
- `envio-escolhendo`: seis arquivos, um recusado pelo tamanho e um pelo tipo;
- `envio-faltou-escolher`: o erro de antes ou depois;
- `envio-enviando`: parado no meio do envio. Os links da página abrem o diálogo de saída;
- `envio-com-falha`: um arquivo não foi, com o aviso e o "Tentar de novo";
- `envio-falha-no-meio`: a leva inteira pronta. Ao clicar em "Enviar", sobem três de cada vez, o quinto arquivo cai no meio da barra com "O portal não respondeu a tempo. Tente de novo.", os outros seguem, e o "Tentar de novo" manda só ele;
- `envio-concluido`: o cartão de sucesso.

O botão "Enviar fotos e vídeos" da [tela da loja](TelaDaLoja.md) leva para cá.
