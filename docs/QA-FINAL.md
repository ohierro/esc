# QA Final — Verificación de cierre de la iteración 1

> Paso 4 del flujo `/iterar`. Generado por el agente `qa` el 2026-07-31, sobre `docs/PLAN.md`
> (última revisión, 835 líneas) con T1–T18 implementadas. Verificación independiente: todos los
> comandos de este informe se han ejecutado yo mismo, no se ha asumido ningún resultado reportado
> por el coordinador.

## 1. Comandos ejecutados (salida real)

```
$ node -v
v22.20.0

$ npm run typecheck
> tsc --noEmit
EXIT_TYPECHECK=0

$ npm run lint
> eslint .
EXIT_LINT=0

$ npm run test
> vitest run
 Test Files  22 passed (22)
      Tests  184 passed (184)
   Duration  2.50s (transform 2.48s, import 6.43s, tests 3.94s)
EXIT_TEST=0

$ rm -rf dist && npm run build
> tsup
ESM dist/index.js     28.70 KB
ESM dist/index.js.map 67.59 KB
ESM ⚡️ Build success in 41ms
EXIT_BUILD=0
$ head -n1 dist/index.js
#!/usr/bin/env node
```

Coincide exactamente con lo reportado por el coordinador: **0/0/0/0 y 184/184 tests en verde**.
Adicionalmente ejecuté 5 veces seguidas `src/index.e2e.test.ts` (el test más sensible a timing,
ver §4) y 3 veces `src/components/App.test.tsx`: **8/8 ejecuciones en verde**, con duraciones
estables (~2.0–2.6s cada una). README y build verificados por comando independiente (no solo
lectura): las 3 cabeceras y las 7 variables de entorno de T18 aparecen literalmente vía `grep`.

## 2. Veredicto de "done"

**Se cumple la definición de "done" de `CLAUDE.md`: los 90 criterios de aceptación identificables
en las 18 tareas del plan están cubiertos por tests que pasan, con verificación real de efecto (no
solo de forma) en los puntos donde el propio plan advierte que esto falló antes.** No encontré
ningún criterio sin cobertura ni ningún test en verde que esté validando la implementación
equivocada (ver búsqueda activa en §4). Esto no significa "cero riesgo": señalo en §5 una lista de
huecos de cobertura y puntos de posible intermitencia que no son criterios incumplidos, sino
observaciones de calidad para vigilar.

## 3. Mapeo criterio → test, tarea por tarea

Leyenda: **E** = test de efecto real (ejercita comportamiento/librería real observable) · **P** =
test de propiedad pura (sin dependencias externas, adecuado para esa capa) · **F** = test que solo
mira la forma de un valor (ver §4 si aplica a código que toca Ink/React/Elasticsearch).

### T1 — Bootstrap
Los 6 criterios se verifican con comandos reales, no con tests: `npm install/typecheck/lint/test/build`
(exit 0, confirmado por mí en §1) + `package.json` con `type:module`/`engines.node>=22` (confirmado
por lectura directa) + smoke test `src/smoke.test.tsx` (`<Text>hola</Text>` vía ink-testing-library,
**E** real de la cadena ESM+JSX+Vitest+Ink). **6/6 cubiertos.**

### T2 — Tipos y `EsClient`
`src/es/types.test.ts` (objeto literal que implementa `EsClient`, falla en typecheck si la interfaz
cambia) + `src/es/errors.test.ts` (`instanceof Error`, `.message` para ambas clases). **2/2
cubiertos, P.**

### T3 — `InMemoryEsClient`
`src/es/InMemoryEsClient.test.ts`, reloj fijo `2026-07-31T12:00:00Z`: orden alfabético de índices,
`queryText` case-insensitive con conteo exacto (3/5), `now-15m` con umbral exacto verificado
(`11:45:00Z`, incluye el borde exacto en la lista de resultados), 2 `termFilters` AND, paginación
`from:40,size:20` con los 5 últimos documentos exactos, sin-coincidencias sin lanzar,
`failConnection` rechazando ambos métodos + test extra del literal de mensaje. **7/7 cubiertos,
todos E (comportamiento real, no shape).**

