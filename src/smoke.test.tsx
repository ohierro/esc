import { describe, expect, it } from 'vitest';
import { Text } from 'ink';
import { render } from 'ink-testing-library';

describe('smoke: cadena Ink + Vitest + JSX', () => {
  it('renderiza <Text>hola</Text> y lastFrame() contiene "hola"', () => {
    const { lastFrame } = render(<Text>hola</Text>);

    expect(lastFrame()).toContain('hola');
  });
});
