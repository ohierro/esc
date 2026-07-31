# QA Gate — Validación de criterios de aceptación (Iteración 1)

> Generado por el agente `qa` el 2026-07-31, sobre `docs/PLAN.md`. Paso 2 del flujo `/iterar`.
> Esta validación es únicamente de criterios de aceptación — no se ha escrito código ni tests todavía.

## 1. Veredicto global

**BLOQUEADO.**

El plan es, en general, muy sólido: la mayoría de tareas (T1, T2, T3, T7, T11, T14, T15, T18) tienen
criterios específicos, completos y verificables sin red ni reloj real. Pero hay **7 problemas de bloqueo
reales** — uno matemático (fórmula de `computeLayout` vs. su propio ejemplo de guarda), dos de acciones de
`AppAction` referenciadas en una tarea pero nunca definidas/testeadas en otra, uno de un dato (`pageSize`)
que no tiene sitio en la forma de estado acordada, uno de transición de estado subespecificada
(`dateFrom → dateTo`), uno de una promesa de testeo que la propia arquitectura hace imposible de cumplir
(prioridad `esApiKey`), y uno de dependencia de red real en un criterio de aceptación pese a que el objetivo
explícito de la iteración es "e2e deterministas sin red ni reloj real". Ninguno requiere rediseñar el plan;
todos son ajustes puntuales y acotados. Recomiendo que `architect` los resuelva (o el propio `qa`/`node-dev`
propongan la redacción concreta que doy más abajo y el usuario la confirme) antes de arrancar T1.

## 2. Tabla por tarea