### T4 — `RealEsClient`
`src/es/RealEsClient.test.ts` + fixtures en `__fixtures__/`: mapeo de 2 filas de `cat.indices`,
mapeo de 3 hits + `total.value`, rechazo con **instancia real** `errors.ConnectionError` importada
de `@elastic/elasticsearch` (no una clase fake) → `EsConnectionError`, `Error` genérico →
`EsQueryError` con mensaje preservado, y body con `bool.must` de 1+1+2 cláusulas. **5/5 cubiertos,
E** — verifiqué además contra los `.d.ts` reales instalados que `cat.indices()` devuelve
`CatIndicesResponse = CatIndicesIndicesRecord[]` (array plano) y `search()` devuelve
`SearchResponse` sin envoltorio `.body`, exactamente las formas que asume `RealEsClient.ts`: no hay
aquí una divergencia oculta del mismo tipo que las de T5/T15.

### T5 — `loadConfig`, `buildEsAuthOptions`, `buildEsClientOptions`
`src/config/loadConfig.test.ts` (7 criterios de precedencia/errores, incluida la no-validación de
`esUrl`) + `src/config/buildEsClientOptions.test.ts`: 4 criterios de `buildEsAuthOptions` (prioridad
apiKey, username/password, vacío, auth incompleta descartada) + 4 de `buildEsClientOptions` (forma
anidada, sin credenciales omite `auth` por completo) + **el criterio de efecto que corrige el bug
real**: construye un `Client` real (`new Client(buildEsClientOptions(cfg))`, sin red) e inspecciona
`client.connectionPool.connections[0].headers.authorization` — `'ApiKey SECRETO'`,
`'Basic ' + base64('user:pass')`, y ausencia total de cabecera sin credenciales. **15/15 cubiertos.**
Verifiqué independientemente que `connectionPool` es un campo público y estable de `Client`
(`lib/client.d.ts:147`), no un acceso a internals frágiles: la regresión queda protegida de forma
sólida.

### T6 — `computeLayout`
`src/layout/computeLayout.test.ts`: los 4 ejemplos exactos, incluido el caso límite `(20,4)` con
`resultsHeight:1` (recalculé la fórmula a mano: `max(6,round(1))=6`, `max(1,4-6)=1` ✓). **4/4
cubiertos, P.**

### T7 — `computePagination`
`src/domain/computePagination.test.ts`: 3 ejemplos exactos + `pageSize<=0` → `RangeError` (ambos
casos, 0 y negativo) + página negativa clampada a 0. **5/5 cubiertos, P.**

### T8 — `buildSearchParams`/`summarizeHit`/`truncateLines`
`buildSearchParams.test.ts` (4 criterios, con asserts negativos `not.toHaveProperty` que confirman
ausencia real de la clave, no solo su valor) + `summarizeHit.test.ts` (recorte a 2 campos, respeto
del ancho, y **fija el formato exacto no especificado por el plan** `"a=x, b=y"` con test dedicado
que documenta la elección, cerrando la observación no bloqueante que dejó el gate de criterios) +
`truncateLines.test.ts` (3 líneas → 2 + resumen, intacto si `maxLines>=n`, y test específico del
literal acentuado "líneas más"). **6/6 cubiertos, P.**

### T9 — Estado + `appReducer`
`src/state/appState.test.ts` + `src/state/appReducer.test.ts` (más de 40 aserciones en total):
`createInitialState` con `pageSize` parametrizado (test específico que usa `50` para detectar un
hardcodeo de `20`), ciclo de foco completo en ambos sentidos sin entrar a `detail`,
`INDICES_LOADING/LOADED/ERROR`, `INDICES_MOVE` simétrico a `RESULTS_MOVE` con clamp y caso de lista
vacía, `SELECT_INDEX`, `FILTERS_MOVE`, ciclo completo de edición de `query`/`termAdd`, **los 5
sub-casos de la transición `dateFrom→dateTo`** (incluido qué valor toma `draft` al saltar, y el
mensaje literal exacto de validación compartido con T12), `FILTERS_CANCEL_EDIT`,
`FILTERS_REMOVE_LAST_TERM`, `RESULTS_MOVE`, `RESULTS_NEXT_PAGE/PREV_PAGE` (clamp, no tocan
`pageSize`/`hits`/`total`), las 3 acciones nuevas `RESULTS_LOADING/LOADED/ERROR` (añadidas en esta
revisión para que T16 tuviera dónde apoyarse) y `RESULTS_OPEN_DETAIL/CLOSE_DETAIL`. Incluye además
**tests de pureza no exigidos explícitamente por el plan** (estado congelado con `Object.freeze`
profundo, verificación de no-mutación) — cobertura de regresión extra, bien recibida. **Todos los
criterios enumerados están cubiertos, P** (capa de estado, sin dependencias externas).

