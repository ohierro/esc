export interface AppConfig {
  esUrl: string;
  esUsername?: string;
  esPassword?: string;
  esApiKey?: string;
  pageSize: number;
  requestTimeoutMs: number;
  defaultDateField: string;
}

export const DEFAULT_APP_CONFIG: AppConfig = {
  esUrl: 'http://localhost:9200',
  esUsername: undefined,
  esPassword: undefined,
  esApiKey: undefined,
  pageSize: 20,
  requestTimeoutMs: 5000,
  defaultDateField: '@timestamp',
};

/** Se lanza cuando el fichero de config es JSON invalido o algun valor no cumple sus invariantes. */
export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}
