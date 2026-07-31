import { describe, expect, it } from 'vitest';
import { truncateLines } from './truncateLines';

describe('truncateLines', () => {
  it('con 3 lineas y maxLines 2 devuelve las 2 primeras mas "... (+1 líneas más)"', () => {
    const result = truncateLines('linea1\nlinea2\nlinea3', 2);

    expect(result).toBe('linea1\nlinea2\n... (+1 líneas más)');
  });

  it('con maxLines >= numero de lineas devuelve el texto intacto', () => {
    expect(truncateLines('linea1\nlinea2', 2)).toBe('linea1\nlinea2');
    expect(truncateLines('linea1\nlinea2', 5)).toBe('linea1\nlinea2');
  });

  it('fija el literal acentuado exacto "líneas más" (evita que vuelva a colarse la version sin acentos)', () => {
    const result = truncateLines('a\nb\nc\nd', 1);

    expect(result).toContain('líneas más');
    expect(result).not.toContain('lineas mas');
  });
});