| Tarea | Veredicto | Motivo (una línea) |
|---|---|---|
| T1 | OK | Criterios objetivos, exit codes y strings comprobables por comando; sin ambigüedad. |
| T2 | OK | Typecheck + test de errores, determinista y completo para el alcance de la tarea. |
| T3 | OK | Reloj fijo inyectado, casos feliz/edge/error cubiertos (incl. `failConnection`). |
| T4 | OBSERVACIÓN | Bien especificada en sí misma, pero su contrato (`Pick<Client,'cat'\|'search'>` + `defaultDateField`) hace imposible cumplir lo que T5 promete sobre la prioridad `esApiKey` (ver bloqueante #5). |
| T5 | BLOQUEANTE | Afirma que la prioridad `esApiKey` > `esUsername/esPassword` "se resuelve en `RealEsClient`", pero ningún criterio de T4/T5/T17 la testea, y T4 ni siquiera recibe esos campos. |
| T6 | BLOQUEANTE | El ejemplo de guarda `computeLayout(20,4)` contradice la propia fórmula documentada (da `resultsHeight = -2`, no `>0`). |
| T7 | OK | Fórmula, ejemplos numéricos y edge cases (`pageSize<=0`, página negativa) coherentes y verificables. |
| T8 | OBSERVACIÓN | Formato exacto de salida de `summarizeHit` (separador, dónde trunca) no está definido con un literal, solo con propiedades. |
| T9 | BLOQUEANTE | No define `INDICES_MOVE` (usado por T10); no dice de dónde sale `pageSize` para `RESULTS_NEXT_PAGE/PREV_PAGE`; transición `dateFrom→dateTo` no especifica qué pasa con `draft` ni el caso de commitear `dateTo`. |
| T10 | BLOQUEANTE | Usa la acción `INDICES_MOVE` que T9 no define; no cubre flechas arriba/abajo en `focusedPanel:'results'` pese a que `RESULTS_MOVE` existe y el mapa de teclas lo sugiere de forma general. |
| T11 | OK | Estados loading/error/empty/success y marcador de selección, todo con strings literales comprobables. |
| T12 | OK | Formatos literales para las 3 líneas fijas y validaciones; observación menor sobre la línea de edición en curso (ver abajo). |
| T13 | OBSERVACIÓN | Bien especificada en sí misma, pero el prop `pageSize` depende de la misma laguna de origen de dato que T9 (bloqueante #3). |
| T14 | OK | Cabecera literal, y comportamiento de truncado coherente con `truncateLines` (T8). |
| T15 | OK | Composición, ciclo de foco y salida por Ctrl+C bien definidos; observación menor sobre el límite temporal (`<1s`). |
| T16 | OBSERVACIÓN | "Tras un tick" es informal (debería fijar el mecanismo de espera determinista); el mensaje exacto de `EsConnectionError` en `failConnection` no está canonizado (aceptable, pero mejorable). |
| T17 | BLOQUEANTE | Los dos primeros criterios dependen de arrancar un proceso real e intentar conectar por red real a `localhost:9200`, sin cota de tiempo — contradice el objetivo explícito de "e2e deterministas sin red ni reloj real". |
| T18 | OK | Verificable literalmente por `grep`, sin ambigüedad. |

## 3. Lista de bloqueantes

### B1 — T5/T4: prioridad `esApiKey` sin task que la pueda testear
- **Criterio afectado**: T5, criterio 7: *"con `esApiKey` y `esUsername`/`esPassword` presentes a la vez, ambos
  quedan en el `AppConfig` resultante (la prioridad de uso se resuelve en `RealEsClient`, no aquí)"*.
- **Por qué no sirve**: T4 define el constructor de `RealEsClient` como `(client: Pick<Client,'cat'|'search'>,
  defaultDateField: string)` — **no recibe** `esApiKey`/`esUsername`/`esPassword` en ningún momento. Esos
  campos solo existen en `AppConfig` y se usarían para construir el `Client` de `@elastic/elasticsearch` en
  `src/index.tsx` (T17). Ni T4 ni T17 tienen un criterio de aceptación que verifique esa prioridad. El
  resultado es una decisión de producto relevante para conectar a clusters con seguridad (auth) que queda
  sin ningún test posible tal como está repartida.
- **Redacción propuesta**: extraer una función pura y testeable, p.ej. en `src/config/`:
  ```ts
  function buildEsAuthOptions(cfg: AppConfig): { apiKey: string } | { username: string; password: string } | {}
  ```
  y añadir a T5 (o a una T5-bis) el criterio: *"`buildEsAuthOptions({esApiKey:'k', esUsername:'u',
  esPassword:'p', ...})` devuelve `{apiKey:'k'}` exclusivamente (no incluye username/password);
  `buildEsAuthOptions({esUsername:'u', esPassword:'p', ...})` devuelve `{username:'u', password:'p'}`;
  sin ninguno de los tres devuelve `{}`."* T17 pasaría a usar esa función pura al construir el `Client`,
  quedando esta parte cubierta por tests unitarios sin tocar Ink ni red.

### B2 — T6: ejemplo de guarda contradice la fórmula
- **Criterio afectado**: T6, criterio de guarda: *"`computeLayout(20,4)` no lanza y devuelve todos los
  valores `>0`"*.
- **Por qué no sirve**: aplicando la fórmula documentada, `topRowHeight = max(6, round(4*0.25)) = max(6,1) =
  6`, y `resultsHeight = height - topRowHeight = 4 - 6 = -2`. El criterio pide `resultsHeight > 0` pero la
  propia fórmula del plan produce `-2` para esa entrada. O la fórmula está incompleta (falta un clamp) o el
  ejemplo de guarda es el que está mal elegido; tal como está, un test fiel a la fórmula documentada
  **fallará siempre**, y un test fiel al criterio obligaría a inventar un clamp no especificado (arbitrario
  entre implementaciones).
- **Redacción propuesta** (dos opciones, a elegir por `architect`, no ambas):
  - (a) Cambiar el ejemplo de guarda a una entrada donde la fórmula sí da resultados positivos, p.ej.
    `computeLayout(20,10)` (`topRowHeight=max(6,round(2.5))=6`... aún da `resultsHeight=4`, válido) — usar
    esa combinación en vez de `(20,4)`, y aclarar el rango mínimo soportado de `height` (p.ej. "no se admite
    `height < 7`; comportamiento para tamaños menores queda fuera de alcance").
  - (b) Añadir el clamp a la fórmula: `resultsHeight = max(1, height - topRowHeight)` y añadir un criterio
    explícito para el caso límite: `computeLayout(20,4)` → `resultsHeight === 1` (valor exacto, no solo `>0`).

### B3 — T9: `pageSize` sin origen definido en el estado
- **Criterio afectado**: T9, criterio de `RESULTS_NEXT_PAGE`/`RESULTS_PREV_PAGE`: *"recalculan `page` con
  `computePagination(total, pageSize, page±1)`"*; y T13, prop `pageSize: number` de `ResultsPanel`.
- **Por qué no sirve**: la forma de estado global (`AppState`/`ResultsState`) documentada en el plan **no
  incluye ningún campo `pageSize`** en ningún sitio (ni en `ResultsState`, ni en `AppState`, ni hay una
  sección de "config en estado"). El reducer, que según la decisión 2 es puro `(state, action) => state`
  sin acceso a `AppConfig`, no tiene de dónde sacar `pageSize` para ese cálculo. Sin definir esto,
  `node-dev` no puede implementar el reducer de forma determinista y `qa` no puede escribir el test porque
  no sabe si `pageSize` viaja en el payload de la acción, en un campo nuevo de `ResultsState`, o en un campo
  de configuración añadido a `AppState`.
- **Redacción propuesta**: añadir `pageSize: number` a `ResultsState` (poblado al construir
  `initialState` a partir de `AppConfig`, y fijo durante toda la sesión), y reescribir el criterio de T9 así:
  *"`RESULTS_NEXT_PAGE` recalcula `page` con `computePagination(results.total, results.pageSize,
  results.page+1)` y actualiza únicamente `results.page`/`results.from`; idem `RESULTS_PREV_PAGE` con
  `page-1`."* Esto también resuelve de dónde sale el prop `pageSize` de `ResultsPanel` en T13 (viene de
  `state.results.pageSize`).

### B4 — T10 usa `INDICES_MOVE`, acción que T9 nunca define
- **Criterio afectado**: T10: *"Con `focusedPanel='indices'`: `{upArrow:true}`→`INDICES_MOVE(-1)`,
  `{downArrow:true}`→`INDICES_MOVE(1)`..."*.
- **Por qué no sirve**: la lista completa de acciones de reducer con sus criterios en T9 no incluye
  `INDICES_MOVE` en ningún punto (sí incluye `RESULTS_MOVE`, análogo pero para el panel de resultados). No
  hay ninguna especificación de cómo debe comportarse el reducer ante `INDICES_MOVE` (¿clampa en
  `[0, items.length-1]` sin wrap, igual que `RESULTS_MOVE`? ¿qué pasa si `items` está vacío o en estado
  `loading`/`error`?). `node-dev` implementaría esto a ciegas y `qa` no tendría con qué contrastar el
  resultado.
- **Redacción propuesta**: añadir a T9 un criterio simétrico al de `RESULTS_MOVE`: *"`INDICES_MOVE(delta)`
  mueve `indices.selectedIndex` clampado en `[0, indices.items.length-1]` sin wrap; con `items.length===0`
  deja `selectedIndex=0` y no lanza."*

### B5 — T10: sin cobertura de flechas arriba/abajo en el panel de resultados
- **Criterio afectado**: T10, sección `focusedPanel='results'` — solo cubre `pageDown`/`pageUp`/`return`.
- **Por qué no sirve**: `RESULTS_MOVE` existe en T9 (mueve `selectedIndex` dentro de los hits de la página
  actual) y el mapa de teclas global dice "Mover selección arriba/abajo ↑/↓" sin restringirlo a un panel
  concreto (a diferencia de PageUp/PageDown, que sí dice "solo panel resultados"). Tal como está redactado
  T10, no queda explícito si ↑/↓ deben mover `selectedIndex` dentro de resultados o si esta iteración no lo
  soporta — y sin ese criterio, un test de `handleKey` para `{upArrow:true}` con `focusedPanel:'results'`
  queda indefinido.
- **Redacción propuesta**: añadir a T10: *"Con `focusedPanel='results'`: `{upArrow:true}`→`RESULTS_MOVE(-1)`,
  `{downArrow:true}`→`RESULTS_MOVE(1)`."*

### B6 — T9: transición `dateFrom → dateTo` subespecificada
- **Criterio afectado**: T9: *"`FILTERS_COMMIT_EDIT` con `editingField='dateFrom'` y `draft` válido pasa
  automáticamente a `editingField='dateTo'` (no se cierra la edición todavía)..."*.
- **Por qué no sirve**: no se especifica (a) qué valor toma `draft` en el nuevo estado `editingField='dateTo'`
  (¿se resetea a `filters.dateRange.to` actual, o conserva el valor de `from` recién comprometido?, y (b) no
  hay ningún criterio para comprometer ese segundo paso — ¿qué hace `FILTERS_COMMIT_EDIT` cuando
  `editingField==='dateTo'`? ¿Escribe `draft` en `dateRange.to` y cierra edición (como el caso `'query'`)?
  ¿También valida formato y puede rechazar con `validationError`? Ninguna de estas preguntas tiene
  respuesta en el plan, y son necesarias para escribir el test.
- **Redacción propuesta**: añadir a T9: *"Al pasar a `editingField='dateTo'`, `draft` se fija a
  `filters.dateRange.to` (estado actual, no el valor de 'from' recién comprometido). `FILTERS_COMMIT_EDIT`
  con `editingField='dateTo'` y `draft` válido (ISO o `''`) copia `draft` a `dateRange.to`, limpia
  `editingField`/`draft`/`validationError` y cierra la edición; con `draft` inválido mantiene
  `editingField='dateTo'` y fija `validationError`."*

### B7 — T17: criterios 1 y 2 dependen de red real, sin cota temporal
- **Criterio afectado**: T17, criterios 1 y 2: *"`npm run build && node dist/index.js` no lanza excepción
  no controlada... aunque no haya cluster ES disponible... verificable comprobando el exit code..."* y
  *"Con `ESCONSOLE_ES_URL` inválida... la app arranca igualmente"*.
- **Por qué no sirve**: ambos criterios exigen levantar un proceso Node real que, al montar `<App
  esClient={new RealEsClient(new Client({node: config.esUrl}), ...)} />`, intentará una conexión TCP real
  contra el valor de `esUrl` (por defecto `http://localhost:9200`, o una URL "inválida" en el segundo caso).
  Esto contradice el objetivo explícito de la propia iteración ("QA pueda escribir e2e deterministas **sin
  red ni reloj real**"): el resultado depende de qué haya (o no) escuchando en el puerto 9200 del entorno
  donde corran los tests (CI, máquina del dev, etc.), y del tiempo real que tarde el cliente oficial de
  Elasticsearch en fallar la conexión — no hay cota de tiempo definida para el test, con riesgo real de
  bloqueo/flakiness si el intento de conexión tarda más de lo esperado. Nada en el plan liga
  `requestTimeoutMs` a este arranque tampoco (ver hueco de cobertura #4).
- **Redacción propuesta**: mantener el criterio de "no unhandled exception ni stack trace crudo" pero
  desacoplarlo de la red real y acotarlo en el tiempo:
  *"Con `ESCONSOLE_ES_URL` apuntando a un puerto que rechaza conexiones de forma inmediata (p.ej. servidor
  HTTP local que se cierra antes del arranque, o `http://127.0.0.1:1`), `node dist/index.js` no debe
  imprimir un stack trace no controlado por stdout/stderr en los primeros 2000ms; enviarle `` a los
  2000ms debe hacer que el proceso termine con exit code `0` en como máximo otros 2000ms (test con timeout
  total acotado, matando el proceso y marcando fallo si excede el límite)."* Alternativamente, mover esta
  verificación fuera de la suite unitaria/e2e determinista a una comprobación manual de "smoke test" post-
  build, documentada como tal y no como criterio automatizado de Vitest.

## 4. Observaciones no bloqueantes

- **T4** (contrato): si se resuelve B1 añadiendo `buildEsAuthOptions`, conviene aclarar en T4 que
  `RealEsClient` sigue sin conocer credenciales — la nota ya es correcta, solo hay que alinear T5.
- **T8** (`summarizeHit`): fijar un ejemplo con salida literal completa (p.ej. exacto string esperado para
  `summarizeHit({a:'x',b:'y',c:'z'}, 20)`) evitaría que dos implementaciones razonables (distinto separador,
  distinto punto de truncado) pasen tests distintos y produzcan resultados visualmente distintos en
  `ResultsPanel` (T13) sin que ningún test lo detecte.
- **T9** (validación de fecha): el criterio de `dateFrom` inválido dice "no ISO ni date-math" sin dar
  ejemplos concretos válidos/ inválidos. Recomendado fijar al menos: válidos `'2026-07-31T00:00:00Z'` y
  `'now-15m'` (mismo patrón `now-Nm/h/d` que usa `InMemoryEsClient` en T3); inválidos `''` con formato
  incorrecto tipo `'not-a-date'` y `'now-15'` (sin unidad). Así T3 y T9 comparten la misma noción de
  "date-math válido" en vez de quedar como dos interpretaciones independientes.
- **T9** (`termAdd`): no se especifica qué pasa si `draft` tiene más de un `'='` (p.ej. `'a=b=c'`).
  Recomendado: "se parte por el primer `'='`; el resto queda en `value`".
- **T10** (retry): "`r` en estado error → acción de retry de índices" no dice si es literalmente la acción
  `INDICES_LOADING` ya existente en T9 o una acción nueva. Aclarar cuál, para que el test de `handleKey`
  compare contra un valor concreto.
- **T10** (mapeo fila→campo): los ejemplos de `FILTERS_START_EDIT` solo se dan de forma genérica
  ("el campo correspondiente a `focusedRow`"); un ejemplo explícito por fila (0→`'query'`, 1→`'dateFrom'`,
  2→`'termAdd'`) eliminaría cualquier duda.
- **T12** (línea de edición en curso): el criterio solo pide que el `draft` aparezca visible en pantalla, sin
  fijar el formato exacto de esa línea; aceptable (es testeable con `.toContain`), pero un ejemplo literal
  reduciría el margen de interpretación entre `node-dev` y `qa`.
- **T15** (`waitUntilExit() < 1s`): criterio basado en tiempo real de reloj; con margen de 1s el riesgo de
  flakiness es bajo, pero conviene no bajar ese margen y evitar temporizadores internos reales en el propio
  componente (nada en el plan los introduce, así que hoy no hay problema, solo una recomendación preventiva).
- **T16** ("tras un tick"): expresión informal. Recomendado fijar el mecanismo determinista de espera en el
  propio criterio (p.ej. "tras `await` de una promesa resuelta con microtask flush, sin `setTimeout` real",
  o usar el patrón estándar de `ink-testing-library` con `rerender`/reflow tras resolver la promesa mockeada
  de `InMemoryEsClient`).
- **T16** (mensaje de error de conexión): el texto exacto que produce `EsConnectionError` con
  `failConnection:true` no está canonizado en T3; es aceptable porque el mismo test controla ambos lados,
  pero fijar un mensaje canónico (p.ej. `'Connection refused'`) en T3 evitaría instancias divergentes entre
  distintos tests que lo reutilicen.

## 5. Cobertura — comportamientos del plan sin ningún criterio que los cubra

- **Prioridad `esApiKey` sobre `esUsername`/`esPassword`** (decisión 3 + tabla de configuración): ningún
  task tiene un criterio de aceptación que la verifique tal como está repartido el trabajo (ver bloqueante
  B1). Es el hueco de cobertura más relevante porque afecta a la conectividad real con clusters protegidos.
- **Uso real de `requestTimeoutMs`**: el campo existe en `AppConfig`/tabla de T5, pero ninguna tarea prueba
  que ese valor se aplique en algún sitio (ni en la construcción del `Client` en T17, ni en `RealEsClient`
  en T4). Si es "glue no testeable" a propósito (como el resto de `src/index.tsx`), conviene decirlo
  explícitamente para no dejarlo como un olvido.
- **Suscripción a `resize` de `process.stdout`** (mencionada en la decisión 5 y en la descripción de T17):
  ninguna tarea comprueba que un evento de resize real recalcule `computeLayout` y vuelva a renderizar con
  las nuevas dimensiones. Dado que vive en la capa "glue no testeable" (decisión 2), esto puede ser
  intencional — pero conviene confirmarlo explícitamente en vez de dejarlo implícito, para que no se lea
  como un olvido de cobertura.
- **`INDICES_MOVE` y flechas ↑/↓ en el panel de resultados**: ya cubiertos como bloqueantes B4/B5 arriba, se
  listan aquí también porque son, en esencia, huecos de cobertura sobre comportamiento descrito en el mapa
  de teclas ("Mover selección arriba/abajo") que ninguna tarea termina de cerrar.

---

## Resumen para continuar

Antes de que `node-dev` empiece T1, recomiendo que `architect` (o el usuario, si prefiere decidir
directamente) resuelva los 7 bloqueantes anteriores. Son cambios acotados al propio `docs/PLAN.md` — no
implican rediseñar la arquitectura ni las decisiones ya cerradas con el usuario (zonas de la UI, stack,
filtros de la iteración). Una vez actualizado el plan con estas correcciones, puedo re-validar en una
siguiente pasada de este mismo gate.

---

## Segunda pasada — Revisión 2 del plan (2026-07-31)

> Re-validación sobre `docs/PLAN.md` Revisión 2 (714 líneas, reemplazo íntegro). Sigo sin escribir tests ni
> código; esto es únicamente una re-validación de criterios. Se mantiene intacta la primera pasada arriba.

### Veredicto global (revisión 2)

**APTO PARA DESARROLLO**, con una condición puntual: los 7 bloqueantes originales quedan **resueltos**,
pero la corrección de B3 introduce **un hueco de wiring nuevo** (ver más abajo) que solo afecta a T15/T17 —
no bloquea el arranque de T1 ni el trabajo de T1–T14, T16 (que pueden empezar tal cual), pero debe cerrarse
antes de dar T15/T17 por terminadas. Recomiendo a `architect` una corrección de una línea (ver más abajo)
antes de que `node-dev` llegue a esas dos tareas; no hace falta bloquear el resto del pipeline mientras
tanto.

### Estado de los 7 bloqueantes originales

| ID | Estado | Motivo |
|---|---|---|
| B1 — prioridad `esApiKey` | **RESUELTO** | T5 añade `buildEsAuthOptions`/`buildEsClientOptions` puras con ~6 criterios explícitos (prioridad de `apiKey`, descarte de auth incompleta, objeto vacío sin credenciales); T4 declara explícitamente que `RealEsClient` no conoce credenciales ni `requestTimeoutMs`; T17 las consume al construir `new Client(buildEsClientOptions(config))`. Sin duplicación de responsabilidad entre T4/T5/T17: T5 testea la lógica pura, T17 solo testea el punto de integración (que efectivamente se llama y se usa el resultado). Ver observación menor abajo sobre el anidado `auth:{...}` vs. spread plano. |
| B2 — fórmula `computeLayout` | **RESUELTO** | Verificado también por mí de forma independiente: `resultsHeight = max(1, height - topRowHeight)` reproduce los 4 ejemplos exactos, incluido `(20,4) → resultsHeight:1` (antes `-2` sin el clamp). Los otros 3 ejemplos no se ven afectados por el clamp (ya daban `resultsHeight ≥ 4`), así que no hay ejemplos numéricos desactualizados en el resto del documento (revisé también `computePagination` y la cabecera de T13: siguen siendo consistentes entre sí, ver B3). |
| B3 — origen de `pageSize` | **PARCIAL** | La forma de estado está bien resuelta: `pageSize` vive en `results.pageSize`, se fija una única vez en `createInitialState(pageSize)` y el reducer sigue siendo puro `(state, action) => state` sin necesitar `AppConfig`. T13 ya no tiene el prop suelto y lee `results.pageSize`; T9 recalcula página con `results.pageSize`; todo coherente entre sí. **Pero la corrección abre un hueco nuevo**: ver más abajo. |
| B4 — `INDICES_MOVE` | **RESUELTO** | T9 la define de forma simétrica a `RESULTS_MOVE` (clamp `[0, items.length-1]`, sin wrap, no-op con lista vacía), coincide exactamente con el uso que T10 hace de ella. |
| B5 — flechas en panel de resultados | **RESUELTO** | T10 añade `upArrow`→`RESULTS_MOVE(-1)` / `downArrow`→`RESULTS_MOVE(1)` para `focusedPanel:'results'`. |
| B6 — transición `dateFrom → dateTo` | **RESUELTO** | T9 detalla los 5 sub-casos que faltaban: valor de `draft` al saltar (el `to` actual, no el `from` recién comprometido), commit válido/inválido en `dateFrom`, commit válido/inválido en `dateTo` con cierre de edición. De paso cierra también la observación no bloqueante de la primera pasada sobre falta de ejemplos concretos de "ISO o date-math" (ahora da ejemplos literales: `'2026-07-31T00:00:00Z'`, `'now-15m'` válidos; `'not-a-date'`, `'now-15'` inválidos). |
| B7 — red real en T17 | **RESUELTO** | Sustituye `localhost:9200` (no determinista: depende de si hay algo escuchando) por `http://127.0.0.1:1` (puerto reservado, rechazo TCP inmediato en loopback, no depende de servicio real alguno) y acota el test a 500ms/1500ms/3000ms con `SIGKILL` de por medio. El criterio de "URL inválida" se movió correctamente a un test unitario puro de `loadConfig` (T5), evitando duplicar el mismo caso como test de proceso real. Se añade además un 4º criterio que verifica sin red que `requestTimeoutMs` llega al objeto pasado a `new Client(...)`, cerrando el hueco de cobertura correspondiente. Queda un riesgo residual menor (ver observaciones). |

### Bloqueante nuevo introducido por la corrección de B3

**Wiring de `pageSize` real (env/fichero) hasta `results.pageSize` en producción, sin criterio que lo
verifique.**

- T15 dice literalmente: *"Monta `useReducer(appReducer, initialState o createInitialState(20) si no se
  pasa)`"* — el `20` está hardcodeado en la propia descripción de `App`, no derivado de ninguna config.
- T16 solo añade los props `esClient` y `defaultDateField` a `App`; no añade ningún prop de `pageSize` ni de
  `AppConfig`.
- T17 dice que construye el `Client` con `buildEsClientOptions(config)` y llama a `render(App ...)`, pero no
  especifica en ningún punto que construya explícitamente `initialState = createInitialState(config.pageSize)`
  y lo pase a `App`. No hay ningún criterio de aceptación (en T15, T16 o T17) que verifique que
  `ESCONSOLE_PAGE_SIZE=50` (o el valor del fichero de config) termine reflejado en `results.pageSize` de la
  app en ejecución.
- **Consecuencia práctica si nadie lo corrige**: `node-dev` podría implementar `App` tal cual dice T15 (usar
  `createInitialState(20)` como único punto donde nace `results.pageSize` cuando no se pasa `initialState`) y
  que `src/index.tsx` nunca pase un `initialState` explícito — en cuyo caso **la variable de entorno
  `ESCONSOLE_PAGE_SIZE` documentada en la tabla de configuración y en el README (T18) no tendría ningún
  efecto real**, un bug funcional que ningún test de la suite detectaría, porque cada test unitario/integración
  fija su propio `initialState` o `pageSize` explícitamente y nunca ejercita el camino real de arranque con
  variable de entorno personalizada.
- **Por qué no es tan grave como los 7 originales**: no impide escribir ni ejecutar ningún test de T1–T14 ni
  de T16 (todos fijan sus propios valores explícitos); solo afecta al punto de integración final en T17 (y a
  la honestidad de la descripción de T15). Es exactamente el mismo tipo de problema que ya se resolvió para
  `requestTimeoutMs` en B7 — falta aplicar la misma solución a `pageSize`.
- **Redacción propuesta** (mismo patrón que se usó para `requestTimeoutMs`): añadir a T17 un criterio
  gemelo al 4º ya existente: *"Test unitario (sin red, sin proceso real): dado un `AppConfig` con
  `pageSize:50`, el `initialState` que `src/index.tsx` construye y pasa a `<App>` (extraído a una función
  auxiliar testeable, p.ej. `buildInitialAppState(config)`, o verificado espiando `createInitialState`)
  tiene `results.pageSize === 50`."* Y ajustar la frase de T15 a: *"...`initialState` (obligatorio en
  producción; `createInitialState(20)` solo se usa como valor por defecto para tests/smoke que no necesitan
  fijar `pageSize`)"* para que quede explícito que el `20` no es el camino real de producción.

### Observaciones no bloqueantes nuevas (introducidas por, o detectadas en, la revisión 2)

- **T5 — forma de `buildEsClientOptions`**: el criterio dice *"la forma exacta de anidado (`auth:{apiKey}`
  vs. spread plano) la fija `node-dev`"*, pero la firma de tipos ya declarada (`{node, requestTimeout} &
  EsAuthOptions`, una intersección) fija matemáticamente la forma plana (spread), no deja margen para un
  campo anidado `auth`. Es una contradicción menor entre la prosa y la firma; no bloquea porque la firma de
  tipos manda y ya es determinista (`npm run typecheck` lo forzaría), pero recomiendo alinear el texto:
  quitar la frase sobre "node-dev decide el anidado" y decir simplemente que la forma es la que fija la
  firma (`apiKey`/`username`/`password` en el nivel superior del objeto).
- **T17 / B7 — margen de reintentos del cliente oficial**: `http://127.0.0.1:1` es muy fiable para un
  rechazo TCP casi instantáneo en loopback, pero si `@elastic/elasticsearch` aplica su política de reintentos
  por defecto (`maxRetries`) antes de rechazar definitivamente, el margen de 500ms debería seguir siendo
  amplio en la práctica, pero no es matemáticamente cero el riesgo de flakiness bajo una máquina de CI muy
  cargada. Recomendación no bloqueante: o bien fijar `maxRetries:0` en las opciones que usa este test
  concreto, o ampliar el margen de 500ms a algo como 1500/2000ms para tener más colchón; no es necesario
  para aprobar el gate.
