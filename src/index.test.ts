import { describe, expect, it, vi, beforeEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DEFAULT_APP_CONFIG } from './config/AppConfig';
import { loadConfig } from './config/loadConfig';
import { createInitialState } from './state/appState';
import { RealEsClient } from './es/RealEsClient';

// vi.mock se hoistea por encima de los imports: sustituye Client (para poder espiar con que
// opciones se construye) conservando el resto real del modulo (errors, usados por RealEsClient).
const { capturedClientOptions } = vi.hoisted(() => ({
  capturedClientOptions: [] as unknown[],
}));

vi.mock('@elastic/elasticsearch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@elastic/elasticsearch')>();
  class ClientMock {
    constructor(options: unknown) {
      capturedClientOptions.push(options);
    }
  }
  return { ...actual, Client: ClientMock };
});

const {
  readConfigFileContents,
  loadConfigOrReportError,
  createEsClientFromConfig,
  buildInitialStateFromConfig,
  ensureStdinSupportsRawMode,
} = await import('./index');

describe('readConfigFileContents', () => {
  it('sin esconsole.config.json en el cwd devuelve undefined', () => {
    const cwd = mkdtempSync(path.join(tmpdir(), 'esconsole-test-'));
    try {
      expect(readConfigFileContents(cwd)).toBeUndefined();
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('con esconsole.config.json presente devuelve su contenido tal cual', () => {
    const cwd = mkdtempSync(path.join(tmpdir(), 'esconsole-test-'));
    try {
      const contents = JSON.stringify({ esUrl: 'http://file:9200' });
      writeFileSync(path.join(cwd, 'esconsole.config.json'), contents, 'utf8');

      expect(readConfigFileContents(cwd)).toBe(contents);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
});

describe('loadConfigOrReportError', () => {
  it('con configuracion valida devuelve el AppConfig de loadConfig, sin tocar stderr/exitCode', () => {
    const writeStderr = vi.fn();
    const setExitCode = vi.fn();

    const config = loadConfigOrReportError({}, undefined, { writeStderr, setExitCode });

    expect(config).toEqual(loadConfig({}));
    expect(writeStderr).not.toHaveBeenCalled();
    expect(setExitCode).not.toHaveBeenCalled();
  });

  it(
    'con JSON invalido en esconsole.config.json escribe un mensaje claro por stderr, fija ' +
      'exitCode=1 y devuelve undefined sin lanzar (sin intentar montar Ink)',
    () => {
      const writeStderr = vi.fn();
      const setExitCode = vi.fn();

      const result = loadConfigOrReportError({}, 'no-es-json', { writeStderr, setExitCode });

      expect(result).toBeUndefined();
      expect(setExitCode).toHaveBeenCalledExactlyOnceWith(1);
      expect(writeStderr).toHaveBeenCalledTimes(1);
      const [message] = writeStderr.mock.calls[0] as [string];
      expect(message).toContain('esconsole.config.json contiene JSON inválido');
    },
  );

  it('con ESCONSOLE_PAGE_SIZE invalido (no positivo) tambien reporta el error por stderr/exitCode=1', () => {
    const writeStderr = vi.fn();
    const setExitCode = vi.fn();

    const result = loadConfigOrReportError({ ESCONSOLE_PAGE_SIZE: '-3' }, undefined, {
      writeStderr,
      setExitCode,
    });

    expect(result).toBeUndefined();
    expect(setExitCode).toHaveBeenCalledExactlyOnceWith(1);
    expect(writeStderr).toHaveBeenCalledTimes(1);
  });
});

describe('createEsClientFromConfig', () => {
  beforeEach(() => {
    capturedClientOptions.length = 0;
  });

  it('devuelve una instancia de RealEsClient', () => {
    const esClient = createEsClientFromConfig(DEFAULT_APP_CONFIG);
    expect(esClient).toBeInstanceOf(RealEsClient);
  });

  it('con requestTimeoutMs:3000 el objeto pasado a new Client(...) incluye requestTimeout:3000', () => {
    createEsClientFromConfig({ ...DEFAULT_APP_CONFIG, requestTimeoutMs: 3000 });

    expect(capturedClientOptions).toHaveLength(1);
    expect(capturedClientOptions[0]).toMatchObject({
      node: DEFAULT_APP_CONFIG.esUrl,
      requestTimeout: 3000,
    });
  });
});

describe('buildInitialStateFromConfig', () => {
  it(
    'con pageSize:50 (obtenido de loadConfig con ESCONSOLE_PAGE_SIZE=50) el initialState tiene ' +
      'results.pageSize===50: falla si createInitialState(20) quedara hardcodeado',
    () => {
      const config = loadConfig({ ESCONSOLE_PAGE_SIZE: '50' });
      expect(config.pageSize).toBe(50);

      const initialState = buildInitialStateFromConfig(config);

      expect(initialState.results.pageSize).toBe(50);
      expect(initialState).toEqual(createInitialState(50));
    },
  );

  it('con pageSize por defecto (20) produce el mismo resultado que createInitialState(20)', () => {
    const initialState = buildInitialStateFromConfig(DEFAULT_APP_CONFIG);
    expect(initialState).toEqual(createInitialState(20));
  });
});

describe('ensureStdinSupportsRawMode', () => {
  function makeFakeStdin(overrides: Partial<NodeJS.ReadStream> = {}): NodeJS.ReadStream {
    return { isTTY: false, ...overrides } as NodeJS.ReadStream;
  }

  it('con isTTY:false y sin setRawMode, parchea isTTY a true y anade un setRawMode que no lanza', () => {
    const stdin = makeFakeStdin();
    expect(stdin.setRawMode).toBeUndefined();

    ensureStdinSupportsRawMode(stdin);

    expect(stdin.isTTY).toBe(true);
    expect(typeof stdin.setRawMode).toBe('function');
    expect(() => stdin.setRawMode(true)).not.toThrow();
  });

  it('con isTTY ya true, no modifica un setRawMode real ya presente', () => {
    const realSetRawMode = vi.fn();
    const stdin = makeFakeStdin({ isTTY: true, setRawMode: realSetRawMode });

    ensureStdinSupportsRawMode(stdin);

    expect(stdin.isTTY).toBe(true);
    expect(stdin.setRawMode).toBe(realSetRawMode);
  });
});
