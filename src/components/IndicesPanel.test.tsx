import { describe, expect, it } from 'vitest';
import { render } from 'ink-testing-library';
import { Box } from 'ink';
import { IndicesPanel } from './IndicesPanel';
import type { IndexInfo } from '../es/types';

const items: IndexInfo[] = [
  { name: 'alpha', docsCount: 10, health: 'green' },
  { name: 'beta', docsCount: 20, health: 'yellow' },
  { name: 'gamma', docsCount: 30, health: 'red' },
];

describe('IndicesPanel', () => {
  it('status:loading muestra "Cargando índices..."', () => {
    const { lastFrame } = render(
      <IndicesPanel items={[]} selectedIndex={0} status="loading" error={null} isFocused={false} />,
    );

    expect(lastFrame()).toContain('Cargando índices...');
  });

  it('status:error muestra "Error: boom" y "r para reintentar"', () => {
    const { lastFrame } = render(
      <IndicesPanel items={[]} selectedIndex={0} status="error" error="boom" isFocused={false} />,
    );

    const frame = lastFrame();
    expect(frame).toContain('Error: boom');
    expect(frame).toContain('r para reintentar');
  });

  it('status:success con items vacio muestra "No hay índices disponibles"', () => {
    const { lastFrame } = render(
      <IndicesPanel items={[]} selectedIndex={0} status="success" error={null} isFocused={false} />,
    );

    expect(lastFrame()).toContain('No hay índices disponibles');
  });

  it('status:success con 3 indices y selectedIndex:1 muestra los 3 nombres y el marcador ">" solo en la posicion 1', () => {
    const { lastFrame } = render(
      <IndicesPanel items={items} selectedIndex={1} status="success" error={null} isFocused={true} />,
    );

    const frame = lastFrame() ?? '';

    for (const item of items) {
      expect(frame).toContain(item.name);
    }

    // El marcador precede inmediatamente al nombre seleccionado (beta) y a ningun otro.
    expect(frame).toContain('> beta');
    expect(frame).not.toContain('> alpha');
    expect(frame).not.toContain('> gamma');
  });

  it('status:success con selectedIndex:0 mueve el marcador a la primera fila (detecta mutaciones del indice)', () => {
    const { lastFrame } = render(
      <IndicesPanel items={items} selectedIndex={0} status="success" error={null} isFocused={true} />,
    );

    const frame = lastFrame() ?? '';

    expect(frame).toContain('> alpha');
    expect(frame).not.toContain('> beta');
    expect(frame).not.toContain('> gamma');
  });

  /**
   * Regresion del bug de produccion: el Box con borde no llevaba width, asi que se encogia al
   * contenido y el recuadro cambiaba de ancho segun llegaban los datos. Se renderiza el panel en
   * dos estados de contenido muy distintos (loading, con texto corto, vs. success con nombres de
   * indice largos) dentro de un contenedor de ancho fijo conocido (30) y se comprueba que la linea
   * de borde superior mide siempre esos 30 caracteres en ambos casos. Este test falla si se quita
   * el width="100%" del Box con borde.
   */
  it('el ancho de la linea de borde es estable (30 columnas) en loading y en success con nombres largos', () => {
    const CONTAINER_WIDTH = 30;

    const { lastFrame: loadingFrame } = render(
      <Box width={CONTAINER_WIDTH}>
        <IndicesPanel items={[]} selectedIndex={0} status="loading" error={null} isFocused={false} />
      </Box>,
    );
    const longItems: IndexInfo[] = [
      { name: 'indice-con-un-nombre-muy-largo-de-verdad', docsCount: 123456, health: 'green' },
    ];
    const { lastFrame: successFrame } = render(
      <Box width={CONTAINER_WIDTH}>
        <IndicesPanel items={longItems} selectedIndex={0} status="success" error={null} isFocused={false} />
      </Box>,
    );

    const loadingBorderLine = (loadingFrame() ?? '').split('\n')[0] ?? '';
    const successBorderLine = (successFrame() ?? '').split('\n')[0] ?? '';

    expect(loadingBorderLine.length).toBe(CONTAINER_WIDTH);
    expect(successBorderLine.length).toBe(CONTAINER_WIDTH);
    expect(loadingBorderLine.length).toBe(successBorderLine.length);
  });
});
