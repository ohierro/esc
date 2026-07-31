# Objetivos por iteración

## 2026-07-31 — Iteración 1: TUI base de consulta a Elasticsearch

Desarrollar una pequeña aplicación de UI por terminal para interactuar con un sistema
externo y mostrar la información. El UI se compone de 3 partes:

1. **Superior derecha**: selección de un elemento de una lista.
2. **Superior izquierda**: filtros (pequeños).
3. **Inferior** (ocupando el mayor porcentaje): listado de resultados interactivo — el
   usuario puede navegar arriba/abajo, está paginado y puede entrar al detalle.

### Decisiones tomadas con el usuario

- **Sistema externo**: Elasticsearch / OpenSearch. La lista superior derecha son los
  índices; el listado inferior son los documentos/hits de la query.
- **Stack**: Node + Ink (React) + TypeScript. Tests con `ink-testing-library`.
- **Filtros de esta iteración**: búsqueda de texto libre, rango temporal y filtro por
  pares campo=valor.

## 2026-07-31 — node-dev: implementación de T2 a T8 (capa pura, sin React/Ink)

Objetivo de esta sub-iteración: implementar y testear T2–T8 de `docs/PLAN.md` (Revisión 2) —
`src/es/types.ts`/`errors.ts`, `InMemoryEsClient`, `RealEsClient`, `AppConfig`/`loadConfig`/
`buildEsAuthOptions`/`buildEsClientOptions`, `computeLayout`, `computePagination`,
`buildSearchParams`/`summarizeHit`/`truncateLines` — sin tocar T9–T18 (estado, teclado,
componentes Ink, entry point). `npm run typecheck`, `npm run lint` y `npm run test` en verde
(46 tests) al terminar.

## 2026-07-31 — node-dev: implementación de T9 y T10 (estado global + teclado, sin Ink)

Objetivo de esta sub-iteración: implementar y testear T9 y T10 de `docs/PLAN.md` (Revisión 2) —
`src/state/appState.ts` (tipos `AppState`/`AppAction`/`EditingField`, `createInitialState`),
`src/state/appReducer.ts` (reducer puro, usa `computePagination` de T7 para `results.page`) y
`src/input/handleKey.ts` (funcion pura `handleKey(state, input, key)`) — sin tocar T11–T18
(componentes Ink, entry point). `npm run typecheck`, `npm run lint` y `npm run test` en verde
(120 tests) al terminar; probado con mutaciones puntuales sobre la implementacion (clamp de
INDICES_MOVE, draft de la transicion dateFrom->dateTo, parseo de termAdd, exclusividad de
Ctrl+C en modo edicion) para confirmar que los tests fallan si se rompe el codigo que cubren.

## 2026-07-31 — node-dev: implementación de T11 a T14 (paneles presentacionales, sin lógica propia)

Objetivo de esta sub-iteración: implementar y testear T11–T14 de `docs/PLAN.md` (Revisión 2) —
`src/components/IndicesPanel.tsx`, `FiltersPanel.tsx`, `ResultsPanel.tsx` (usa `computePagination`
de T7 y `summarizeHit` de T8) y `DetailView.tsx` (usa `truncateLines` de T8) — los 4 puramente
presentacionales (sin `useInput`, sin dispatch, sin callbacks, sin estado propio, sin `useEffect`),
sin tocar T1–T10 ni T15–T18 (`App.tsx`, efectos de datos, entry point). `npm run typecheck`,
`npm run lint` y `npm run test` en verde (145 tests) al terminar; probado con mutaciones puntuales
sobre la implementación (índice del marcador ">" en IndicesPanel/FiltersPanel/ResultsPanel,
cabecera de paginación en ResultsPanel, truncado en DetailView) para confirmar que los tests
fallan si se rompe el código que cubren.

## 2026-07-31 — node-dev: implementación de T16 (efectos de datos en App, carga real via EsClient)

