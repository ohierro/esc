/** ECONNREFUSED/timeout/no-living-connections */
export class EsConnectionError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'EsConnectionError';
  }
}

/** cualquier otro error (4xx, parse, etc.) */
export class EsQueryError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'EsQueryError';
  }
}
