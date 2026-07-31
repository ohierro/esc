import { describe, expect, it } from 'vitest';
import { render } from 'ink-testing-library';
import { Box } from 'ink';
import { DetailView } from './DetailView';
import { truncateLines } from '../domain/truncateLines';
import type { EsHit } from '../es/types';

describe('DetailView', () => {
  it('cabecera exacta con id/index dados', () => {
    const hit: EsHit = { id: 'doc-42', index: 'logs-2026', score: 1, source: { a: 1 } };
    const { lastFrame } = render(<DetailView hit={hit} maxLines={20} />);

    expect(lastFrame()).toContain('Detalle de doc-42 (índice: logs-2026)');
  });

  it('JSON con pocas lineas se muestra integro', () => {
    const hit: EsHit = { id: '1', index: 'logs', score: 1, source: { a: 1, b: 2 } };
    const json = JSON.stringify(hit.source, null, 2);
    const { lastFrame } = render(<DetailView hit={hit} maxLines={20} />);

    const frame = lastFrame() ?? '';
    for (const line of json.split('\n')) {
      expect(frame).toContain(line);
    }
    expect(frame).not.toContain('líneas más');
  });

  it('JSON con mas lineas que maxLines trunca a maxLines lineas mas la linea de resumen con N correcto', () => {
    const source = { a: 1, b: 2, c: 3, d: 4, e: 5 };
    const hit: EsHit = { id: '1', index: 'logs', score: 1, source };
    const fullJson = JSON.stringify(source, null, 2);
    const fullLines = fullJson.split('\n');
    // El JSON completo tiene 7 lineas (llaves + 5 campos); confirmamos la premisa del test.
    expect(fullLines.length).toBe(7);

    const maxLines = 4;
    const { lastFrame } = render(<DetailView hit={hit} maxLines={maxLines} />);
    const frame = lastFrame() ?? '';

    const expected = truncateLines(fullJson, maxLines);
    for (const line of expected.split('\n')) {
      expect(frame).toContain(line);
    }

    const expectedRemaining = fullLines.length - maxLines;
    expect(frame).toContain(`... (+${expectedRemaining} líneas más)`);

    // Las lineas mas alla de maxLines no deben aparecer sueltas (contenido truncado de verdad).
    expect(frame).not.toContain('"d": 4');
    expect(frame).not.toContain('"e": 5');
  });

  /**
   * Regresion del bug de produccion: el Box con borde no llevaba width, asi que se encogia al
   * contenido y el recuadro cambiaba de ancho segun llegaban los datos. Se renderiza el panel en
   * dos estados de contenido muy distintos (JSON corto vs. JSON largo con maxLines pequeno)
   * dentro de un contenedor de ancho fijo conocido (30) y se comprueba que la linea de borde
   * superior mide siempre esos 30 caracteres en ambos casos. Este test falla si se quita el
   * width="100%" del Box con borde.
   */
  it('el ancho de la linea de borde es estable (30 columnas) con JSON corto y con JSON largo truncado', () => {
    const CONTAINER_WIDTH = 30;

    const shortHit: EsHit = { id: '1', index: 'logs', score: 1, source: { a: 1 } };
    const { lastFrame: shortFrame } = render(
      <Box width={CONTAINER_WIDTH}>
        <DetailView hit={shortHit} maxLines={20} />
      </Box>,
    );

    const longHit: EsHit = {
      id: '2',
      index: 'logs',
      score: 1,
      source: { a: 1, b: 2, c: 3, d: 4, e: 5, mensaje: 'un texto bastante largo dentro del documento' },
    };
    const { lastFrame: longFrame } = render(
      <Box width={CONTAINER_WIDTH}>
        <DetailView hit={longHit} maxLines={3} />
      </Box>,
    );

    const shortBorderLine = (shortFrame() ?? '').split('\n')[0] ?? '';
    const longBorderLine = (longFrame() ?? '').split('\n')[0] ?? '';

    expect(shortBorderLine.length).toBe(CONTAINER_WIDTH);
    expect(longBorderLine.length).toBe(CONTAINER_WIDTH);
    expect(shortBorderLine.length).toBe(longBorderLine.length);
  });
});
