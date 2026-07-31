import type { AppConfig } from './AppConfig';

export type EsAuthOptions = { apiKey: string } | { username: string; password: string } | Record<string, never>;

/**
 * Forma que espera el Client oficial (`@elastic/elasticsearch`): las credenciales van anidadas
 * bajo `auth` (ver `ClientOptions.auth?: BasicAuth | ApiKeyAuth | BearerAuth` en
 * node_modules/@elastic/elasticsearch/lib/client.d.ts). Sin credenciales, la clave `auth` se omite
 * por completo (no `auth: {}`): el cliente descarta en silencio cualquier propiedad de
 * autenticacion que no vaya anidada ahi, sin avisar ni fallar.
 */
export type EsClientOptions =
  | { node: string; requestTimeout: number; auth: { apiKey: string } }
  | { node: string; requestTimeout: number; auth: { username: string; password: string } }
  | { node: string; requestTimeout: number };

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

/** Forma resultante: { node, requestTimeout, auth: { ... } }, con `auth` anidado y omitido cuando no hay credenciales. */
export function buildEsClientOptions(cfg: AppConfig): EsClientOptions {
  const base = { node: cfg.esUrl, requestTimeout: cfg.requestTimeoutMs };
  const authOptions = buildEsAuthOptions(cfg);

  if ('apiKey' in authOptions) {
    return { ...base, auth: { apiKey: authOptions.apiKey } };
  }

  if ('username' in authOptions) {
    return { ...base, auth: { username: authOptions.username, password: authOptions.password } };
  }

  return base;
}
