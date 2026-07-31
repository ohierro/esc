/** Anade una linea "... (+N líneas más)" si el texto excede maxLines. */
export function truncateLines(text: string, maxLines: number): string {
  const lines = text.split('\n');

  if (lines.length <= maxLines) {
    return text;
  }

  const visible = lines.slice(0, maxLines);
  const remaining = lines.length - maxLines;

  return [...visible, `... (+${remaining} líneas más)`].join('\n');
}
