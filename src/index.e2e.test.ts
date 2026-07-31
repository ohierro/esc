import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { execFileSync, spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Test de arranque real de T17: lanza `node dist/index.js` como proceso hijo de verdad (sin red
 * ni cluster real detras: ESCONSOLE_ES_URL apunta a http://127.0.0.1:1, un puerto reservado que
 * el sistema operativo rechaza de inmediato, sin round-trip de red real a ningun servicio).
 * Requiere que dist/index.js exista: se reconstruye en beforeAll con `npm run build` para no
 * depender de que quien ejecute los tests haya hecho build antes a mano.
 */

const projectRoot = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const distEntry = path.join(projectRoot, 'dist', 'index.js');

const CTRL_C = '\u0003';

// Patron de una linea de stack trace no controlada tal como la vuelca el propio ErrorOverview de
// Ink (o cualquier stack de Node/V8): "(archivo:linea:columna)", con o sin el prefijo "at ".
const RAW_STACK_TRACE_PATTERN = /\((?:[^\s()]+):\d+:\d+\)/;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(check: () => boolean, timeoutMs: number, intervalMs = 10): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('waitFor: tiempo agotado esperando la condicion');
    }
    await delay(intervalMs);
  }
}

let spawnedChild: ChildProcessWithoutNullStreams | undefined;
let scratchCwd: string | undefined;

describe('src/index.tsx - arranque real via node dist/index.js', () => {
  beforeAll(() => {
    execFileSync('npm', ['run', 'build'], { cwd: projectRoot, stdio: 'ignore' });
  }, 60_000);

  afterEach(() => {
    spawnedChild?.kill('SIGKILL');
    spawnedChild = undefined;
    if (scratchCwd !== undefined) {
      rmSync(scratchCwd, { recursive: true, force: true });
      scratchCwd = undefined;
    }
  });

  it(
    'con ESCONSOLE_ES_URL=http://127.0.0.1:1 no escribe stack traces en 1500ms y Ctrl+C hace ' +
      'que el proceso termine con exit code 0 en un maximo adicional de 1500ms',
    async () => {
      // cwd propio y vacio: garantiza que no hay ningun esconsole.config.json real de por medio,
      // sea cual sea el directorio desde el que se ejecuten los tests.
      scratchCwd = mkdtempSync(path.join(tmpdir(), 'esconsole-e2e-'));

      const child = spawn('node', [distEntry], {
        cwd: scratchCwd,
        env: { ...process.env, ESCONSOLE_ES_URL: 'http://127.0.0.1:1' },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      spawnedChild = child;

      let combinedOutput = '';
      let stackTraceSeen = false;
      const onData = (chunk: Buffer): void => {
        combinedOutput += chunk.toString('utf8');
        if (RAW_STACK_TRACE_PATTERN.test(combinedOutput)) stackTraceSeen = true;
      };
      child.stdout.on('data', onData);
      child.stderr.on('data', onData);

      let exitInfo: { code: number | null; signal: NodeJS.Signals | null } | undefined;
      child.on('exit', (code, signal) => {
        exitInfo = { code, signal };
      });

      // Cota de seguridad global de la propia prueba: si algo se desvia, mata el proceso con
      // SIGKILL en vez de dejar la suite colgada.
      const safetyKill = setTimeout(() => {
        if (exitInfo === undefined) child.kill('SIGKILL');
      }, 4000);

      try {
        // Ventana de 1500ms: nada de stack traces, y el proceso sigue vivo (esperando input),
        // no ha terminado por su cuenta.
        await delay(1500);
        expect(stackTraceSeen).toBe(false);
        expect(exitInfo).toBeUndefined();

        child.stdin.write(CTRL_C);

        await waitFor(() => exitInfo !== undefined, 1500);
        expect(stackTraceSeen).toBe(false);
        expect(exitInfo?.code).toBe(0);
      } finally {
        clearTimeout(safetyKill);
      }
    },
    6000,
  );
});
