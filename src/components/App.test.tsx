import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'ink-testing-library';
import { App } from './App';
import { createInitialState } from '../state/appState';
import type { AppState } from '../state/appState';
import { InMemoryEsClient } from '../es/InMemoryEsClient';
import type { EsClient, EsHit, IndexInfo, SearchResult } from '../es/types';

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Espera activamente (sin dormir un tiempo arbitrario) a que `check()` sea true, reintentando
 * cada `intervalMs`. Los efectos de datos de T16 resuelven promesas reales; en vez de adivinar
 * cuantos ticks hacen falta (fragil y no documentable, ver riesgo 4 de la tarea), se sondea la
 * condicion observable real (el contenido de lastFrame()) hasta que se cumple o se agota
 * timeoutMs, en cuyo caso el test falla con un mensaje claro en vez de colgarse.
 */
async function waitFor(check: () => boolean, timeoutMs = 2000, intervalMs = 5): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('waitFor: tiempo agotado esperando la condicion');
    }
    await delay(intervalMs);
  }
}

/**
 * Cliente ES que nunca resuelve ni rechaza, para los tests de T15 que no ejercitan carga de
 * datos: los efectos de T16 despachan INDICES_LOADING/RESULTS_LOADING de forma sincrona al
 * montar (parte visible solo tras el siguiente flush de Ink, igual que cualquier otro dispatch
 * en este fichero - de ahi que los asserts sincronos justo despues de render() seguran viendo
 * el initialState pasado por prop), pero como listIndices()/search() no resuelven jamas, el
 * estado no puede seguir avanzando a *_LOADED/*_ERROR y no interfiere con las aserciones ya
 * existentes de T15.
 */
const hangingEsClient: EsClient = {
  listIndices: () => new Promise<IndexInfo[]>(() => {}),
  search: () => new Promise((): void => {}),
};

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/**
 * Comprueba una condicion negativa ("esto no deberia pasar") de forma robusta: en vez de una
 * unica espera fija cruzando los dedos, sondea `check()` durante `rounds` rondas de `intervalMs`
 * cada una y falla en cuanto deja de cumplirse. Si `check()` se mantiene en todas las rondas, se
 * da por buena la ausencia de la actualizacion; si el guard que se esta probando faltara, el
 * dispatch obsoleto tendria varias oportunidades reales (macrotasks, no solo microtareas) de
 * manifestarse en cualquiera de las rondas.
 */
async function assertStaysTrue(check: () => boolean, rounds = 6, intervalMs = 10): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await delay(intervalMs);
    if (!check()) {
      throw new Error(`assertStaysTrue: la condicion dejo de cumplirse en la ronda ${i}`);
    }
  }
}

/**
 * Envuelve un EsClient anadiendo una latencia real (via setTimeout) antes de resolver. Motivo
 * concreto (no es un numero arbitrario "a ver si cuela"): InMemoryEsClient resuelve sus promesas
 * en el mismo tick (Promise.resolve() inmediato), y el pipeline de salida de Ink agrupa varias
 * actualizaciones de estado que caen dentro de la misma ventana de flush en un unico frame
 * escrito a stdout - comprobado empiricamente (ver notas de la tarea): sin esta latencia, el
 * estado 'loading' nunca llega a producir un frame propio, aunque el dispatch de *_LOADING
 * ocurra de verdad. 25ms imita una latencia de red real (order de magnitud de un round-trip
 * local) y es mayor que la ventana de flush observada, de forma que el estado 'loading' queda
 * garantizado en su propio frame antes de que la promesa se resuelva.
 */
function withLatency(client: EsClient, latencyMs: number): EsClient {
  return {
    listIndices: async () => {
      const result = await client.listIndices();
      await delay(latencyMs);
      return result;
    },
    search: async (params) => {
      const result = await client.search(params);
      await delay(latencyMs);
      return result;
    },
  };
}