- Las observaciones no bloqueantes de la primera pasada que **no formaban parte de los 7 bloqueantes**
  (formato exacto de `summarizeHit`, parseo de `termAdd` con múltiples `=`, nombre de la acción de "retry" en
  T10, ejemplos explícitos fila→campo en `FILTERS_START_EDIT` — este último de hecho ya se resolvió de
  paso en T10 revisión 2, que ahora sí da el mapeo `0→'query', 1→'dateFrom', 2→'termAdd'` explícitamente)
  siguen abiertas donde no se resolvieron, pero **no bloquean** el arranque; se mantienen como mejoras
  recomendadas para cuando se implementen esas tareas.

### Conclusión de la segunda pasada

Los 7 bloqueantes están resueltos correctamente y sin introducir contradicciones nuevas de peso, salvo el
hueco de wiring de `pageSize` señalado arriba (mismo patrón que `requestTimeoutMs`, mismo tipo de arreglo).
Con ese único ajuste en T17 (y la matización de una frase en T15), el plan queda completo para las 18
tareas. No es necesario repetir una tercera pasada completa: basta con que `architect` añada el criterio
propuesto a T17 y ajuste la frase de T15; `node-dev` puede empezar T1 sin esperar a ese ajuste, ya que no
afecta a ninguna tarea anterior a T15.
