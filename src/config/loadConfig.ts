import type { AppConfig } from './AppConfig';
import { ConfigError, DEFAULT_APP_CONFIG } from './AppConfig';

export type EnvRecord = Record<string, string | undefined>;

function parseFileContents(fileContents: string | undefined): Partial<AppConfig> {
  if (fileContents === undefined) return {};

  let parsed: unknown;
  try {
    parsed = JSON.parse(fileContents);
  } catch {
    throw new ConfigError('esconsole.config.json contiene JSON inválido');
  }

  if (typeof parsed !== 'object' || parsed === null) {
    throw new ConfigError('esconsole.config.json debe contener un objeto JSON');
  }

  return parsed as Partial<AppConfig>;
}

function assertPositiveInteger(value: number, fieldName: string): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new ConfigError(`${fieldName} debe ser un entero positivo`);
  }
  return value;
}

function resolvePageSize(envValue: string | undefined, fileValue: number | undefined): number {
  if (envValue !== undefined) {
    return assertPositiveInteger(Number(envValue), 'ESCONSOLE_PAGE_SIZE');
  }
  if (fileValue !== undefined) {
    return assertPositiveInteger(fileValue, 'pageSize (fichero de config)');
  }
  return DEFAULT_APP_CONFIG.pageSize;
}

function resolveRequestTimeoutMs(envValue: string | undefined, fileValue: number | undefined): number {
  if (envValue !== undefined) return Number(envValue);
  if (fileValue !== undefined) return fileValue;
  return DEFAULT_APP_CONFIG.requestTimeoutMs;
}

/**
 * Puro. Precedencia: env > fichero esconsole.config.json (cwd, opcional) > defaults.
 * No valida el formato de esUrl: cualquier string se acepta tal cual.
 */
export function loadConfig(env: EnvRecord, fileContents?: string): AppConfig {
  const fromFile = parseFileContents(fileContents);

  return {
    esUrl: env.ESCONSOLE_ES_URL ?? fromFile.esUrl ?? DEFAULT_APP_CONFIG.esUrl,
    esUsername: env.ESCONSOLE_ES_USERNAME ?? fromFile.esUsername ?? DEFAULT_APP_CONFIG.esUsername,
    esPassword: env.ESCONSOLE_ES_PASSWORD ?? fromFile.esPassword ?? DEFAULT_APP_CONFIG.esPassword,
    esApiKey: env.ESCONSOLE_ES_API_KEY ?? fromFile.esApiKey ?? DEFAULT_APP_CONFIG.esApiKey,
    pageSize: resolvePageSize(env.ESCONSOLE_PAGE_SIZE, fromFile.pageSize),
    requestTimeoutMs: resolveRequestTimeoutMs(env.ESCONSOLE_REQUEST_TIMEOUT_MS, fromFile.requestTimeoutMs),
    defaultDateField:
      env.ESCONSOLE_DEFAULT_DATE_FIELD ?? fromFile.defaultDateField ?? DEFAULT_APP_CONFIG.defaultDateField,
  };
}
