import { describe, expect, it } from 'vitest';
import { summarizeHit } from './summarizeHit';

describe('summarizeHit', () => {
  it('con 3 campos {a,b,c} y maxWidth 20 devuelve solo los 2 primeros campos y respeta el ancho maximo', () => {
    const summary = summarizeHit({ a: 'x', b: 'y', c: 'z' }, 20);

    expect(summary).not.toContain('c=z');
    expect(summary.length).toBeLessThanOrEqual(20);
  });

  // Nota: el formato exacto (separador, punto de truncado) no viene fijado por un literal en el
  // plan (observacion no bloqueante del gate de QA sobre T8); se documenta aqui el formato elegido
  // ("key=value" separados por ", ") para que quede pinned por un test.
  it('formato elegido: "key=value" separados por ", ", en el orden de insercion del objeto', () => {
    expect(summarizeHit({ a: 'x', b: 'y', c: 'z' }, 20)).toBe('a=x, b=y');
  });

  it('trunca con puntos suspensivos ("...") cuando el resumen supera maxWidth', () => {
    const summary = summarizeHit({ campoLargo: 'valor-muy-largo-que-excede-el-ancho' }, 15);

    expect(summary).toHaveLength(15);
    expect(summary.endsWith('...')).toBe(true);
  });
});
