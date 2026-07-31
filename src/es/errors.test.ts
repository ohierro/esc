import { describe, expect, it } from 'vitest';
import { EsConnectionError, EsQueryError } from './errors';

describe('EsConnectionError', () => {
  it('new EsConnectionError("x") es instancia de Error y conserva el mensaje', () => {
    const error = new EsConnectionError('x');

    expect(error instanceof Error).toBe(true);
    expect(error.message).toBe('x');
  });
});

describe('EsQueryError', () => {
  it('new EsQueryError("x") es instancia de Error y conserva el mensaje', () => {
    const error = new EsQueryError('x');

    expect(error instanceof Error).toBe(true);
    expect(error.message).toBe('x');
  });
});
