/** Hasta 2 campos top-level "key=value" (en orden de insercion), truncado a maxWidth con "...". */
export function summarizeHit(source: Record<string, unknown>, maxWidth: number): string {
  const fields = Object.entries(source).slice(0, 2);
  const summary = fields.map(([key, value]) => `${key}=${String(value)}`).join(', ');

  if (summary.length <= maxWidth) {
    return summary;
  }

  const sliceLength = Math.max(0, maxWidth - 3);
  return `${summary.slice(0, sliceLength)}...`;
}