Objetivo de esta sub-iteración: ampliar `src/components/App.tsx` (T15 ya implementada) con las
props `esClient: EsClient` y `defaultDateField: string` y los dos `useEffect` de carga de T16 —
(a) al montar, `INDICES_LOADING` + `listIndices()` → `INDICES_LOADED`/`INDICES_ERROR`; (b) cuando
cambian `selectedIndexName`, los filtros ya comprometidos (nunca `editingField`/`draft`, para no
recargar en cada tecla) o `results.page`, `RESULTS_LOADING` + `search(buildSearchParams(...))` →
`RESULTS_LOADED`/`RESULTS_ERROR` — sin tocar T17/T18 (`src/index.tsx`, README). Se trata
explícitamente el riesgo de carrera entre peticiones (cambiar de índice/página con una búsqueda
en vuelo no debe dejar que la respuesta obsoleta pise a la más reciente) con un flag `cancelled`
fijado en el cleanup de cada efecto, que también evita despachar tras desmontar. `npm run
typecheck`, `npm run lint` y `npm run test` en verde (167 tests) al terminar; el fichero
`src/components/App.test.tsx` se ejecutó 5 veces seguidas en verde para confirmar que los tests
asíncronos son deterministas, y se validó con mutaciones puntuales sobre la implementación (quitar
el guard `cancelled` del efecto de resultados, ampliar sus dependencias al objeto `filters`
completo, romper el recálculo de `from` en `RESULTS_NEXT_PAGE`) para confirmar que los tests
fallan si se rompe el código que cubren.

## 2026-07-31 — node-dev: implementación de T17 y T18 (punto de entrada + README), cierre de la iteración

Objetivo de esta sub-iteración: implementar y testear T17 (`src/index.tsx`, entry point real) y
T18 (`README.md`) de `docs/PLAN.md` (Revisión 2), las dos últimas tareas de la iteración.
`src/index.tsx` lee `process.env` y, si existe, `esconsole.config.json` del cwd; llama a
`loadConfig` (T5); construye `initialState = createInitialState(config.pageSize)` (T9); construye
el `Client` real de `@elastic/elasticsearch` con `buildEsClientOptions` (T5) envuelto en
`RealEsClient` (T4); obtiene `terminalSize` de `process.stdout` y se suscribe a `resize`; monta
`<App>` con `render()` de Ink. La función que lee y parsea el fichero de config
(`readConfigFileContents` + `loadConfigOrReportError`) queda extraída y testeada por separado del
render, con E/S inyectable para no tocar el `process` real en los tests.

Al implementar T17 aparecieron dos problemas reales no anticipados por el plan, encontrados de
forma empírica al ejercitar el criterio de arranque contra un proceso real con stdin no-TTY
(imprescindible para poder automatizar el test de Ctrl+C con `child_process.spawn`):
1. Ink llama incondicionalmente a `stdin.setRawMode(true)` en cuanto `App` monta su `useInput`, y
   lanza si `process.stdin` no es un TTY real (como ocurre con stdin en pipe); sin mitigarlo, el
   propio `ErrorBoundary` interno de Ink vuelca un stack trace crudo en pantalla casi al instante,
   incumpliendo el criterio. Se añadió `ensureStdinSupportsRawMode` (parchea `isTTY`/`setRawMode`
   de forma mínima cuando no hay TTY real) antes de `render()`.
2. `render()` con las opciones por defecto de Ink (`exitOnCtrlC: true`) intercepta Ctrl+C **antes**
   de que llegue al `useInput`/`handleKey` propio de la app, saltándose por completo la ruta de
   `handleKey` → `dispatch('QUIT')` → `useApp().exit()` que ya cubren los tests de `App.test.tsx`
   (que, no por casualidad, usan `ink-testing-library`, cuyo `render()` interno ya pasa
   `exitOnCtrlC: false`). Se replicó ese mismo `exitOnCtrlC: false` en el `render()` de producción
   para que el Ctrl+C real siga el mismo camino que los tests ya verifican. Además, como Ink no
   llama a `process.exit()` por sí mismo al desmontar, y una petición HTTP en vuelo hacia
   Elasticsearch puede mantener vivo el bucle de eventos, se encadenó
   `instance.waitUntilExit().then(() => process.exit(0), () => process.exit(1))` para garantizar
   que Ctrl+C termina el proceso dentro de la ventana de tiempo exigida por el criterio.

`README.md` documenta instalación, scripts npm, las 7 variables de entorno de configuración (con
sus valores por defecto) y el mapa de teclas completo, con las cabeceras `## Instalación`,
`## Configuración` y `## Teclado` verificadas por `grep`.

`npm run typecheck`, `npm run lint` y `npm run test` (179 tests: 167 previos + 12 nuevos de T17) y
`npm run build` (con `head -n1 dist/index.js` devolviendo `#!/usr/bin/env node`, sin duplicar el
shebang) en verde al terminar. Los 12 tests nuevos (`src/index.test.ts` y `src/index.e2e.test.ts`,
este último un proceso real con `child_process.spawn` contra `http://127.0.0.1:1`) se ejecutaron 5
veces seguidas en verde para confirmar que el test que arranca un proceso real no es intermitente.

