import { describe, expect, it } from 'vitest';
import { render } from 'ink-testing-library';
import { ResultsPanel } from './ResultsPanel';
import { createInitialState } from '../state/appState';
import type { ResultsState } from '../state/appState';
import type { EsHit } from '../es/types';

function makeResults(overrides: Partial<ResultsState> = {}): ResultsState {
  return { ...createInitialState(20).results, ...overrides };
}

function makeHit(id: string, source: Record<string, unknown> = { msg: `msg-${id}` }): EsHit {
  return { id, index: 'logs', score: 1, source };
}

describe('ResultsPanel', () => {
  it('status:loading muestra "Cargando resultados..."', () => {
    const { lastFrame } = render(
      <ResultsPanel results={makeResults({ status: 'loading' })} isFocused={false} maxRows={10} />,
    );

    expect(lastFrame()).toContain('Cargando resultados...');
  });

  it('status:error, error:timeout muestra "Error: timeout" y "r para reintentar"', () => {
    const { lastFrame } = render(
      <ResultsPanel
        results={makeResults({ status: 'error', error: 'timeout' })}
        isFocused={false}
        maxRows={10}
      />,
    );

    const frame = lastFrame();
    expect(frame).toContain('Error: timeout');
    expect(frame).toContain('r para reintentar');
  });

  it('status:success, total:0, hits vacio muestra "Sin resultados para estos filtros"', () => {
    const { lastFrame } = render(
      <ResultsPanel
        results={makeResults({ status: 'success', total: 0, hits: [] })}
        isFocused={false}
        maxRows={10}
      />,
    );

    expect(lastFrame()).toContain('Sin resultados para estos filtros');
  });

  it('status:success, total:45, page:1, pageSize:20, 20 hits produce cabecera exacta "Página 2/3 · 45 resultados"', () => {
    const hits = Array.from({ length: 20 }, (_, i) => makeHit(`h${i}`));
    const { lastFrame } = render(
      <ResultsPanel
        results={makeResults({ status: 'success', total: 45, page: 1, pageSize: 20, hits })}
        isFocused={false}
        maxRows={20}
      />,
    );

    expect(lastFrame()).toContain('Página 2/3 · 45 resultados');
  });

  it('cada fila muestra id + resumen via summarizeHit; la fila en selectedIndex lleva el marcador ">"', () => {
    const hits = [makeHit('id-a', { level: 'ERROR' }), makeHit('id-b', { level: 'INFO' }), makeHit('id-c', { level: 'WARN' })];
    const { lastFrame } = render(
      <ResultsPanel
        results={makeResults({ status: 'success', total: 3, pageSize: 20, hits, selectedIndex: 1 })}
        isFocused={true}
        maxRows={10}
      />,
    );

    const frame = lastFrame() ?? '';
    expect(frame).toContain('id-a');
    expect(frame).toContain('id-b');
    expect(frame).toContain('id-c');
    expect(frame).toContain('level=INFO');

    expect(frame).toContain('> id-b');
    expect(frame).not.toContain('> id-a');
    expect(frame).not.toContain('> id-c');
  });

  it('con hits.length mayor que maxRows, solo se renderizan maxRows filas', () => {
    const hits = Array.from({ length: 5 }, (_, i) => makeHit(`row${i}`));
    const { lastFrame } = render(
      <ResultsPanel
        results={makeResults({ status: 'success', total: 5, pageSize: 20, hits })}
        isFocused={false}
        maxRows={3}
      />,
    );

    const frame = lastFrame() ?? '';
    expect(frame).toContain('row0');
    expect(frame).toContain('row1');
    expect(frame).toContain('row2');
    expect(frame).not.toContain('row3');
    expect(frame).not.toContain('row4');
  });
});
