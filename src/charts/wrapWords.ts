/**
 * Word wrapping for chart labels drawn in SVG, which cannot wrap text by itself.
 */

/**
 * Splits a label into lines of at most `maxCharacters`, breaking between words. A single word longer
 * than that gets a line of its own.
 */
export function wrapWords(text: string, maxCharacters: number): string[] {
  const lines: string[] = [];
  let current = '';
  for (const word of text.split(' ')) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharacters || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }

  if (current) {
    lines.push(current);
  }

  return lines;
}