### T10 — `handleKey`
`src/input/handleKey.test.ts`: Tab/Shift+Tab en todos los paneles salvo `detail` (incluida **la
contradicción entre la regla general de Tab y la regla específica de `detail` que el propio plan
documenta haber resuelto** — el test lo verifica explícitamente), `INDICES_MOVE`/`SELECT_INDEX`/
retry-como-`INDICES_LOADING`, `RESULTS_MOVE`/`NEXT_PAGE`/`PREV_PAGE`/`OPEN_DETAIL` en `results`
(incluidas las flechas, que en la primera pasada del gate eran un hueco), `detail` solo reacciona a
Esc, `filters` sin edición (con mapeo explícito fila→campo 0/1/2), modo edición con exclusión de
navegación, Ctrl+C→`'QUIT'` en cualquier estado incluido modo edición, y combinaciones no
contempladas → `null`. **Todos los criterios cubiertos, P.**

### T11 — `IndicesPanel`
`src/components/IndicesPanel.test.tsx`: loading/error (con los 2 literales)/vacío/3 índices con
marcador exacto en la posición correcta (más un test extra que mueve el índice seleccionado para
detectar mutaciones accidentales). **4/4 cubiertos, E** (render real vía ink-testing-library,
`lastFrame()` es la salida real de terminal, no una inspección de props).

### T12 — `FiltersPanel`
`src/components/FiltersPanel.test.tsx`: los 6 criterios + el 7º añadido en esta revisión (mensaje de
fecha inválida, mismo literal que T9) + un test extra que confirma que sin `editingField` no
aparece ninguna línea de edición. **7/7 cubiertos, E.**

### T13 — `ResultsPanel`
`src/components/ResultsPanel.test.tsx`: loading/error/vacío, cabecera exacta `"Página 2/3 · 45
resultados"` (recalculé `computePagination(45,20,1)` a mano: `totalPages=3`, `page+1=2` ✓, coincide),
fila con resumen + marcador, y truncado a `maxRows`. Usa `results.pageSize` del propio estado, no un
prop suelto (confirma el cierre del bloqueante B3 del gate anterior). **6/6 cubiertos, E.**

### T14 — `DetailView`
`src/components/DetailView.test.tsx`: cabecera exacta, JSON íntegro si cabe, y truncado exacto con
`N` correcto (con verificación explícita de que las líneas más allá de `maxLines` **no** aparecen
sueltas, no solo que aparece el resumen). **3/3 cubiertos, E.**

### T15 — `App` shell
`src/components/App.test.tsx` (primer `describe`): los 3 paneles a la vez, ciclo completo de 3 tabs
verificado tab a tab, panel `detail` inicial + Esc, y el criterio de salida **reescrito por el bug
real encontrado** (`waitUntilExit` no existe en `ink-testing-library@4.0.0` — verifiqué
independientemente el `.d.ts` instalado: `Instance` solo expone `rerender, unmount, cleanup, stdout,
stderr, stdin, frames, lastFrame`, confirmando la premisa del plan) sustituido por un spy sobre
`useApp().exit` vía `vi.mock('ink', ...)` parcial, verificado tanto en navegación normal como en
modo edición de filtros. **4/4 cubiertos, E** (excepto el ciclo de foco, que es P/E mixto: usa
`stdin.write` real).