// ink-testing-library@4.0.0 no expone waitUntilExit (su Instance solo trae rerender, unmount,
// cleanup, stdout, stderr, stdin, frames y lastFrame): comprobar la salida por Ctrl+C exige
// mockear useApp() para poder espiar exit(). Se conserva el resto real de 'ink' (useInput,
// useApp en si) via importOriginal, solo se sustituye el exit devuelto por un spy. vi.mock se
// hoistea automaticamente por encima de los imports, aunque este escrito despues.
const { exitSpy } = vi.hoisted(() => ({ exitSpy: vi.fn() }));

vi.mock('ink', async (importOriginal) => {
  const actual = await importOriginal<typeof import('ink')>();
  return {
    ...actual,
    useApp: () => ({ exit: exitSpy }),
  };
});

const indexA: IndexInfo = { name: 'alpha', docsCount: 10, health: 'green' };
const indexB: IndexInfo = { name: 'beta', docsCount: 20, health: 'yellow' };

const hit0: EsHit = { id: 'doc-0', index: 'logs', score: 1, source: { msg: 'first' } };
const hit1: EsHit = { id: 'doc-1', index: 'logs', score: 2, source: { msg: 'second' } };
const hit2: EsHit = { id: 'doc-2', index: 'logs', score: 3, source: { msg: 'third' } };

function makeState(overrides: Partial<AppState> = {}): AppState {
  return { ...createInitialState(20), ...overrides };
}

// Secuencias de teclado como escapes de JavaScript (nunca bytes de control literales incrustados
// en el fichero fuente): CTRL_C es Ctrl+C (ASCII 0x03), ESC es la tecla Escape aislada (0x1B).
const CTRL_C = '\u0003';
const ESC = '\u001B';

