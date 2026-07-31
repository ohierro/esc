import { describe, expect, it } from 'vitest';
import { render } from 'ink-testing-library';
import { FiltersPanel } from './FiltersPanel';
import { createInitialState } from '../state/appState';
import type { FiltersState } from '../state/appState';

function makeFilters(overrides: Partial<FiltersState> = {}): FiltersState {
  return { ...createInitialState(20).filters, ...overrides };
}

describe('FiltersPanel', () => {
  it('queryText vacio produce "Texto: (vacío)"', () => {
    const { lastFrame } = render(
      <FiltersPanel filters={makeFilters({ queryText: '' })} isFocused={false} />,
    );

    expect(lastFrame()).toContain('Texto: (vacío)');
  });

  it("queryText:'error' produce \"Texto: error\"", () => {
    const { lastFrame } = render(
      <FiltersPanel filters={makeFilters({ queryText: 'error' })} isFocused={false} />,
    );

    expect(lastFrame()).toContain('Texto: error');
  });

  it('dateRange con from y to vacios produce "Rango: * -> *"', () => {
    const { lastFrame } = render(
      <FiltersPanel filters={makeFilters({ dateRange: { from: '', to: '' } })} isFocused={false} />,
    );

    expect(lastFrame()).toContain('Rango: * -> *');
  });

  it("dateRange con from:'now-1h', to:'' produce \"Rango: now-1h -> *\"", () => {
    const { lastFrame } = render(
      <FiltersPanel filters={makeFilters({ dateRange: { from: 'now-1h', to: '' } })} isFocused={false} />,
    );

    expect(lastFrame()).toContain('Rango: now-1h -> *');
  });

  it('termFilters vacio produce "Campos: (ninguno)"', () => {
    const { lastFrame } = render(
      <FiltersPanel filters={makeFilters({ termFilters: [] })} isFocused={false} />,
    );

    expect(lastFrame()).toContain('Campos: (ninguno)');
  });

  it('2 termFilters producen "Campos: a=1, b=2"', () => {
    const { lastFrame } = render(
      <FiltersPanel
        filters={makeFilters({
          termFilters: [
            { field: 'a', value: '1' },
            { field: 'b', value: '2' },
          ],
        })}
        isFocused={false}
      />,
    );

    expect(lastFrame()).toContain('Campos: a=1, b=2');
  });

  it('focusedRow:0, isFocused:true antepone ">" solo a la linea "Texto:"', () => {
    const { lastFrame } = render(
      <FiltersPanel filters={makeFilters({ focusedRow: 0 })} isFocused={true} />,
    );

    const frame = lastFrame() ?? '';
    expect(frame).toContain('> Texto:');
    expect(frame).not.toContain('> Rango:');
    expect(frame).not.toContain('> Campos:');
  });

  it('focusedRow:2, isFocused:true mueve el marcador a "Campos:" (detecta mutaciones del indice de fila)', () => {
    const { lastFrame } = render(
      <FiltersPanel filters={makeFilters({ focusedRow: 2 })} isFocused={true} />,
    );

    const frame = lastFrame() ?? '';
    expect(frame).toContain('> Campos:');
    expect(frame).not.toContain('> Texto:');
    expect(frame).not.toContain('> Rango:');
  });

  it("editingField:'termAdd', draft:'serv' muestra el draft en curso", () => {
    const { lastFrame } = render(
      <FiltersPanel filters={makeFilters({ editingField: 'termAdd', draft: 'serv' })} isFocused={true} />,
    );

    expect(lastFrame()).toContain('serv');
  });

  it('sin editingField no muestra ninguna linea de edicion', () => {
    const { lastFrame } = render(
      <FiltersPanel filters={makeFilters({ editingField: null, draft: '' })} isFocused={true} />,
    );

    expect(lastFrame()).not.toContain('Editando');
  });

  it("validationError:'formato esperado campo=valor' aparece literalmente", () => {
    const { lastFrame } = render(
      <FiltersPanel
        filters={makeFilters({ editingField: 'termAdd', validationError: 'formato esperado campo=valor' })}
        isFocused={true}
      />,
    );

    expect(lastFrame()).toContain('formato esperado campo=valor');
  });

  it("validationError:'formato de fecha invalido (usa ISO-8601 o now-Nm/Nh/Nd)' aparece literalmente", () => {
    const { lastFrame } = render(
      <FiltersPanel
        filters={makeFilters({
          editingField: 'dateFrom',
          validationError: 'formato de fecha invalido (usa ISO-8601 o now-Nm/Nh/Nd)',
        })}
        isFocused={true}
      />,
    );

    expect(lastFrame()).toContain('formato de fecha invalido (usa ISO-8601 o now-Nm/Nh/Nd)');
  });
});
