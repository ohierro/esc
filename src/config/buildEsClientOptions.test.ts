import { Client } from '@elastic/elasticsearch';
import { describe, expect, it } from 'vitest';
import type { AppConfig } from './AppConfig';
import { buildEsAuthOptions, buildEsClientOptions } from './buildEsClientOptions';

function makeConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    esUrl: 'http://localhost:9200',
    esUsername: undefined,
    esPassword: undefined,
    esApiKey: undefined,
    pageSize: 20,
    requestTimeoutMs: 5000,
    defaultDateField: '@timestamp',
    ...overrides,
  };
}

describe('buildEsAuthOptions', () => {
  it("con esApiKey:'k', esUsername:'u', esPassword:'p' devuelve solo apiKey:'k'", () => {
    const options = buildEsAuthOptions({ esApiKey: 'k', esUsername: 'u', esPassword: 'p' });

    expect(options).toEqual({ apiKey: 'k' });
    expect(options).not.toHaveProperty('username');
    expect(options).not.toHaveProperty('password');
  });

  it("con esUsername:'u', esPassword:'p' (sin esApiKey) devuelve username:'u', password:'p'", () => {
    expect(buildEsAuthOptions({ esUsername: 'u', esPassword: 'p' })).toEqual({ username: 'u', password: 'p' });
  });

  it('sin ninguno de los tres devuelve un objeto vacio', () => {
    expect(buildEsAuthOptions({})).toEqual({});
  });

  it("con solo esUsername:'u' (sin password) devuelve un objeto vacio", () => {
    expect(buildEsAuthOptions({ esUsername: 'u' })).toEqual({});
  });
});

describe('buildEsClientOptions', () => {
  it("con esUrl, requestTimeoutMs:3000 y esApiKey:'k' devuelve node/requestTimeout y auth anidado", () => {
    const config = makeConfig({ esUrl: 'http://es:9200', requestTimeoutMs: 3000, esApiKey: 'k' });

    const options = buildEsClientOptions(config);

    expect(options).toEqual({ node: 'http://es:9200', requestTimeout: 3000, auth: { apiKey: 'k' } });
  });

  it("con esUsername:'u' y esPassword:'p' (sin esApiKey) devuelve auth anidado con username/password", () => {
    const config = makeConfig({ esUsername: 'u', esPassword: 'p' });

    const options = buildEsClientOptions(config);

    expect(options).toEqual({
      node: 'http://localhost:9200',
      requestTimeout: 5000,
      auth: { username: 'u', password: 'p' },
    });
  });

  it('sin credenciales configuradas omite la clave auth por completo (no auth: {})', () => {
    const options = buildEsClientOptions(makeConfig());

    expect(options).toEqual({ node: 'http://localhost:9200', requestTimeout: 5000 });
    expect(options).not.toHaveProperty('auth');
  });

  /**
   * Regresion del bug real de produccion: el Client oficial de @elastic/elasticsearch descarta en
   * silencio las credenciales si no llegan anidadas bajo `auth` (comprobado empiricamente: un
   * spread plano { node, apiKey } no produce cabecera `authorization`). Un test que solo comprueba
   * la forma del objeto devuelto no habria cazado esto, asi que aqui se instancia un Client real
   * (sin conectar a ninguna red) y se inspecciona la cabecera que de verdad enviaria.
   */
  describe('cabecera authorization del Client real construido con estas opciones', () => {
    it("con esApiKey:'SECRETO' el Client envia 'authorization: ApiKey SECRETO'", () => {
      const config = makeConfig({ esApiKey: 'SECRETO' });

      const client = new Client(buildEsClientOptions(config));

      expect(client.connectionPool.connections[0]?.headers?.authorization).toBe('ApiKey SECRETO');
    });

    it("con esUsername:'user' y esPassword:'pass' el Client envia 'authorization: Basic <base64>'", () => {
      const config = makeConfig({ esUsername: 'user', esPassword: 'pass' });

      const client = new Client(buildEsClientOptions(config));

      const expected = `Basic ${Buffer.from('user:pass').toString('base64')}`;
      expect(client.connectionPool.connections[0]?.headers?.authorization).toBe(expected);
    });

    it('sin credenciales configuradas el Client no envia ninguna cabecera authorization', () => {
      const client = new Client(buildEsClientOptions(makeConfig()));

      expect(client.connectionPool.connections[0]?.headers?.authorization).toBeUndefined();
    });
  });
});