describe('App', () => {
  beforeEach(() => {
    exitSpy.mockClear();
  });

  it('con 80x24, 2 indices, 1 filtro con texto y 3 hits muestra contenido de los 3 paneles a la vez', () => {
    const initialState = makeState({
      indices: { items: [indexA, indexB], selectedIndex: 0, status: 'success', error: null },
      filters: { ...createInitialState(20).filters, queryText: 'error' },
      results: {
        ...createInitialState(20).results,
        hits: [hit0, hit1, hit2],
        total: 3,
        status: 'success',
      },
    });

    const { lastFrame } = render(
      <App
        terminalSize={{ columns: 80, rows: 24 }}
        initialState={initialState}
        esClient={hangingEsClient}
        defaultDateField="@timestamp"
      />,
    );
    const frame = lastFrame() ?? '';

    // Contenido de IndicesPanel.
    expect(frame).toContain('alpha');
    expect(frame).toContain('beta');
    // Contenido de FiltersPanel.
    expect(frame).toContain('Texto: error');
    // Contenido de ResultsPanel.
    expect(frame).toContain('doc-0');
    expect(frame).toContain('doc-1');
    expect(frame).toContain('doc-2');
  });

  it('enviar tabulador 3 veces cicla el foco completo y vuelve al panel de partida', async () => {
    // Cliente que resuelve con los MISMOS indices ya presentes en el estado inicial: el efecto de
    // montaje (T16) dispara igualmente INDICES_LOADING -> INDICES_LOADED, pero al resolver con un
    // contenido identico el frame final es indistinguible del inicial (IndicesPanel solo renderiza
    // texto, no le importa la identidad de los objetos). Así este test de T15 sigue siendo valido
    // sin tener que fingir que los efectos de T16 no existen.
    const esClient = new InMemoryEsClient({
      indices: { alpha: { docsCount: 10, health: 'green' }, beta: { docsCount: 20, health: 'yellow' } },
      documents: {},
      now: () => new Date('2026-07-31T12:00:00Z'),
    });
    const initialState = makeState({
      indices: { items: [indexA, indexB], selectedIndex: 0, status: 'success', error: null },
    });

    const { lastFrame, stdin } = render(
      <App
        terminalSize={{ columns: 80, rows: 24 }}
        initialState={initialState}
        esClient={esClient}
        defaultDateField="@timestamp"
      />,
    );
    const initialFrame = lastFrame() ?? '';

    // Estado inicial: foco en 'indices' (default de createInitialState), filters no enfocado.
    expect(initialFrame).not.toContain('> Texto:');

    stdin.write('\t');
    await delay(10);
    // Tras 1 tab el foco pasa a 'filters' (focusedRow=0 -> "Texto:").
    expect(lastFrame()).toContain('> Texto:');

    stdin.write('\t');
    await delay(10);
    // Tras 2 tabs el foco pasa a 'results': el marcador de filtros ya no debe estar.
    expect(lastFrame()).not.toContain('> Texto:');

    stdin.write('\t');
    await delay(10);
    // Tras 3 tabs se completa el ciclo y se vuelve exactamente al estado (y frame) de partida.
    expect(lastFrame()).toBe(initialFrame);
  });

  it('Ctrl+C hace que useApp().exit() se llame exactamente una vez', async () => {
    const { stdin } = render(
      <App terminalSize={{ columns: 80, rows: 24 }} esClient={hangingEsClient} defaultDateField="@timestamp" />,
    );

    stdin.write(CTRL_C);
    await delay(10);

    expect(exitSpy).toHaveBeenCalledTimes(1);
  });

  it('Ctrl+C en modo edicion de filtros (editingField != null) tambien llama a exit() una vez', async () => {
    const initialState = makeState({
      focusedPanel: 'filters',
      filters: { ...createInitialState(20).filters, editingField: 'query', draft: 'algo' },
    });

    const { stdin } = render(
      <App
        terminalSize={{ columns: 80, rows: 24 }}
        initialState={initialState}
        esClient={hangingEsClient}
        defaultDateField="@timestamp"
      />,
    );

    stdin.write(CTRL_C);
    await delay(10);

    expect(exitSpy).toHaveBeenCalledTimes(1);
  });

  it("con focusedPanel='detail' muestra DetailView y no ResultsPanel; Esc vuelve a mostrar ResultsPanel", async () => {
    const initialState = makeState({
      focusedPanel: 'detail',
      selectedDetailHit: hit0,
      results: { ...createInitialState(20).results, hits: [hit0], total: 1, status: 'success' },
    });

    const { lastFrame, stdin } = render(
      <App
        terminalSize={{ columns: 80, rows: 24 }}
        initialState={initialState}
        esClient={hangingEsClient}
        defaultDateField="@timestamp"
      />,
    );
    const detailFrame = lastFrame() ?? '';

    expect(detailFrame).toContain('Detalle de doc-0');
    expect(detailFrame).not.toContain('Resultados');

    stdin.write(ESC);
    // Un Esc aislado es ambiguo para el parser de teclas de Ink (build/input-parser.js): podria
    // ser el inicio de una secuencia CSI/SS3 (flechas, PageUp/Down...), asi que Ink lo deja en
    // buffer ("pending") y solo lo emite como key.escape tras un temporizador interno de
    // desambiguacion de 20ms (pendingInputFlushDelayMilliseconds en ink/build/components/App.js).
    // Por eso el delay debe superar ese umbral con margen; 10ms (suficiente para Tab, que no es
    // un prefijo de secuencia y se emite de forma sincrona) no lo es para Esc.
    await delay(40);

    const afterEscFrame = lastFrame() ?? '';
    expect(afterEscFrame).toContain('Resultados');
    expect(afterEscFrame).not.toContain('Detalle de doc-0');
  });
});