## 2026-07-31 — Corrección de bug de producción: la autenticación contra Elasticsearch no llegaba al Client

Objetivo: corregir `buildEsClientOptions` (T5), que devolvía las credenciales (`apiKey` o
`username`/`password`) en spread plano junto a `node`/`requestTimeout`. `ClientOptions` de
`@elastic/elasticsearch@9.4.3` espera esas credenciales anidadas bajo `auth`
(`auth?: BasicAuth | ApiKeyAuth | BearerAuth`); el Client oficial descarta en silencio cualquier
propiedad de autenticación que llegue suelta, sin avisar ni fallar. Resultado en producción:
configurar `ESCONSOLE_ES_API_KEY` o `ESCONSOLE_ES_USERNAME`/`ESCONSOLE_ES_PASSWORD` no autenticaba
nada; las peticiones salían sin credenciales. Los 179 tests existentes pasaban porque solo
comprobaban la forma del objeto devuelto, nunca que la autenticación llegara de verdad al Client.

Bug confirmado empíricamente por el usuario antes de esta iteración, con la solución ya decidida:
anidar las credenciales bajo `auth` y omitir esa clave por completo cuando no hay credenciales (no
`auth: {}`).

## 2026-07-31 - Iteracion 2: correccion de 3 bugs detectados en uso real

Reportados por el usuario al ejecutar la aplicacion:

1. `npm run dev` reinicia el proceso con cualquier tecla (p.ej. flecha abajo). Causa: `tsx watch`
   registra `process.stdin.on("data", () => rerun())` (`node_modules/tsx/dist/cli.mjs`), asi que se
   apropia de stdin y es incompatible con una TUI interactiva. Con `dist` no ocurre.
2. Los paneles no tienen ancho fijo: arrancan estrechos y se ensanchan segun llega el contenido.
   Causa: el `Box` con borde interno de cada panel no recibe `width`, solo lo tiene el contenedor.
3. Al seleccionar un indice, el cluster responde `media_type_header_exception`: el cliente
   `@elastic/elasticsearch@9.4.3` envia `compatible-with=9` y el servidor solo acepta 7 u 8.

Decisiones tomadas con el usuario:
- Bug 3: mantener el cliente 9 y forzar las cabeceras a `compatible-with=8`. El usuario preve
  actualizar el servidor mas adelante, asi que el valor debe quedar aislado y facil de cambiar.
- Bug 1: `dev` pasa a ser `tsx src/index.tsx`, sin watch.

Cierre de la iteracion: los tres arreglos implementados y verificados.
1. `package.json` `scripts.dev` pasa a `tsx src/index.tsx` (sin watch); README documenta el porque.
   Cubierto por `src/devScript.test.ts` (lee `package.json` real y falla si reaparece `watch`).
2. `IndicesPanel`, `FiltersPanel`, `ResultsPanel` y `DetailView` anaden `width="100%" height="100%"`
   al `Box` con borde, para que el ancho/alto sean estables desde el primer frame en vez de
   depender del contenido. Cada componente lleva un test que renderiza dos estados de contenido muy
   distintos dentro de un contenedor de ancho fijo (30 columnas) y comprueba que la linea de borde
   mide siempre esas 30 columnas en ambos estados.
3. `buildEsClientOptions` anade una constante `ES_SERVER_COMPATIBLE_VERSION_HEADERS` (unico sitio,
   comentada con el motivo y cuando retirarla) que fuerza `headers: { accept, content-type }` a
   `application/vnd.elasticsearch+json; compatible-with=8`, conviviendo con `auth`. Cubierto
   instanciando un `Client` real de `@elastic/elasticsearch` con las opciones devueltas e
   inspeccionando `connectionPool.connections[0].headers`, tanto para accept/content-type como para
   confirmar que `authorization` sigue presente cuando hay credenciales.

Los tres arreglos se verificaron revirtiendo temporalmente el cambio de produccion (dejando el test
intacto) y confirmando que el test correspondiente falla; luego se restauro el arreglo. `npm run
typecheck`, `npm run lint` y `npm run build` en verde; `npm run test` paso de 184 a 192 tests en
verde (184 previos + 8 nuevos: 4 de ancho estable de paneles, 1 de `dev` sin watch, 3 de cabeceras
compatible-with=8, mas el ajuste de las 3 aserciones de forma existentes en
`buildEsClientOptions.test.ts` para incluir el nuevo campo `headers`).
