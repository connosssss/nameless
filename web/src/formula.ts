import katex from 'katex';

const maxRepairs = 10;

export function formulaHtml(tex: string, block: boolean, answer: string) {
  const macros: Record<string, string> = {};
  const render = (throwOnError: boolean) =>
    katex.renderToString(tex, { displayMode: block, throwOnError, macros: { ...macros } });

  for (let repairs = 0; repairs < maxRepairs; repairs++) {
    try {
      return render(true);
    } catch (e) {
      const letter = unknownLetter(e);
      if (!letter || macros[`\\${letter}`]) break;
      macros[`\\${letter}`] = `{${vectorIn(answer, letter) ?? letter}}`;
    }
  }
  return render(false);
}

function unknownLetter(e: unknown) {
  if (!(e instanceof Error)) return undefined;
  return e.message.match(/Undefined control sequence: \\([a-z])(?![a-z])/i)?.[1];
}

function vectorIn(answer: string, letter: string) {
  const vector = new RegExp(
    `\\\\(vec|overrightarrow|mathbf|boldsymbol)(?:\\s*\\{\\s*${letter}\\s*\\}|\\s+${letter}(?![a-zA-Z]))`,
    'g',
  );
  const styles = new Set([...answer.matchAll(vector)].map(([, style]) => style));
  return styles.size === 1 ? `\\${[...styles][0]}{${letter}}` : undefined;
}
