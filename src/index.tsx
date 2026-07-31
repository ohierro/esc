#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@elastic/elasticsearch';
import { render } from 'ink';
import { App } from './components/App';
import type { TerminalSize } from './components/App';
import { RealEsClient } from './es/RealEsClient';
import type { AppConfig } from './config/AppConfig';
import { loadConfig } from './config/loadConfig';
import type { EnvRecord } from './config/loadConfig';
import { buildEsClientOptions } from './config/buildEsClientOptions';
import { createInitialState } from './state/appState';
import type { AppState } from './state/appState';

const CONFIG_FILE_NAME = 'esconsole.config.json';

/**
 * Lee esconsole.config.json del cwd (I/O minimo, sin parsear ni validar su contenido: eso ocurre
 * en loadConfig, T5, para no duplicar esa logica aqui). Devuelve undefined si el fichero no
 * existe; relanza cualquier otro error de lectura (permisos, etc.), que no es el caso cubierto por
 * el criterio de "JSON invalido" de T17.
 */
export function readConfigFileContents(cwd: string): string | undefined {
  const filePath = path.join(cwd, CONFIG_FILE_NAME);
  try {
    return readFileSync(filePath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

/** Dependencias de E/S de loadConfigOrReportError, inyectables para poder testear sin tocar el
 * process real (ni sus stderr/exitCode reales) ni intentar montar Ink. */
export interface ConfigReportIo {
  writeStderr: (chunk: string) => void;
  setExitCode: (code: number) => void;
}

const defaultConfigReportIo: ConfigReportIo = {
  writeStderr: (chunk) => {
    process.stderr.write(chunk);
  },
  setExitCode: (code) => {
    process.exitCode = code;
  },
};

/**
 * Envuelve loadConfig (T5, pura) para el arranque real: extraida del render para poder testearla
 * de forma aislada. Un fichero de config con JSON invalido (o cualquier otro ConfigError, p. ej.
 * ESCONSOLE_PAGE_SIZE no positivo) produce un mensaje claro por stderr y exitCode=1 via `io`
 * (reales por defecto, sustituibles en tests), y devuelve undefined sin lanzar y sin llegar a
 * intentar montar Ink: el llamador (main) debe comprobar ese undefined y retornar sin renderizar.
 */
export function loadConfigOrReportError(
  env: EnvRecord,
  fileContents: string | undefined,
  io: ConfigReportIo = defaultConfigReportIo,
): AppConfig | undefined {
  try {
    return loadConfig(env, fileContents);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    io.writeStderr(`esconsole: error de configuración: ${message}\n`);
    io.setExitCode(1);
    return undefined;
  }
}

/**
 * Construye el EsClient real a partir de la config ya resuelta, reutilizando buildEsClientOptions
 * (T5, pura y testeada) para las opciones del Client oficial: ni la prioridad de auth ni el uso de
 * requestTimeoutMs se repiten aqui.
 */
export function createEsClientFromConfig(config: AppConfig): RealEsClient {
  const client = new Client(buildEsClientOptions(config));
  return new RealEsClient(client, config.defaultDateField);
}

/**
 * Estado inicial de produccion: reutiliza createInitialState (T9) con el pageSize que de verdad
 * viene de la config (nunca hardcodeado a 20, que es solo el default de conveniencia de App para
 * montarla aislada en sus propios tests).
 */
export function buildInitialStateFromConfig(config: AppConfig): AppState {
  return createInitialState(config.pageSize);
}

function getTerminalSize(): TerminalSize {
  return {
    columns: process.stdout.columns ?? 80,
    rows: process.stdout.rows ?? 24,
  };
}

/**
 * Ink llama incondicionalmente a stdin.setRawMode(true) en cuanto App monta su useInput, y lanza
 * si process.stdin no es un TTY real (por ejemplo cuando stdin llega redirigido desde una tuberia,
 * como en el test de arranque de este modulo o en ciertos entornos no interactivos): sin este
 * ajuste ese lanzamiento no queda capturado por ningun try/catch propio de esta app y el propio
 * ErrorBoundary interno de Ink termina volcando un stack trace crudo en pantalla (comprobado
 * empiricamente al implementar T17). Como en ese caso no hay ningun terminal real detras,
 * "activar" el raw mode no tiene ningun efecto practico que perder.
 */
export function ensureStdinSupportsRawMode(stdin: NodeJS.ReadStream): void {
  if (stdin.isTTY) return;
  Object.defineProperty(stdin, 'isTTY', { value: true, configurable: true });
  if (typeof stdin.setRawMode !== 'function') {
    stdin.setRawMode = () => stdin;
  }
}

function main(): void {
  const fileContents = readConfigFileContents(process.cwd());
  const config = loadConfigOrReportError(process.env, fileContents);
  if (config === undefined) return;

  const esClient = createEsClientFromConfig(config);
  const initialState = buildInitialStateFromConfig(config);

  ensureStdinSupportsRawMode(process.stdin);

  // exitOnCtrlC:false porque toda la interpretacion de Ctrl+C vive en handleKey (T10), como en
  // el resto de la app: el propio App despacha 'QUIT' y llama a useApp().exit(). Sin este ajuste,
  // el manejo interno de Ctrl+C de Ink se adelantaria al de la propia app (misma razon por la que
  // ink-testing-library, usado en todos los tests de App, pasa exitOnCtrlC:false internamente).
  const instance = render(
    <App
      terminalSize={getTerminalSize()}
      initialState={initialState}
      esClient={esClient}
      defaultDateField={config.defaultDateField}
    />,
    { exitOnCtrlC: false },
  );

  // Al salir (Ctrl+C -> handleKey -> 'QUIT' -> useApp().exit()), fuerza la terminacion real del
  // proceso: Ink solo desmonta el arbol de React y desactiva el raw mode, pero no llama a
  // process.exit() por si mismo. Si en ese momento hay una peticion HTTP en vuelo hacia
  // Elasticsearch (por ejemplo reintentos del cliente oficial contra un host que no responde),
  // el socket/temporizador subyacente puede mantener vivo el bucle de eventos indefinidamente y
  // el proceso nunca terminaria por si solo. Comprobado empiricamente al implementar T17: sin este
  // exit explicito, Ctrl+C no bastaba para que el proceso terminara dentro de la ventana de tiempo
  // exigida por el criterio de arranque.
  instance.waitUntilExit().then(
    () => process.exit(0),
    () => process.exit(1),
  );

  // Glue no testeable a proposito (decision 2 del plan): recalcula el layout cuando cambia el
  // tamano real de la terminal. initialState no se reconstruye aqui: useReducer solo lo lee en el
  // primer montaje, asi que reenviar el mismo objeto en cada rerender no reinicia el estado de la
  // sesion en curso (seleccion, filtros, pagina, etc.).
  process.stdout.on('resize', () => {
    instance.rerender(
      <App
        terminalSize={getTerminalSize()}
        initialState={initialState}
        esClient={esClient}
        defaultDateField={config.defaultDateField}
      />,
    );
  });
}

// Solo arranca la app si este fichero se ejecuta directamente (node dist/index.js, tsx
// src/index.tsx...), nunca cuando otro modulo lo importa (p. ej. los tests unitarios de las
// funciones puras/auxiliares de mas arriba, que no deben montar Ink ni tocar red real).
const isDirectExecution = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];

if (isDirectExecution) {
  main();
}
