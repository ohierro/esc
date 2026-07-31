import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Regresion del bug de produccion (2026-07-31): `npm run dev` era `tsx watch src/index.tsx`.
 * `tsx watch` registra `process.stdin.on('data', () => rerun())`
 * (`node_modules/tsx/dist/cli.mjs`), asi que se apropia de stdin: cualquier byte recibido -incluida
 * una flecha del teclado navegando la TUI- reinicia el proceso entero. Eso es incompatible con una
 * interfaz interactiva que necesita leer stdin sin reiniciarse en cada tecla. Decision del usuario:
 * `dev` pasa a ejecutar `tsx` sin `watch`, sin anadir un `dev:watch` alternativo.
 */
describe('script "dev" de package.json', () => {
  const projectRoot = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
  const packageJson = JSON.parse(readFileSync(path.join(projectRoot, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>;
  };

  it('no invoca "tsx watch" (tsx watch se apropia de stdin y reinicia el proceso con cualquier tecla)', () => {
    expect(packageJson.scripts.dev).not.toMatch(/\bwatch\b/);
  });

  it('sigue ejecutando el entry point real con tsx, sin build previo', () => {
    expect(packageJson.scripts.dev).toBe('tsx src/index.tsx');
  });
});