### T16 — Efectos de datos
`src/components/App.test.tsx` (segundo `describe`): montaje → `INDICES_LOADING`→`LOADED` con
`withLatency` (ver §5 sobre esta técnica), selección de índice → `RESULTS_LOADING`→filas, filtro sin
coincidencias → mensaje exacto, `failConnection` → mensaje de error con `"r para reintentar"`,
`PageDown` → `search` reinvocado con `from` recalculado (verificado con `vi.spyOn` inspeccionando los
argumentos exactos de las llamadas 1 y 2, no solo el conteo). **5/5 cubiertos, E**, más **2 tests no
exigidos por los criterios** que refuerzan la calidad: que escribir en el draft sin comprometer NO
dispara una búsqueda nueva, y una protección de condición de carrera (respuesta vieja no pisa una
más nueva) — ambos con aserciones de efecto real (conteo exacto de llamadas al mock).

### T17 — Punto de entrada
`src/index.test.ts` (funciones puras extraídas, sin red ni proceso real): `readConfigFileContents`
con fichero real en un directorio temporal, `loadConfigOrReportError` (válido/JSON inválido/pageSize
inválido, con el mensaje exacto), `createEsClientFromConfig` con `Client` mockeado por `vi.mock`
verificando `requestTimeout:3000` en el objeto recibido, `buildInitialStateFromConfig` con
`pageSize:50` (test diseñado explícitamente para fallar si alguien deja `createInitialState(20)`
hardcodeado — cierra el hueco de wiring que señalé en la segunda pasada del gate), y
`ensureStdinSupportsRawMode` (parcheo de `isTTY`/`setRawMode` sobre un stdin fake). Además,
`src/index.e2e.test.ts`: proceso real `node dist/index.js` con `ESCONSOLE_ES_URL=http://127.0.0.1:1`,
sin stack trace en 1500ms, exit code 0 tras Ctrl+C en ≤1500ms adicionales, cota global de 4000ms con
`SIGKILL`. **Los 4 criterios de T17 cubiertos**; verifiqué independientemente contra
`node_modules/ink/build/components/App.js:208-216` que Ink lanza de verdad si `stdin.isTTY` es falso
al activar raw mode — la razón de ser de `ensureStdinSupportsRawMode` es real, no supuesta, y el
propio test e2e (stdio `pipe`, no TTY) es justo el escenario que dispararía ese throw sin el parche:
por tanto el efecto real de esta función queda cubierto de extremo a extremo aunque su test unitario
en solitario sea de forma (ver nota en §4).

### T18 — README
Verificado por mí con `grep` (no solo lectura): las 3 cabeceras y las 7 variables de entorno
aparecen literalmente. **Cubierto.**

## 4. Búsqueda activa de criterios "de forma, no de efecto"

Por instrucción explícita del coordinador, además de confirmar que los dos bugs conocidos (T15
`waitUntilExit`, T5 `buildEsClientOptions` con auth plana) quedaron con test de efecto real, revisé
uno por uno los puntos de contacto con `ink`, `@elastic/elasticsearch` y `react`:

- **T4 (`RealEsClient`)**: usa **instancias reales** de `errors.ConnectionError` importadas de
  `@elastic/elasticsearch` (no una clase local que "parece" la real) para el test de mapeo de
  errores — efecto real, no forma. Verifiqué además contra `lib/api/types.d.ts:13085`
  (`CatIndicesResponse = CatIndicesIndicesRecord[]`) y `lib/api/api/search.d.ts`
  (`Promise<SearchResponse>`, sin envoltorio) que las formas que `RealEsClient.ts` asume coinciden
  con los tipos reales instalados: no hay aquí una discrepancia oculta del mismo tipo que la de T5.
- **T5**: ya corregido con el test de cabecera `authorization` sobre un `Client` real, y verifiqué
  que `connectionPool` (usado por ese test) es un campo público estable del `Client`
  (`client.d.ts:147`), no un acceso fràgil a un detalle interno no documentado.
- **T15**: el test de Ctrl+C usa `vi.mock('ink', ...)` parcial (conserva `useInput` real, sustituye
  solo `useApp`) — es un mock deliberado y documentado, no una prueba de forma: el disparo de
  `handleKey`→`'QUIT'`→`exit()` se ejercita con la interpretación real de teclado de Ink
  (`useInput` real recibe los bytes de `stdin.write`). El test de Esc en el panel `detail` cita
  `pendingInputFlushDelayMilliseconds` de Ink; **verifiqué que esa constante existe tal cual**
  (`node_modules/ink/build/components/App.js:45`, valor `20`), por lo que la justificación del
  `delay(40)` usado es real y no una suposición.
