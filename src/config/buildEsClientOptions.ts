import type { AppConfig } from './AppConfig';

export type EsAuthOptions = { apiKey: string } | { username: string; password: string } | Record<string, never>;

/**
 * BUG DE PRODUCCION (2026-07-31): el cliente instalado es `@elastic/elasticsearch@9.4.3`, que por
 * defecto anuncia `compatible-with=9` en las cabeceras `accept`/`content-type`. El servidor del
 * usuario es un cluster Elasticsearch 8.x, que responde con `media_type_header_exception` /
 * `status_exception: Accept version must be either version 8 or 7, but found 9` y rechaza la
 * peticion. Decision explicita del usuario: mantener el cliente en la version 9 (no downgrade) y
 * forzar aqui, en el unico punto donde se componen las `ClientOptions`, unas cabeceras que
 * declaran compatibilidad con la version 8 del servidor. Este valor queda deliberadamente
 * hardcodeado (no configurable por variable de entorno: el usuario descarto esa opcion) para que
 * quede aislado en un solo sitio, facil de localizar y de borrar el dia que el servidor se
 * actualice a la version 9 (momento en el que esta constante y su uso en `buildEsClientOptions`
 * deben eliminarse).
 */
const ES_SERVER_COMPATIBLE_VERSION_HEADERS = {
  accept: 'application/vnd.elasticsearch+json; compatible-with=8',
  'content-type': 'application/vnd.elasticsearch+json; compatible-with=8',
} as const;

/**
 * Forma que espera el Client oficial (`@elastic/elasticsearch`): las credenciales van anidadas
 * bajo `auth` (ver `ClientOptions.auth?: BasicAuth | ApiKeyAuth | BearerAuth` en
 * node_modules/@elastic/elasticsearch/lib/client.d.ts). Sin credenciales, la clave `auth` se omite
 * por completo (no `auth: {}`): el cliente descarta en silencio cualquier propiedad de
 * autenticacion que no vaya anidada ahi, sin avisar ni fallar. `headers` lleva siempre las
 * cabeceras de compatibilidad de version forzada (ver ES_SERVER_COMPATIBLE_VERSION_HEADERS).
 */
export type EsClientOptions =
  | { node: string; requestTimeout: number; headers: typeof ES_SERVER_COMPATIBLE_VERSION_HEADERS; auth: { apiKey: string } }
  | {
      node: string;
      requestTimeout: number;
      headers: typeof ES_SERVER_COMPATIBLE_VERSION_HEADERS;
      auth: { username: string; password: string };
    }
  | { node: string; requestTimeout: number; headers: typeof ES_SERVER_COMPATIBLE_VERSION_HEADERS };

/** Si esApiKey esta presente tiene prioridad sobre esUsername/esPassword. Auth incompleta se descarta. */
export function buildEsAuthOptions(cfg: Pick<AppConfig, 'esApiKey' | 'esUsername' | 'esPassword'>): EsAuthOptions {
  if (cfg.esApiKey !== undefined && cfg.esApiKey !== '') {
    return { apiKey: cfg.esApiKey };
  }

  if (cfg.esUsername !== undefined && cfg.esUsername !== '' && cfg.esPassword !== undefined && cfg.esPassword !== '') {
    return { username: cfg.esUsername, password: cfg.esPassword };
  }

  return {};
}

/**
 * Forma resultante: { node, requestTimeout, headers, auth: { ... } }, con `auth` anidado y omitido
 * cuando no hay credenciales, y `headers` forzando compatible-with=8 (ver comentario junto a
 * ES_SERVER_COMPATIBLE_VERSION_HEADERS).
 */
export function buildEsClientOptions(cfg: AppConfig): EsClientOptions {
  const base = {
    node: cfg.esUrl,
    requestTimeout: cfg.requestTimeoutMs,
    headers: ES_SERVER_COMPATIBLE_VERSION_HEADERS,
  };
  const authOptions = buildEsAuthOptions(cfg);

  if ('apiKey' in authOptions) {
    return { ...base, auth: { apiKey: authOptions.apiKey } };
  }

  if ('username' in authOptions) {
    return { ...base, auth: { username: authOptions.username, password: authOptions.password } };
  }

  return base;
}
