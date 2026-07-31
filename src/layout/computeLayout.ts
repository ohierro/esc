export interface Layout {
  /** filas del bloque superior (incluye bordes) */
  topRowHeight: number;
  /** filas del bloque inferior */
  resultsHeight: number;
  /** columnas panel filtros (superior izq.) */
  filtersWidth: number;
  /** columnas panel indices (superior der.) */
  indicesWidth: number;
}

/**
 * No se admite width menor que 2 ni height menor que 1 (fuera de alcance: no hay caso de uso real
 * para terminales de ese tamano).
 */
export function computeLayout(width: number, height: number): Layout {
  const topRowHeight = Math.max(6, Math.round(height * 0.25));
  const resultsHeight = Math.max(1, height - topRowHeight);
  const filtersWidth = Math.floor(width / 2);
  const indicesWidth = width - filtersWidth;

  return { topRowHeight, resultsHeight, filtersWidth, indicesWidth };
}