- **T17 (`ensureStdinSupportsRawMode`)**: **este es el único punto donde encontré un test que, en
  aislamiento, es "de forma"**: `index.test.ts` solo comprueba que la función parchea `isTTY`/
  `setRawMode` sobre un objeto fake, sin montar Ink de verdad. Confirmé, sin embargo, que el efecto
  que motiva la función sí está cubierto — pero por otro test, no por ese: verifiqué en
  `node_modules/ink/build/components/App.js:208-216` (`handleSetRawMode`) que Ink lanza
  `Error('Raw mode is not supported...')` de verdad si `stdin.isTTY` es falso, y el test e2e
  (`index.e2e.test.ts`) lanza el proceso real con `stdio:['pipe','pipe','pipe']` (stdin no-TTY por
  definición) comprobando la ausencia de stack traces — exactamente el escenario que dispararía ese
  `throw` sin el parche. Conclusión: el efecto queda cubierto de extremo a extremo por la
  combinación de ambos tests, aunque valdría la pena, como mejora no bloqueante, añadir un
  comentario cruzado en `index.test.ts` señalando que la cobertura de efecto real vive en el e2e
  (hoy solo está en la cabeza de quien lee ambos ficheros a la vez).
- **T9/T10**: no tocan Ink/React/ES directamente (estado y teclado son objetos planos) — no aplica
  la búsqueda de "forma vs efecto" ahí, y no encontré ningún atajo sospechoso.
- **T11–T14 (paneles)**: todos renderizan con `ink-testing-library` de verdad y comprueban
  `lastFrame()` (la salida de terminal real, procesada por el layout engine de Ink), no props ni
  estructura de elementos React — no son tests de forma.

**Conclusión de la búsqueda**: no encontré ninguna instancia adicional del patrón de los dos bugs
documentados (criterio que valida la forma de un objeto entregado a una dependencia externa sin
contrastar su efecto real). El único test "de forma" que localicé (`ensureStdinSupportsRawMode` en
aislamiento) tiene su efecto real cubierto por otro test (el e2e), así que no lo considero un hueco,
solo una oportunidad de hacer more explícito el enlace entre ambos.

## 5. Riesgos de intermitencia y acoplamiento (no son criterios incumplidos)

1. **`src/index.e2e.test.ts`** (spawn real + cotas de 1500/1500/4000ms): es, como advirtió el
   coordinador, el candidato más claro a intermitencia — depende de arranque de proceso real,
   `npm run build` en `beforeAll` y de que el rechazo TCP a `127.0.0.1:1` sea rápido. Lo ejecuté 5
   veces seguidas en este entorno: **5/5 en verde**, ~2.1–2.6s cada vez, con margen amplio respecto
   a las cotas (1500/1500/4000ms). Es una prueba razonablemente robusta gracias al puerto reservado
   (rechazo de loopback, no depende de que exista o no un servicio real) y al `SIGKILL` de
   seguridad, pero sigue siendo, por naturaleza, un test de proceso+tiempo real: en una CI muy
   cargada (o con reintentos del cliente oficial más lentos de lo esperado) podría fallar
   ocasionalmente por temporización, no por regresión de código. Recomendación: vigilarlo como
   candidato a "retry" en CI si empieza a fallar de forma esporádica; no requiere acción ahora.
2. **`pendingInputFlushDelayMilliseconds = 20` (constante interna de Ink)**: el test de Esc en
   `App.test.tsx` usa `delay(40)`, justificado y verificado por mí como real (ver §4). El
   acoplamiento es legítimo dado que no hay alternativa pública documentada por Ink para
   desambiguar Esc de una secuencia CSI, pero es un acoplamiento a un detalle de implementación no
   exportado: si una futura versión de `ink` aumentara ese valor, este test concreto empezaría a
   fallar de forma intermitente (no de forma consistente), un tipo de fallo más difícil de
   diagnosticar que una rotura limpia. Recomendación no bloqueante: si se actualiza `ink` en el
   futuro, revisar primero ese valor.
