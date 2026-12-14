/** Splits text into lines no wider than `maxWidth`, at spaces. Lines the user typed stay separate; a word is never split. */
export function wrapLabel(text: string, maxWidth: number, measure: (line: string) => number): string[] {
  const out: string[] = [];
  for (const row of text.split('\n')) {
    if (row.trim() === '') {
      out.push('');
      continue;
    }
    let line = '';
    for (const word of row.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && measure(next) > maxWidth) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}
