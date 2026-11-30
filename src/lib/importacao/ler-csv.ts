// Leitor de CSV (card #15), na RFC 4180: aspas, aspas duplicadas ("") e quebra
// de linha dentro da célula; CRLF ou LF. O separador (; , ou tab) vem da
// primeira linha. O arquivo é UTF-8 (com ou sem BOM); se não for UTF-8 válido,
// lê como windows-1252, que é o que o Excel brasileiro grava.
//
// Aspas fora do começo da célula, como o Excel as trata: no meio de uma célula
// sem aspas são caracteres literais (`x"y` fica `x"y`); depois de espaços, a
// célula é sem aspas e a aspa é literal; texto depois das aspas que fecham é
// anexado (`"x"y` fica `xy`). Aspas que abrem e nunca fecham recusam a planilha.

import { PlanilhaRecusada } from "@/lib/importacao/tipos";

const SEPARADORES = [";", ",", "\t"] as const;

function decodificar(bytes: Uint8Array): string {
  try {
    // O BOM do UTF-8 é removido pelo próprio decodificador.
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Conta os candidatos fora das aspas, na primeira linha. Empate: vale o ";". */
function detectarSeparador(texto: string): string {
  const contagem = new Map<string, number>();
  let entreAspas = false;

  for (const c of texto) {
    if (c === '"') entreAspas = !entreAspas;
    else if (!entreAspas && (c === "\n" || c === "\r")) break;
    else if (!entreAspas && (SEPARADORES as readonly string[]).includes(c)) {
      contagem.set(c, (contagem.get(c) ?? 0) + 1);
    }
  }

  let melhor: string = SEPARADORES[0];
  for (const candidato of SEPARADORES) {
    if ((contagem.get(candidato) ?? 0) > (contagem.get(melhor) ?? 0)) {
      melhor = candidato;
    }
  }
  return melhor;
}

function linhaEmBranco(linha: string[]): boolean {
  return linha.every((celula) => celula.trim() === "");
}

export function lerCsv(bytes: Uint8Array): string[][] {
  const texto = decodificar(bytes);
  const separador = detectarSeparador(texto);

  const linhas: string[][] = [];
  let linha: string[] = [];
  let celula = "";
  let entreAspas = false;
  // A linha do arquivo (de 1 em diante) e a em que as aspas abertas começaram.
  let numeroDaLinha = 1;
  let linhaDasAspas = 0;
  // Aspas só abrem uma célula quando vêm no começo dela.
  let comecoDaCelula = true;

  const fecharCelula = () => {
    linha.push(celula);
    celula = "";
    comecoDaCelula = true;
  };
  const fecharLinha = () => {
    fecharCelula();
    linhas.push(linha);
    linha = [];
  };

  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];

    if (entreAspas) {
      if (c !== '"') {
        if (c === "\n" || (c === "\r" && texto[i + 1] !== "\n")) {
          numeroDaLinha++;
        }
        celula += c;
      } else if (texto[i + 1] === '"') {
        celula += '"';
        i++;
      } else entreAspas = false;
      continue;
    }

    if (c === '"' && comecoDaCelula) {
      entreAspas = true;
      linhaDasAspas = numeroDaLinha;
      comecoDaCelula = false;
    } else if (c === separador) {
      fecharCelula();
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && texto[i + 1] === "\n") i++;
      numeroDaLinha++;
      fecharLinha();
    } else {
      celula += c;
      comecoDaCelula = false;
    }
  }
  if (entreAspas) {
    throw new PlanilhaRecusada(
      "ilegivel",
      `As aspas abertas na linha ${linhaDasAspas} do arquivo não foram fechadas. Feche as aspas ou tire-as dessa célula e envie de novo.`,
    );
  }
  if (celula !== "" || linha.length > 0) fecharLinha();

  while (linhas.length > 0 && linhaEmBranco(linhas[linhas.length - 1])) {
    linhas.pop();
  }
  return linhas;
}