3. **`withLatency` (25ms) en los tests de T16**: justificado con una explicación empírica concreta
   (Ink agrupa actualizaciones del mismo tick en un solo frame; sin latencia el estado `'loading'`
   nunca produce su propio frame). Es una técnica legítima — no enmascara nada, al contrario: sin
   ella el test de `"Cargando resultados..."` sería un falso negativo silencioso (pasaría por
   casualidad sin ejercitar realmente el estado intermedio). Los tests que **no** necesitan observar
   el estado `'loading'` (p. ej. el de condición de carrera, o el de "escribir sin comprometer no
   dispara búsqueda") usan `InMemoryEsClient` sin latencia, correctamente. No until es un problema,
   solo un detalle de implementación de test a documentar si se toca este fichero en el futuro.
4. **`eslint-disable-next-line react-hooks/exhaustive-deps` en `App.tsx`**: la justificación (evitar
   un bucle de recargas por incluir `results.total`/`results.pageSize`, que el propio efecto
   produce) **se sostiene técnicamente**: al no estar en el array de dependencias, el efecto lee su
   valor más reciente en cada ejecución (la clausura de cada render es fresca; solo cambia *cuándo*
   se re-ejecuta, no *qué* valores usa dentro), así que no hay riesgo de leer un `total`/`pageSize`
   obsoleto — solo se evita que el efecto se dispare de nuevo únicamente porque él mismo cambió
   `total`. El test `"seleccionar el primer indice..."` (T16) confirma indirectamente que tras la
   carga inicial no se dispara una segunda búsqueda espontánea (`searchSpy` se llama las veces
   esperadas, no de más), aunque no hay un test que documente explícitamente "qué pasaría si se
   quitara el disable" (sería redundante: TypeScript/ESLint ya lo impedirían). Doy la justificación
   por válida.
5. **`.npmrc` con `legacy-peer-deps=true`**: no es un criterio de ninguna tarea, pero indica que hay
   al menos un conflicto de peer-dependencies entre las versiones fijadas (probablemente
   `ink`/`ink-testing-library`/`react@19.2` con algún paquete que aún declara peers de React 18).
   No afecta a la validez de los tests ya ejecutados, pero es una señal a vigilar en próximas
   actualizaciones de dependencias (un `npm install` sin ese flag podría fallar en otra máquina).

## 6. Huecos de cobertura adicionales (más allá de los criterios explícitos)

No encontré caminos de negocio sin ningún test, pero señalo, sin que bloqueen el cierre:

- El evento `resize` de `process.stdout` en `src/index.tsx` sigue sin criterio de aceptación, tal y
  como el plan declara explícitamente ("glue no testeable a propósito") — decisión de alcance ya
  documentada y aceptada en la revisión 2, no un olvido.
- No hay ningún test que verifique el comportamiento de la app cuando `EsQueryError` (en vez de
  `EsConnectionError`) llega hasta el panel de índices/resultados vía los efectos de T16 (los tests
  de T16 solo ejercitan el camino feliz y `failConnection`/sin-coincidencias, no un error 4xx real
  propagado de extremo a extremo App→RealEsClient). El mapeo `EsQueryError` en sí está bien
  testeado en T4 de forma aislada, así que no es un criterio incumplido, pero sí un camino de
  integración (T16) no ejercitado explícitamente.
- No hay test de que `ensureStdinSupportsRawMode` se invoque realmente antes de `render()` en
  `main()` (la función `main()` en sí no está exportada ni testeada de forma unitaria, solo a través
  del e2e); es coherente con la decisión de dejar `main()`/el `resize` como glue mínima no
  testeable, pero lo señalo por transparencia.

## 7. Conclusión

Verificación independiente completa: comandos ejecutados por mí con los mismos resultados
reportados, 90 criterios de aceptación de T1–T18 localizados y mapeados a tests concretos, todos en
verde. Búsqueda activa de la clase de defecto que ya se coló dos veces (forma vs. efecto) en todo el
código que toca `ink`/`@elastic/elasticsearch`/`react`: no encontré una tercera instancia sin cubrir.
Los puntos de posible intermitencia (§5) son inherentes a probar timing real de una TUI y un proceso
real de arranque, están bien mitigados con esperas activas y cotas explícitas, y no constituyen
criterios incumplidos.

**Veredicto: iteración completa según la definición de "done" de `CLAUDE.md`.** No hay lista de
defectos que entregar a `node-dev`.
