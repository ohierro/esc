import { describe, expect, it } from 'vitest';
import { ConfigError } from './AppConfig';
import { loadConfig } from './loadConfig';

describe('loadConfig', () => {
  it('con env vacio devuelve exactamente los defaults documentados', () => {
    expect(loadConfig({})).toEqual({
      esUrl: 'http://localhost:9200',
      esUsername: undefined,
      esPassword: undefined,
      esApiKey: undefined,
      pageSize: 20,
      requestTimeoutMs: 5000,
      defaultDateField: '@timestamp',
    });
  });

  it("con ESCONSOLE_ES_URL='http://es:9200' y ESCONSOLE_PAGE_SIZE='50' devuelve esos valores, resto defaults", () => {
    const config = loadConfig({ ESCONSOLE_ES_URL: 'http://es:9200', ESCONSOLE_PAGE_SIZE: '50' });

    expect(config.esUrl).toBe('http://es:9200');
    expect(config.pageSize).toBe(50);
    expect(config.esUsername).toBeUndefined();
    expect(config.esPassword).toBeUndefined();
    expect(config.esApiKey).toBeUndefined();
    expect(config.requestTimeoutMs).toBe(5000);
    expect(config.defaultDateField).toBe('@timestamp');
  });

  it('con fichero con esUrl:"http://file:9200" devuelve ese esUrl', () => {
    const config = loadConfig({}, JSON.stringify({ esUrl: 'http://file:9200' }));

    expect(config.esUrl).toBe('http://file:9200');
  });

  it('con fichero y env definiendo el mismo campo, gana el env', () => {
    const config = loadConfig(
      { ESCONSOLE_ES_URL: 'http://env:9200' },
      JSON.stringify({ esUrl: 'http://file:9200' }),
    );

    expect(config.esUrl).toBe('http://env:9200');
  });

  it("con fileContents='no-es-json' lanza ConfigError", () => {
    expect(() => loadConfig({}, 'no-es-json')).toThrow(ConfigError);
  });

  it('el mensaje de ConfigError por JSON invalido usa el literal acentuado "inválido"', () => {
    expect(() => loadConfig({}, 'no-es-json')).toThrow('esconsole.config.json contiene JSON inválido');
  });

  it("con ESCONSOLE_PAGE_SIZE='-3' lanza ConfigError", () => {
    expect(() => loadConfig({ ESCONSOLE_PAGE_SIZE: '-3' })).toThrow(ConfigError);
  });

  it("con ESCONSOLE_ES_URL='no-es-una-url' no lanza y devuelve esUrl tal cual (no valida formato de URL)", () => {
    const config = loadConfig({ ESCONSOLE_ES_URL: 'no-es-una-url' });

    expect(config.esUrl).toBe('no-es-una-url');
  });
});
