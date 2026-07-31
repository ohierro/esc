import { Client } from '@elastic/elasticsearch';
import { describe, expect, it } from 'vitest';
import type { AppConfig } from './AppConfig';
import { buildEsAuthOptions, buildEsClientOptions } from './buildEsClientOptions';

// Cabeceras que fuerza buildEsClientOptions para el bug de compatible-with=9 vs 8 (ver comentario
// junto a ES_SERVER_COMPATIBLE_VERSION_HEADERS en buildEsClientOptions.ts).
const EXPECTED_COMPAT_HEADERS = {
  accept: 'application/vnd.elasticsearch+json; compatible-with=8',
  'content-type': 'application/vnd.elasticsearch+json; compatible-with=8',
};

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

    expect(options).toEqual({
      node: 'http://es:9200',
      requestTimeout: 3000,
      headers: EXPECTED_COMPAT_HEADERS,
      auth: { apiKey: 'k' },
    });
  });

  it("con esUsername:'u' y esPassword:'p' (sin esApiKey) devuelve auth anidado con username/password", () => {
    const config = makeConfig({ esUsername: 'u', esPassword: 'p' });

    const options = buildEsClientOptions(config);

    expect(options).toEqual({
      node: 'http://localhost:9200',
      requestTimeout: 5000,
      headers: EXPECTED_COMPAT_HEADERS,
      auth: { username: 'u', password: 'p' },
    });
  });

  it('sin credenciales configuradas omite la clave auth por completo (no auth: {})', () => {
    const options = buildEsClientOptions(makeConfig());

    expect(options).toEqual({
      node: 'http://localhost:9200',
      requestTimeout: 5000,
      headers: EXPECTED_COMPAT_HEADERS,
    });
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

  /**
   * Regresion del bug de produccion (2026-07-31): el cliente `@elastic/elasticsearch@9.4.3`
   * anuncia por defecto `compatible-with=9`, pero el servidor del usuario es un cluster
   * Elasticsearch 8.x que rechaza esa version con `media_type_header_exception`. Como con el bug
   * de autenticacion de esta misma iteracion, un test que solo comprobara la forma del objeto
   * devuelto por `buildEsClientOptions` no habria detectado si esas cabeceras llegan de verdad al
   * Client: aqui se instancia un Client real (sin red) y se inspeccionan las cabeceras `accept`/
   * `content-type` que efectivamente enviaria, igual que se hace arriba con `authorization`.
   */
  describe('cabeceras accept/content-type del Client real construido con estas opciones', () => {
    it('el Client anuncia compatible-with=8 en accept y en content-type', () => {
      const client = new Client(buildEsClientOptions(makeConfig()));

      const headers = client.connectionPool.connections[0]?.headers;
      expect(headers?.accept).toBe('application/vnd.elasticsearch+json; compatible-with=8');
      expect(headers?.['content-type']).toBe('application/vnd.elasticsearch+json; compatible-with=8');
    });

    it('con esApiKey configurada, las cabeceras compatible-with=8 conviven con authorization (no la sustituyen)', () => {
      const config = makeConfig({ esApiKey: 'SECRETO' });

      const client = new Client(buildEsClientOptions(config));

      const headers = client.connectionPool.connections[0]?.headers;
      expect(headers?.authorization).toBe('ApiKey SECRETO');
      expect(headers?.accept).toBe('application/vnd.elasticsearch+json; compatible-with=8');
      expect(headers?.['content-type']).toBe('application/vnd.elasticsearch+json; compatible-with=8');
    });
  });
});