// T16: efectos de datos (carga real via EsClient, sin red: InMemoryEsClient de T3).
describe('App - efectos de datos (T16)', () => {
  const fixedNow = () => new Date('2026-07-31T12:00:00Z');

  it('al montar dispara INDICES_LOADING + listIndices(): tras un tick deja de mostrar el loading y muestra ambos nombres', async () => {
    const esClient = withLatency(
      new InMemoryEsClient({
        indices: {
          alpha: { docsCount: 10, health: 'green' },
          beta: { docsCount: 20, health: 'yellow' },
        },
        documents: {},
        now: fixedNow,
      }),
      25,
    );

    const { lastFrame } = render(
      <App terminalSize={{ columns: 80, rows: 24 }} esClient={esClient} defaultDateField="@timestamp" />,
    );

    // Primero pasa por el estado de carga...
    await waitFor(() => (lastFrame() ?? '').includes('Cargando índices...'));
    // ...y termina mostrando ambos nombres sin el mensaje de carga.
    await waitFor(() => {
      const frame = lastFrame() ?? '';
      return frame.includes('alpha') && frame.includes('beta') && !frame.includes('Cargando índices...');
    });

    const frame = lastFrame() ?? '';
    expect(frame).not.toContain('Cargando índices...');
    expect(frame).toContain('alpha');
    expect(frame).toContain('beta');
  });

  it('seleccionar el primer indice (Enter sobre IndicesPanel enfocado) dispara la carga de resultados', async () => {
    const esClient = withLatency(
      new InMemoryEsClient({
        indices: { alpha: { docsCount: 3, health: 'green' } },
        documents: {
          alpha: [
            { id: 'doc-0', msg: 'first' },
            { id: 'doc-1', msg: 'second' },
            { id: 'doc-2', msg: 'third' },
          ],
        },
        now: fixedNow,
      }),
      25,
    );

    const initialState = makeState({
      indices: { items: [indexA], selectedIndex: 0, status: 'success', error: null },
      focusedPanel: 'indices',
    });

    const { lastFrame, stdin } = render(
      <App
        terminalSize={{ columns: 80, rows: 24 }}
        initialState={initialState}
        esClient={esClient}
        defaultDateField="@timestamp"
      />,
    );

    stdin.write('\r'); // Enter: SELECT_INDEX('alpha').

    await waitFor(() => (lastFrame() ?? '').includes('Cargando resultados...'));
    await waitFor(() => {
      const frame = lastFrame() ?? '';
      return frame.includes('doc-0') && frame.includes('doc-1') && frame.includes('doc-2');
    });

    const frame = lastFrame() ?? '';
    expect(frame).not.toContain('Cargando resultados...');
    expect(frame).toContain('doc-0');
    expect(frame).toContain('doc-1');
    expect(frame).toContain('doc-2');
  });

  it('riesgo 1: escribir en el draft de un filtro sin confirmar (commit) no dispara una nueva busqueda', async () => {
    const esClient = new InMemoryEsClient({
      indices: { alpha: { docsCount: 2, health: 'green' } },
      documents: {
        alpha: [
          { id: 'doc-0', msg: 'hello' },
          { id: 'doc-1', msg: 'world' },
        ],
      },
      now: fixedNow,
    });
    const searchSpy = vi.spyOn(esClient, 'search');

    const initialState = makeState({
      indices: { items: [indexA], selectedIndex: 0, status: 'success', error: null },
      selectedIndexName: 'alpha',
      focusedPanel: 'indices',
    });

    const { lastFrame, stdin } = render(
      <App
        terminalSize={{ columns: 80, rows: 24 }}
        initialState={initialState}
        esClient={esClient}
        defaultDateField="@timestamp"
      />,
    );

    // Carga inicial disparada por selectedIndexName ya fijado.
    await waitFor(() => (lastFrame() ?? '').includes('doc-0'));
    const callsAfterInitialLoad = searchSpy.mock.calls.length;
    expect(callsAfterInitialLoad).toBeGreaterThan(0);

    stdin.write('\t'); // Tab: indices -> filters.
    await delay(10);
    stdin.write('\r'); // Enter: empieza a editar 'query' (focusedRow 0, editingField='query').
    await delay(10);

    // Cada pulsacion siguiente solo actualiza `draft` (FILTERS_UPDATE_DRAFT), sin comprometer
    // queryText: si el efecto dependiera del objeto `filters` completo (o de `draft`) en vez de
    // los campos ya comprometidos, cada una de estas pulsaciones dispararia una busqueda nueva.
    stdin.write('h');
    await delay(10);
    stdin.write('e');
    await delay(10);
    stdin.write('l');
    await delay(10);

    expect(lastFrame()).toContain('Texto: hel');
    expect(searchSpy.mock.calls.length).toBe(callsAfterInitialLoad);

    // Confirmar (commit) SI debe disparar una recarga: confirma que el efecto sigue reaccionando
    // a los filtros una vez comprometidos, y que la ausencia de llamadas anterior no era porque el
    // efecto estuviera roto o desconectado por completo.
    stdin.write('\r');
    await waitFor(() => searchSpy.mock.calls.length > callsAfterInitialLoad);
    expect(searchSpy.mock.calls.length).toBe(callsAfterInitialLoad + 1);
  });

  it('un filtro de texto sin coincidencias muestra "Sin resultados para estos filtros" tras la recarga', async () => {
    const esClient = new InMemoryEsClient({
      indices: { alpha: { docsCount: 2, health: 'green' } },
      documents: {
        alpha: [
          { id: 'doc-0', msg: 'hello' },
          { id: 'doc-1', msg: 'world' },
        ],
      },
      now: fixedNow,
    });

    const initialState = makeState({
      indices: { items: [indexA], selectedIndex: 0, status: 'success', error: null },
      selectedIndexName: 'alpha',
      focusedPanel: 'indices',
    });

    const { lastFrame, stdin } = render(
      <App
        terminalSize={{ columns: 80, rows: 24 }}
        initialState={initialState}
        esClient={esClient}
        defaultDateField="@timestamp"
      />,
    );

    // Carga inicial (disparada por selectedIndexName ya fijado en el estado inicial).
    await waitFor(() => (lastFrame() ?? '').includes('doc-0'));

    stdin.write('\t'); // Tab: indices -> filters.
    await delay(10);
    expect(lastFrame()).toContain('> Texto:');

    stdin.write('\r'); // Enter: empieza a editar 'query' (focusedRow 0).
    await delay(10);
    stdin.write('zzz-no-existe');
    await delay(10);
    stdin.write('\r'); // Enter: commit -> queryText='zzz-no-existe'.

    await waitFor(() => (lastFrame() ?? '').includes('Sin resultados para estos filtros'));

    const frame = lastFrame() ?? '';
    expect(frame).toContain('Sin resultados para estos filtros');
    expect(frame).not.toContain('doc-0');
  });

  it('con failConnection:true, al montar termina mostrando el error de conexion en el panel de indices', async () => {
    const esClient = new InMemoryEsClient({
      indices: {},
      documents: {},
      now: fixedNow,
      failConnection: true,
    });

    const { lastFrame } = render(
      <App terminalSize={{ columns: 80, rows: 24 }} esClient={esClient} defaultDateField="@timestamp" />,
    );

    await waitFor(() => (lastFrame() ?? '').includes('Error:'));

    const frame = lastFrame() ?? '';
    expect(frame).toContain('Error:');
    // El mensaje se comprueba en dos trozos porque IndicesPanel envuelve el texto en varias
    // lineas dentro de su caja (ink Box con borde) y el punto de corte cae en mitad del mensaje;
    // ambos trozos concatenados sin espacios reconstruyen exactamente el mensaje de
    // EsConnectionError lanzado por InMemoryEsClient con failConnection:true.
    expect(frame).toContain('conexión');
    expect(frame).toContain('simulada caída');
    expect(frame).toContain('r para reintentar');
  });

  it('cambiar de pagina con PageDown reinvoca search() con el from recalculado', async () => {
    const documents = Array.from({ length: 45 }, (_, index) => ({ id: `doc-${index}`, n: index }));
    const esClient = new InMemoryEsClient({
      indices: { alpha: { docsCount: 45, health: 'green' } },
      documents: { alpha: documents },
      now: fixedNow,
    });
    const searchSpy = vi.spyOn(esClient, 'search');

    const initialState = makeState({
      indices: { items: [indexA], selectedIndex: 0, status: 'success', error: null },
      selectedIndexName: 'alpha',
      focusedPanel: 'results',
    });

    const { lastFrame, stdin } = render(
      <App
        terminalSize={{ columns: 80, rows: 24 }}
        initialState={initialState}
        esClient={esClient}
        defaultDateField="@timestamp"
      />,
    );

    await waitFor(() => (lastFrame() ?? '').includes('doc-0'));
    expect(searchSpy).toHaveBeenCalledTimes(1);
    expect(searchSpy).toHaveBeenNthCalledWith(1, expect.objectContaining({ index: 'alpha', from: 0, size: 20 }));

    stdin.write('\u001B[6~'); // PageDown.

    await waitFor(() => searchSpy.mock.calls.length >= 2);
    expect(searchSpy).toHaveBeenNthCalledWith(2, expect.objectContaining({ index: 'alpha', from: 20, size: 20 }));

    await waitFor(() => (lastFrame() ?? '').includes('doc-20'));
  });

  it('una respuesta lenta de una peticion vieja no pisa el resultado de una peticion mas nueva (proteccion de carrera)', async () => {
    const listIndicesMock = vi.fn(() => Promise.resolve<IndexInfo[]>([indexA, indexB]));
    const searchMock = vi.fn<(...args: unknown[]) => Promise<SearchResult>>();
    const esClient: EsClient = { listIndices: listIndicesMock, search: searchMock };

    const deferredOld = createDeferred<SearchResult>();
    const deferredNew = createDeferred<SearchResult>();
    searchMock.mockReturnValueOnce(deferredOld.promise);
    searchMock.mockReturnValueOnce(deferredNew.promise);

    const initialState = makeState({
      indices: { items: [indexA, indexB], selectedIndex: 0, status: 'success', error: null },
      focusedPanel: 'indices',
    });

    const { lastFrame, stdin } = render(
      <App
        terminalSize={{ columns: 80, rows: 24 }}
        initialState={initialState}
        esClient={esClient}
        defaultDateField="@timestamp"
      />,
    );

    // Selecciona 'alpha': dispara la primera busqueda (lenta, "vieja").
    stdin.write('\r');
    await waitFor(() => searchMock.mock.calls.length >= 1);

    // Cambia de indice a 'beta' antes de que la primera responda: dispara la segunda ("nueva").
    // El cleanup del primer efecto se ejecuta en este punto, marcando su respuesta como obsoleta.
    stdin.write('\u001B[B'); // flecha abajo: selecciona 'beta' en el panel de indices.
    await delay(10);
    stdin.write('\r');
    await waitFor(() => searchMock.mock.calls.length >= 2);

    // La peticion nueva responde primero (rapida).
    deferredNew.resolve({ hits: [hit1], total: 1 });
    await waitFor(() => (lastFrame() ?? '').includes('doc-1'));

    // La peticion vieja responde despues (lenta, stale). Su `.then` esta guardado por el flag
    // `cancelled` fijado en el cleanup del efecto: el dispatch correspondiente ni siquiera se
    // llega a invocar. En vez de una unica espera fija ("crucemos los dedos"), se sondea durante
    // varias rondas reales (macrotasks, no solo microtareas: el pipeline de render de Ink/React
    // necesita mas que un `Promise.resolve()` para reflejar un dispatch, segun se comprobo
    // empiricamente en esta misma suite) que 'doc-0' nunca aparezca: si el guard faltara, el
    // dispatch obsoleto tendria de sobra donde manifestarse en alguna ronda.
    deferredOld.resolve({ hits: [hit0], total: 1 });
    await assertStaysTrue(() => !(lastFrame() ?? '').includes('doc-0'));

    const frame = lastFrame() ?? '';
    expect(frame).toContain('doc-1');
    expect(frame).not.toContain('doc-0');
  });
});
