# Plan de arquitectura - Iteracion 1: TUI de consulta a Elasticsearch/OpenSearch

> Generado por el agente architect el 2026-07-31. Revision 2 (2026-07-31) tras el gate de QA
> (docs/QA-GATE.md): resuelve los 7 bloqueantes y los 3 huecos de cobertura reportados. No cambia
> ninguna decision ya cerrada con el usuario (Elasticsearch/OpenSearch, Node+Ink+TypeScript, Vitest,
> los tres filtros de la iteracion). Fuente de verdad para qa y node-dev.

## Iteration goal

Construir desde cero una TUI en Node + Ink + TypeScript con tres zonas (indices, filtros, resultados
paginados con detalle), con toda la logica de negocio en funciones/reducers puros y el acceso a
Elasticsearch aislado tras una interfaz inyectable, de modo que QA pueda escribir e2e deterministas
sin red ni reloj real.

Versiones verificadas en el registro npm (node local v22.20.0): ink@7.1.1 (ESM puro, requiere
Node >=22 y React >=19.2), ink-testing-library@4.0.0, react@19.2.8, @elastic/elasticsearch@9.4.3
(CJS, Node >=20), vitest@4.1.10, typescript@7.0.2 (rama nativa "tsgo" - ver riesgo 1), tsup@8.5.1,
tsx@4.23.1, eslint@10.8.0 + typescript-eslint@8.65.0.

---

## Decisiones clave

1. Runner de tests: Vitest, no node:test. Transform TSX/JSX nativo sin loader adicional (critico
   porque Ink v7 es ESM puro y no admite CJS), mocking integrado (vi.fn, vi.useFakeTimers)
   necesario para inyectar EsClient falsos y controlar el reloj sin tocar Date.now() global, y
   compatibilidad probada con ink-testing-library. node:test obligaria a montar un loader TS/JSX
   manual y no trae spies/mocks de fabrica.

2. Arquitectura en 4 capas, todas puras salvo la ultima:
   - Dominio/ES: tipos + EsClient (interfaz) + RealEsClient + InMemoryEsClient (doble de test).
   - Funciones puras de UI-logic: computeLayout, computePagination, buildSearchParams,
     summarizeHit, truncateLines - cero React, cero I/O, 100% unit-testables.
   - Config puro: loadConfig, buildEsAuthOptions, buildEsClientOptions (ver T5) - traducen
     AppConfig a las opciones que necesita @elastic/elasticsearch, sin tocar red ni construir el
     Client real, para que la prioridad de auth y el uso de requestTimeoutMs sean testeables sin red.
   - Estado: appReducer (puro) + handleKey (puro: recibe state, input y key; devuelve una AppAction
     o el string 'QUIT' o null). Toda la interpretacion de teclado vive en una unica funcion pura,
     no en cada componente. Es la decision de diseno mas importante de la iteracion: los paneles de
     Ink quedan puramente presentacionales (reciben un slice de estado + isFocused y solo renderizan;
     sin useInput propio, sin dispatch). Asi los tests de paneles no necesitan simular teclas en
     absoluto, y handleKey/appReducer se testean con objetos planos sin montar Ink. Solo los tests
     de App (integracion) usan ink-testing-library + stdin.write.
   - Glue no testeable (minima, a proposito, y asi queda explicito para que QA no la reclame como
     hueco de cobertura): src/index.tsx lee process.env, process.stdout.columns/rows y se suscribe
     al evento resize de process.stdout para recalcular computeLayout y volver a renderizar;
     construye el Client real de @elastic/elasticsearch con las opciones que produce
     buildEsClientOptions (pura, si testeada) y monta App. Es la unica capa que toca globals no
     inyectados (reloj de sistema, red, tamano real de terminal); se mantiene deliberadamente sin
     logica de negocio propia, y por eso no lleva criterios de aceptacion sobre el evento resize en
     si (ver T17).

3. EsClient no incluye ping() ni sort en SearchParams: no los pide ningun requisito y seria
   complejidad especulativa. Los errores de conexion se detectan porque listIndices()/search()
   rechazan con EsConnectionError.

4. Reloj inyectable: InMemoryEsClient recibe now: () => Date en el constructor (nunca llama a
   Date.now() directamente), para resolver date-math ("now-15m") de forma deterministica.

5. Tamano de terminal inyectable: App recibe terminalSize: { columns; rows } como prop
   obligatoria (sin default interno); quien lee process.stdout es solo src/index.tsx.

### Contrato EsClient (forma exacta)

```ts
interface IndexInfo {
  name: string;
  docsCount: number;
  health: 'green' | 'yellow' | 'red' | 'unknown';
}

interface SearchParams {
  index: string;
  queryText?: string;                                        // simple_query_string
  dateRange?: { field: string; from?: string; to?: string }; // ISO-8601 o date-math ES ("now-15m")
  termFilters?: Array<{ field: string; value: string }>;      // AND
  from: number;   // offset paginacion
  size: number;   // tamano de pagina
}

interface EsHit {
  id: string;
  index: string;
  score: number | null;
  source: Record<string, unknown>;
}

interface SearchResult {
  hits: EsHit[];
  total: number;
}

interface EsClient {
  listIndices(): Promise<IndexInfo[]>;
  search(params: SearchParams): Promise<SearchResult>;
}

class EsConnectionError extends Error {}   // ECONNREFUSED/timeout/no-living-connections
class EsQueryError extends Error {}        // cualquier otro error (4xx, parse, etc.)
```

RealEsClient (T4) no conoce credenciales: recibe un Client ya construido. La resolucion de
esApiKey/esUsername/esPassword y de requestTimeoutMs ocurre antes, en las funciones puras
buildEsAuthOptions/buildEsClientOptions de T5, consumidas por src/index.tsx (T17) al construir
ese Client. Esto es lo que corrige el bloqueante B1 del gate de QA: la decision de prioridad de auth
pasa a vivir en una funcion pura testeable, no en un metodo de RealEsClient que nunca ve esos campos.

### Configuracion (AppConfig)

Precedencia: env > fichero esconsole.config.json (cwd, opcional) > defaults.

| Campo | Env var | Default |
|---|---|---|
| esUrl | ESCONSOLE_ES_URL | http://localhost:9200 |
| esUsername | ESCONSOLE_ES_USERNAME | undefined |
| esPassword | ESCONSOLE_ES_PASSWORD | undefined |
| esApiKey | ESCONSOLE_ES_API_KEY | undefined |
| pageSize | ESCONSOLE_PAGE_SIZE | 20 |
| requestTimeoutMs | ESCONSOLE_REQUEST_TIMEOUT_MS | 5000 |
| defaultDateField | ESCONSOLE_DEFAULT_DATE_FIELD | @timestamp |

loadConfig(env, fileContents?) es pura; lanza ConfigError si el JSON es invalido o pageSize no es
entero positivo. loadConfig no valida el formato de esUrl: cualquier string se acepta tal cual
(la validacion de conectividad ocurre, si acaso, al usarla de verdad, fuera de esta funcion pura).

Si esApiKey esta presente tiene prioridad sobre esUsername/esPassword; esta prioridad y el uso de
requestTimeoutMs quedan implementados y testeados por buildEsAuthOptions/buildEsClientOptions
(ver T5) - no por loadConfig ni por RealEsClient.

### Layout (computeLayout)

```ts
computeLayout(width: number, height: number): {
  topRowHeight: number;   // filas del bloque superior (incluye bordes)
  resultsHeight: number;  // filas del bloque inferior
  filtersWidth: number;   // columnas panel filtros (superior izq.)
  indicesWidth: number;   // columnas panel indices (superior der.)
}
```

Reglas (corregidas tras B2 del gate de QA - se anade un clamp inferior a resultsHeight):
topRowHeight = max(6, round(height*0.25)); resultsHeight = max(1, height - topRowHeight);
filtersWidth = floor(width/2); indicesWidth = width - filtersWidth.

Ejemplos exactos para test: (80,24) da topRowHeight:6, resultsHeight:18, filtersWidth:40, indicesWidth:40;
(120,40) da 10,30,60,60; (80,10) da 6,4,40,40; y el caso limite que motivo la correccion:
(20,4) da topRowHeight:6, resultsHeight:1, filtersWidth:10, indicesWidth:10 - con la formula sin
clamp esto daria resultsHeight:-2; con el clamp da exactamente 1, no solo mayor que 0. No se admite
width menor que 2 ni height menor que 1 (fuera de alcance: no hay criterio para terminales de ese
tamano porque no son un caso de uso real).

### Paginacion (computePagination)

```ts
computePagination(total: number, pageSize: number, requestedPage: number): {
  page: number; totalPages: number; from: number; size: number;
}
```

totalPages = total===0 ? 1 : ceil(total/pageSize); page se clampa a [0, totalPages-1].
Ejemplos: (45,20,0) da page:0, totalPages:3, from:0, size:20; (45,20,5) da page:2, from:40, size:20;
(0,20,0) da page:0, totalPages:1, from:0, size:20. pageSize menor o igual a 0 lanza RangeError.

### Mapa de teclas (referencia unica para node-dev y QA)

Notacion de la columna "Secuencia": literal de cadena de JavaScript, tal como debe pasarse a
stdin.write en los tests de ink-testing-library (texto plano, sin bytes de control incrustados en
este documento). Reescrita en esta revision porque la version anterior, basada en bytes crudos,
perdio los caracteres de control al guardarse (celdas vacias o corruptas para Ctrl+C, Esc,
flechas, PageUp/PageDown y Backspace).

| Accion | Tecla | Secuencia |
|---|---|---|
| Panel siguiente | Tab | '\t' |
| Panel anterior | Shift+Tab | '\u001B[Z' |
| Salir | Ctrl+C | '\u0003' |
| Mover seleccion arriba/abajo (panel indices o panel resultados, segun cual este enfocado) | flecha arriba / flecha abajo | '\u001B[A' / '\u001B[B' |
| Pagina siguiente/anterior (solo panel resultados) | PageDown / PageUp | '\u001B[6~' / '\u001B[5~' |
| Confirmar / entrar en detalle / empezar edicion / commit edicion | Enter | '\r' |
| Cancelar edicion / volver del detalle | Esc | '\u001B' |
| Reintentar tras error | tecla "r" | 'r' |
| Borrar ultimo filtro campo=valor (fila term, sin editar) | Backspace | '\u007F' |

La tecla "q" no se usa para salir (colisionaria con escribir "q" en el filtro de texto); solo Ctrl+C
sale, en cualquier momento salvo que se documente lo contrario.

### Estado global (forma, no implementacion)

```ts
type Panel = 'indices' | 'filters' | 'results' | 'detail';
type Status = 'idle' | 'loading' | 'error' | 'success';

interface FiltersState {
  queryText: string;
  dateRange: { from: string; to: string };     // '' = sin limite
  termFilters: Array<{ field: string; value: string }>;
  editingField: 'query' | 'dateFrom' | 'dateTo' | 'termAdd' | null;
  draft: string;
  focusedRow: 0 | 1 | 2;
  validationError: string | null;
}
interface IndicesState { items: IndexInfo[]; selectedIndex: number; status: Status; error: string | null }
interface ResultsState {
  hits: EsHit[]; total: number; page: number; selectedIndex: number; status: Status; error: string | null;
  pageSize: number; // fijado una unica vez al construir el estado inicial (createInitialState, T9);
                     // ninguna accion del reducer lo modifica durante la sesion
}
interface AppState {
  focusedPanel: Panel; selectedIndexName: string | null;
  indices: IndicesState; filters: FiltersState; results: ResultsState;
  selectedDetailHit: EsHit | null;
}
```

pageSize (bloqueante B3 del gate) vive en results.pageSize, no en un campo de configuracion aparte
en AppState: asi el reducer sigue siendo puro (state, action) => state sin necesitar acceso a
AppConfig, y ResultsPanel (T13) lo lee directamente de state.results.pageSize en vez de recibirlo
como prop independiente.

handleKey(state, input, key) centraliza toda la interpretacion (incluye la regla: si
filters.editingField no es null, ignora Tab/flechas/PageUp/Down globales y solo procesa
texto/backspace/Enter/Esc), devolviendo una AppAction, el string 'QUIT', o null.

---

## Preguntas abiertas / riesgos

1. typescript@7.0.2 en el registro es la variante nativa ("tsgo") - puede no ser 100% compatible
   aun con typescript-eslint/tsup. Riesgo bajo pero real. Decision propuesta (no bloqueante): en la
   Tarea 1, si tsc --noEmit o el lint fallan por incompatibilidad, fijar typescript a la ultima 5.x
   estable. Es un ajuste de la propia T1, no requiere confirmacion previa del usuario.
2. Campo de fecha del filtro de rango temporal fijo por config (defaultDateField, no editable por
   el usuario en esta iteracion) - decision de alcance del arquitecto. Si se quiere editable, iteracion futura.
3. Ninguna de las dos bloquea el arranque del trabajo.

---

## Estructura de carpetas propuesta

```
esconsole/
  package.json  tsconfig.json  vitest.config.ts  eslint.config.js  .gitignore
  README.md
  src/
    index.tsx                     # entry point (T17)
    es/
      types.ts  errors.ts          # EsClient, IndexInfo, SearchParams, SearchResult, EsHit
      InMemoryEsClient.ts
      RealEsClient.ts
    config/
      AppConfig.ts  loadConfig.ts  buildEsClientOptions.ts   # incluye buildEsAuthOptions
    layout/
      computeLayout.ts
    domain/
      computePagination.ts  buildSearchParams.ts  summarizeHit.ts  truncateLines.ts
    state/
      appState.ts  appReducer.ts
    input/
      handleKey.ts
    components/
      App.tsx  IndicesPanel.tsx  FiltersPanel.tsx  ResultsPanel.tsx  DetailView.tsx
    (cada modulo con su *.test.ts / *.test.tsx co-localizado)
```

---

## Lista de tareas

### T1 - Bootstrap del proyecto

Descripcion: package.json ("type":"module", engines.node ">=22", bin.esconsole -> dist/index.js),
tsconfig.json (module: ESNext, moduleResolution: Bundler, jsx: react-jsx, strict: true),
vitest.config.ts (environment: node, include: src/**/*.test.{ts,tsx}), eslint.config.js (flat config,
typescript-eslint + eslint-plugin-react + eslint-plugin-react-hooks), scripts dev (tsx watch),
build (tsup), start, test, test:watch, lint, typecheck. Crear estructura de carpetas vacia con
.gitkeep y .gitignore (node_modules, dist).

Criterios de aceptacion:
- npm install termina con exit code 0.
- npm run typecheck exit code 0.
- npm run lint exit code 0.
- npm run test exit code 0 y reporta al menos 1 test en verde: un test smoke que renderiza
  <Text>hola</Text> de Ink con ink-testing-library y comprueba que lastFrame() contiene "hola"
  (valida toda la cadena ESM+JSX+Vitest+Ink de una vez).
- npm run build exit code 0 y genera dist/index.js cuya primera linea es "#!/usr/bin/env node"
  (comprobable con head -n1 dist/index.js).
- package.json contiene "type": "module" y "engines": {"node": ">=22"}.

Dependencias: ninguna. Ficheros: raiz del proyecto. Tamano: M.

### T2 - Dominio: tipos y EsClient

Descripcion: src/es/types.ts con IndexInfo, SearchParams, EsHit, SearchResult, EsClient.
src/es/errors.ts con EsConnectionError, EsQueryError (extienden Error).

Criterios de aceptacion:
- npm run typecheck pasa incluyendo un fichero de test que declara un objeto literal que implementa
  EsClient con metodos dummy (falla en compilacion si la interfaz cambia de forma incompatible).
- Test unitario: new EsConnectionError('x') instanceof Error es true y .message es 'x'; mismo para
  EsQueryError.

Dependencias: T1. Ficheros: src/es/types.ts, src/es/errors.ts, src/es/errors.test.ts. Tamano: S.

### T3 - InMemoryEsClient (doble de test)

Descripcion: implementacion de EsClient en memoria, constructor recibe
{ indices: Record con docsCount/health por indice, documents: Record con arrays de documentos por
indice, now: funcion que devuelve Date, failConnection opcional boolean }.
listIndices devuelve las claves de indices ordenadas alfabeticamente. search filtra
documents[index] por: queryText (substring case-insensitive sobre JSON.stringify(doc)), dateRange
(parseando now-Nm/h/d via now() inyectado, o ISO), termFilters (igualdad exacta, AND). Pagina con
from/size. Si failConnection, ambos metodos rechazan con EsConnectionError.

Criterios de aceptacion (todos con now devolviendo fijo 2026-07-31T12:00:00Z):
- Dado 3 indices configurados, listIndices() resuelve un array de 3 IndexInfo en orden alfabetico
  con los docsCount/health configurados.
- Dado 5 documentos en "logs" y queryText: "error", search({index:'logs', from:0, size:20}) devuelve
  solo los documentos cuyo JSON contiene "error" (case-insensitive), total igual al numero de
  coincidencias.
- Dado dateRange: {field:'@timestamp', from:'now-15m'}, devuelve solo docs con
  @timestamp mayor o igual que 2026-07-31T11:45:00Z.
- Dado termFilters: [{field:'level',value:'ERROR'},{field:'service',value:'api'}], devuelve solo
  docs que cumplen ambas condiciones (AND).
- Con total=45, from=40, size=20, devuelve exactamente los ultimos 5 documentos y total es 45.
- Query sin coincidencias devuelve hits vacio y total 0 (no lanza error).
- Con failConnection:true, listIndices() y search(...) rechazan ambos con instancia de
  EsConnectionError.

Dependencias: T2. Ficheros: src/es/InMemoryEsClient.ts, .test.ts. Tamano: M.

### T4 - RealEsClient

Descripcion: implementacion sobre @elastic/elasticsearch. Constructor recibe el cliente ya
instanciado (subconjunto con solo cat y search, inyectado - no lo crea internamente) mas
defaultDateField. RealEsClient no recibe ni conoce esApiKey/esUsername/esPassword/requestTimeoutMs:
esos campos se resuelven antes de construir el Client, en las funciones puras de T5
(buildEsAuthOptions/buildEsClientOptions), consumidas por src/index.tsx (T17). listIndices llama a
cat.indices({format:'json'}) y mapea index/docs.count/health. search construye bool.must con
simple_query_string, range y terms desde SearchParams, mapea hits.hits a EsHit[] y hits.total.value
a total. Captura errores del cliente oficial (ConnectionError, TimeoutError,
NoLivingConnectionsError) y los relanza como EsConnectionError; cualquier otro error como
EsQueryError preservando el mensaje.

Criterios de aceptacion:
- Con un cliente mock (vi.fn()) cuyo cat.indices resuelve un fixture JSON con 2 filas, listIndices()
  resuelve exactamente los 2 IndexInfo mapeados (nombres, docsCount numerico, health).
- Con un cliente mock cuyo search resuelve un fixture de respuesta ES (con hits.hits de 3
  documentos y hits.total.value=3), search(params) devuelve hits con 3 EsHit mapeados y total 3.
- Con search rechazando con una instancia real de errors.ConnectionError (importada de
  @elastic/elasticsearch), RealEsClient.search(...) rechaza con instancia de EsConnectionError.
- Con search rechazando con un Error generico ("index_not_found_exception"),
  RealEsClient.search(...) rechaza con instancia de EsQueryError cuyo .message incluye el texto
  original.
- Dado SearchParams con queryText, dateRange y 2 termFilters, el cuerpo pasado al mock search
  contiene un bool.must con exactamente 1 simple_query_string, 1 range y 2 term (verificable
  inspeccionando los argumentos recibidos por el mock).

Dependencias: T2. Ficheros: src/es/RealEsClient.ts, .test.ts, fixtures en src/es/__fixtures__/. Tamano: M.

### T5 - loadConfig, buildEsAuthOptions, buildEsClientOptions

Descripcion: loadConfig(env, fileContents?) puro segun tabla de precedencia arriba. Anadidas tras
el bloqueante B1 del gate de QA dos funciones puras adicionales en el mismo modulo de
configuracion:

```ts
type EsAuthOptions = { apiKey: string } | { username: string; password: string } | {};

function buildEsAuthOptions(
  cfg: Pick<AppConfig, 'esApiKey' | 'esUsername' | 'esPassword'>
): EsAuthOptions;

function buildEsClientOptions(
  cfg: AppConfig
): { node: string; requestTimeout: number; auth?: { apiKey: string } | { username: string; password: string } };
// buildEsClientOptions ANIDA el resultado de buildEsAuthOptions bajo la clave "auth" (nunca en
// spread plano sobre el objeto raiz), y OMITE la clave "auth" por completo (nunca auth: {})
// cuando buildEsAuthOptions devuelve {}. Ver correccion de esta revision mas abajo: la forma
// plana que este plan fijaba antes es incorrecta para @elastic/elasticsearch@9.4.3.
```

**Correccion de esta revision (bug de produccion encontrado al implementar T17)**: una version
anterior de este plan fijaba que buildEsClientOptions devolviera las credenciales en spread
plano (`{ node, requestTimeout, apiKey }` / `{ node, requestTimeout, username, password }`) y
afirmaba que la interseccion de tipos "ya fijaba esa forma plana como unica valida". Esa forma es
incorrecta: `ClientOptions` de `@elastic/elasticsearch@9.4.3` espera la auth anidada bajo la
clave `auth` (`node_modules/@elastic/elasticsearch/lib/client.d.ts:105` ->
`auth?: BasicAuth | ApiKeyAuth | BearerAuth`). Con la forma plana, `new Client({ node, apiKey })`
NO lanza ningun error pero tampoco autentica: la libreria ignora en silencio una propiedad
`apiKey`/`username`/`password` en la raiz de `ClientOptions`, y las peticiones salen sin cabecera
`authorization`. Solo `new Client({ node, auth: { apiKey } })` produce
`authorization: "ApiKey <clave>"`. Por eso `buildEsClientOptions` debe anidar, y por eso el
criterio anterior (que solo comprobaba la FORMA del objeto devuelto, no su EFECTO al pasarlo a la
libreria real) no detecto el problema: ver el nuevo criterio de efecto mas abajo.

buildEsClientOptions es la funcion que src/index.tsx (T17) usara para construir el Client real de
@elastic/elasticsearch (new Client(buildEsClientOptions(config))), de modo que tanto la prioridad
de auth como el uso de requestTimeoutMs queden testeados sin red (resuelve B1 y el hueco de
cobertura de requestTimeoutMs).

Criterios de aceptacion:
- loadConfig({}) devuelve exactamente los defaults documentados.
- loadConfig con ESCONSOLE_ES_URL='http://es:9200' y ESCONSOLE_PAGE_SIZE='50' devuelve
  esUrl:'http://es:9200' y pageSize:50, resto defaults.
- loadConfig({}, contenido de fichero con esUrl:"http://file:9200") devuelve
  esUrl:'http://file:9200'.
- Con fichero y env simultaneos en el mismo campo, gana el env (precedencia comprobada
  explicitamente).
- loadConfig({}, 'no-es-json') lanza ConfigError.
- loadConfig con ESCONSOLE_PAGE_SIZE='-3' lanza ConfigError.
- loadConfig con ESCONSOLE_ES_URL='no-es-una-url' no lanza y devuelve esUrl:'no-es-una-url' tal
  cual (documenta explicitamente que loadConfig no valida formato de URL).
- buildEsAuthOptions con esApiKey:'k', esUsername:'u', esPassword:'p' devuelve solo apiKey:'k'
  (no incluye username/password).
- buildEsAuthOptions con esUsername:'u', esPassword:'p' (sin esApiKey) devuelve
  username:'u', password:'p'.
- buildEsAuthOptions sin ninguno de los tres devuelve un objeto vacio.
- buildEsAuthOptions con solo esUsername:'u' (sin password) devuelve un objeto vacio (auth
  incompleta se descarta, no se envia a medias).
- buildEsClientOptions con esUrl:'http://es:9200', requestTimeoutMs:3000, esApiKey:'k' (resto
  defaults) devuelve un objeto con node igual a 'http://es:9200', requestTimeout igual a 3000 y
  auth ANIDADO igual a {apiKey:'k'} (no como propiedad apiKey directa en la raiz del objeto).
- buildEsClientOptions con esUsername:'u', esPassword:'p' (sin esApiKey, resto defaults) devuelve
  auth anidado igual a {username:'u', password:'p'}.
- buildEsClientOptions sin ninguna credencial configurada (esApiKey, esUsername y esPassword todos
  undefined) devuelve un objeto que NO tiene la clave auth en absoluto (no auth: {}) -
  verificable con 'auth' in resultado === false o Object.hasOwn(resultado, 'auth') === false.
- **Criterio de efecto, no de forma** (anadido en esta revision para corregir el bug de produccion:
  el criterio anterior solo miraba la forma del objeto devuelto y paso en verde con una forma que
  la libreria real ignora en silencio). Construir un Client real de @elastic/elasticsearch con
  new Client(buildEsClientOptions(cfg)) (sin llamar a ningun metodo que abra conexion de red) e
  inspeccionar, via el transporte/conexion que expone el cliente (o serializando la peticion que
  construiria antes de enviarla), la cabecera authorization resultante:
  - con cfg.esApiKey='SECRETO' (resto defaults), la cabecera authorization es exactamente
    'ApiKey SECRETO'.
  - con cfg.esUsername='u', cfg.esPassword='p' (sin esApiKey), la cabecera authorization es
    'Basic ' seguido del base64 de 'u:p'.
  - sin ninguna credencial en cfg, no existe cabecera authorization en absoluto.
  Ninguno de los tres casos requiere red real: el Client se instancia sin conectar.

Dependencias: T1. Ficheros: src/config/AppConfig.ts, loadConfig.ts, buildEsClientOptions.ts, .test.ts. Tamano: M.

### T6 - computeLayout

Descripcion: funcion pura segun formulas de la seccion de decisiones (con el clamp de
resultsHeight anadido tras el bloqueante B2 del gate de QA).

Criterios de aceptacion: los 4 ejemplos numericos exactos de la seccion "Layout" de mas arriba
(80x24, 120x40, 80x10 y el caso limite 20x4 con resultsHeight exactamente 1, no solo mayor que 0).

Dependencias: T1. Ficheros: src/layout/computeLayout.ts, .test.ts. Tamano: S.

### T7 - computePagination

Descripcion: segun especificacion arriba.

Criterios de aceptacion: los 3 ejemplos numericos exactos + pageSize menor o igual a 0 lanza
RangeError + requestedPage negativo se clampa a 0.

Dependencias: T1. Ficheros: src/domain/computePagination.ts, .test.ts. Tamano: S.

### T8 - buildSearchParams, summarizeHit, truncateLines

Descripcion: buildSearchParams(filters, index, pagination, defaultDateField) (mapea FiltersState,
recorta queryText, omite claves vacias); summarizeHit(source, maxWidth) (hasta 2 campos top-level
key=value, truncado a maxWidth con puntos suspensivos); truncateLines(text, maxLines) (anade una
linea "... (+N líneas más)" si excede).

Criterios de aceptacion:
- buildSearchParams con filtros vacios produce solo index, from y size, sin queryText/dateRange/termFilters.
- queryText de solo espacios se omite del resultado.
- dateRange con from:'now-1h', to:'' produce dateRange con field igual a defaultDateField y
  from:'now-1h', sin to.
- 2 termFilters se copian sin modificar, en el mismo orden.
- summarizeHit con 3 campos {a:'x',b:'y',c:'z'} y maxWidth 20 devuelve solo los 2 primeros campos y
  respeta el ancho maximo (con puntos suspensivos si se trunca).
- truncateLines de un texto de 3 lineas con maxLines 2 devuelve las 2 primeras lineas mas una
  tercera linea "... (+1 líneas más)"; con maxLines mayor o igual al numero de lineas devuelve el
  texto intacto.

Dependencias: T1 (T5 para defaultDateField en tipos). Ficheros: src/domain/buildSearchParams.ts,
summarizeHit.ts, truncateLines.ts + tests. Tamano: M.

### T9 - Tipos de estado + appReducer

Descripcion: src/state/appState.ts (tipos AppState, AppAction, y createInitialState(pageSize:
number): AppState, que puebla results.pageSize a partir de la config y dispone el resto de campos
en sus valores por defecto - arrays vacios, status:'idle', focusedPanel:'indices', etc.),
src/state/appReducer.ts (reducer puro; internamente usa computePagination para mantener
results.page siempre valido). results.pageSize es fijo durante toda la sesion: ninguna accion lo
modifica.

Criterios de aceptacion (cada uno un test de reducer, sin Ink):
- createInitialState(20) devuelve un AppState con results.pageSize igual a 20, results.hits vacio,
  results.status 'idle', indices.items vacio, indices.status 'idle', focusedPanel 'indices'.
- FOCUS_NEXT_PANEL cicla indices -> filters -> results -> indices (nunca entra a 'detail' por este
  camino).
- FOCUS_PREV_PANEL cicla en sentido inverso.
- INDICES_LOADING pone indices.status='loading'; INDICES_LOADED(items) pone status='success',
  items y resetea selectedIndex=0; INDICES_ERROR(msg) pone status='error', error=msg.
- INDICES_MOVE(delta) (anadida tras el bloqueante B4 del gate de QA, simetrica a RESULTS_MOVE)
  mueve indices.selectedIndex clampado en [0, indices.items.length-1] sin wrap; con
  indices.items.length igual a 0 deja selectedIndex=0 y no lanza.
- SELECT_INDEX(name) fija selectedIndexName=name, resetea results.page=0 y pone
  results.status='loading'.
- FILTERS_MOVE(delta) mueve focusedRow clampado en [0,2] (sin wrap).
- FILTERS_START_EDIT('query') fija editingField='query', draft=filters.queryText.
- FILTERS_UPDATE_DRAFT('abc') actualiza draft sin tocar el valor comprometido.
- FILTERS_COMMIT_EDIT con editingField='query' copia draft a queryText, limpia editingField y
  draft.
- Transicion dateFrom -> dateTo (reescrita tras el bloqueante B6 del gate de QA, con ejemplos
  concretos de formato valido/invalido, recogiendo tambien la observacion no bloqueante de QA
  sobre "date-math"):
  - FILTERS_START_EDIT('dateFrom') fija editingField='dateFrom', draft=filters.dateRange.from.
  - FILTERS_COMMIT_EDIT con editingField='dateFrom' y draft valido (formato ISO-8601 completo, por
    ejemplo '2026-07-31T00:00:00Z'; date-math now-Nm/now-Nh/now-Nd, por ejemplo 'now-15m'; o cadena
    vacia para "sin limite") copia draft a dateRange.from, pasa automaticamente a
    editingField='dateTo' y fija draft al valor actual de filters.dateRange.to (no al de 'from'
    recien comprometido); la edicion sigue abierta, no se cierra todavia.
  - FILTERS_COMMIT_EDIT con editingField='dateFrom' y draft invalido (por ejemplo 'not-a-date' o
    'now-15' sin unidad) mantiene editingField='dateFrom' y fija validationError con el mensaje
    literal exacto 'formato de fecha invalido (usa ISO-8601 o now-Nm/Nh/Nd)' (fijado en esta
    revision para que T9 y T12 no se contradigan, igual que ya ocurria con el literal de termAdd);
    dateRange.from no se modifica.
  - FILTERS_COMMIT_EDIT con editingField='dateTo' y draft valido (mismas reglas de formato que
    dateFrom) copia draft a dateRange.to, limpia editingField/draft/validationError y cierra la
    edicion (vuelve a editingField=null).
  - FILTERS_COMMIT_EDIT con editingField='dateTo' y draft invalido mantiene editingField='dateTo' y
    fija validationError con el mismo mensaje literal exacto que dateFrom
    ('formato de fecha invalido (usa ISO-8601 o now-Nm/Nh/Nd)'); dateRange.to no se modifica y la
    edicion no se cierra.
- FILTERS_COMMIT_EDIT con editingField='termAdd' y draft='campo=valor' anade
  {field:'campo',value:'valor'} a termFilters y cierra edicion; con draft sin signo igual mantiene
  editingField='termAdd' y fija validationError.
- FILTERS_CANCEL_EDIT limpia editingField, draft y validationError sin modificar los valores ya
  comprometidos.
- FILTERS_REMOVE_LAST_TERM con lista no vacia elimina el ultimo elemento; con lista vacia es
  no-op.
- RESULTS_MOVE(delta) clampa selectedIndex en [0, hits.length-1] sin wrap; con hits.length igual a
  0 deja selectedIndex=0.
- RESULTS_NEXT_PAGE/RESULTS_PREV_PAGE (criterio reescrito tras el bloqueante B3 del gate de QA, y
  ampliado tras la revision posterior a T1-T10 para que quede simetrico con SELECT_INDEX):
  recalculan page con computePagination(results.total, results.pageSize, results.page+1) (o -1
  para PREV_PAGE), actualizan results.page y ponen results.status='loading' (el from/size
  derivados se recalculan en el momento de construir la siguiente peticion via buildSearchParams,
  T8, no se guardan en el estado). Ni results.pageSize ni results.hits/total cambian por estas
  acciones (los hits antiguos se sustituyen solo cuando llegue RESULTS_LOADED).
- RESULTS_LOADING (anadida tras la revision del gate de QA posterior a T1-T10: T16 la necesita y
  no existia) pone results.status='loading'; no modifica hits, total, page, selectedIndex ni
  pageSize. Es la contrapartida exacta de INDICES_LOADING para el panel de resultados.
- RESULTS_LOADED(hits, total) (anadida en la misma revision) pone results.status='success', fija
  results.hits=hits y results.total=total, y **resetea results.selectedIndex=0** (misma regla que
  INDICES_LOADED: cada vez que llega una pagina nueva de resultados la seleccion vuelve al primer
  elemento de esa pagina, nunca conserva el selectedIndex de la pagina/busqueda anterior). No
  modifica results.page ni results.pageSize.
- RESULTS_ERROR(msg) (anadida en la misma revision) pone results.status='error', results.error=msg;
  no modifica hits, total, page, selectedIndex ni pageSize.
- Convivencia entre las acciones que ya dejan results.status='loading' como efecto lateral
  (SELECT_INDEX, RESULTS_NEXT_PAGE, RESULTS_PREV_PAGE) y la accion explicita RESULTS_LOADING:
  las tres primeras representan un evento de usuario que siempre implica lanzar una busqueda
  nueva, y por eso fijan 'loading' ellas mismas como parte de su propia transicion; RESULTS_LOADING
  es la misma transicion de estado expuesta como accion independiente, y la usa unicamente T16
  para (re)iniciar una carga que no viene acompanada de ninguna de esas tres acciones (p. ej. un
  futuro retry de resultados). Nunca coexisten en el mismo ciclo de carga: quien dispara
  SELECT_INDEX/RESULTS_NEXT_PAGE/RESULTS_PREV_PAGE no dispara ademas RESULTS_LOADING para esa
  misma peticion (evitaria una doble transicion redundante, no contradictoria, pero innecesaria).
- RESULTS_OPEN_DETAIL con hit existente en selectedIndex pone focusedPanel='detail' y
  selectedDetailHit al hit; con hits.length igual a 0 es no-op (no cambia focusedPanel).
- RESULTS_CLOSE_DETAIL vuelve focusedPanel='results' y limpia selectedDetailHit.

Dependencias: T2, T7. Ficheros: src/state/appState.ts, appReducer.ts, .test.ts. Tamano: L.

### T10 - handleKey

Descripcion: funcion pura handleKey(state, input, key) que traduce el mapa de teclas a acciones de
T9, respetando la regla de exclusividad de modo edicion, y devuelve una AppAction, el string
'QUIT', o null.

Criterios de aceptacion (construyendo objetos key planos, sin Ink):
- handleKey con key.tab=true devuelve FOCUS_NEXT_PANEL para cualquier focusedPanel EXCEPTO
  'detail'; con key.tab=true y key.shift=true devuelve FOCUS_PREV_PANEL, con la misma excepcion.
  Resolucion explicita de una contradiccion detectada al implementar T10 (esta regla general
  chocaba con la regla especifica de focusedPanel='detail' de mas abajo): prevalece la regla
  especifica de 'detail' - Tab y Shift+Tab devuelven null en ese panel, nunca ciclan el foco. Es
  coherente con T9, donde FOCUS_NEXT_PANEL/FOCUS_PREV_PANEL nunca entran a 'detail': la unica
  forma de entrar es RESULTS_OPEN_DETAIL y la unica de salir es Esc (RESULTS_CLOSE_DETAIL).
- Con focusedPanel='indices': key.upArrow=true da INDICES_MOVE(-1), key.downArrow=true da
  INDICES_MOVE(1), key.return=true da SELECT_INDEX, input='r' con indices.status==='error' da
  INDICES_LOADING (confirmado tras la implementacion de T1-T10: se reutiliza la misma accion que
  dispara la carga inicial; no existe una accion INDICES_RETRY dedicada).
- Con focusedPanel='results': key.pageDown=true da RESULTS_NEXT_PAGE, key.pageUp=true da
  RESULTS_PREV_PAGE, key.return=true da RESULTS_OPEN_DETAIL, key.upArrow=true da RESULTS_MOVE(-1),
  key.downArrow=true da RESULTS_MOVE(1) (este ultimo par anadido tras el bloqueante B5 del gate de
  QA: sin el, arriba/abajo con el panel de resultados enfocado quedaba indefinido pese a que
  RESULTS_MOVE existe en T9 y el mapa de teclas lo anuncia de forma general).
- Con focusedPanel='detail': key.escape=true da RESULTS_CLOSE_DETAIL; cualquier otra tecla,
  incluidos Tab y Shift+Tab, devuelve null (ver la resolucion de la regla general de Tab mas
  arriba: esta es la unica regla que aplica dentro de 'detail').
- Con focusedPanel='filters' y editingField===null: key.upArrow=true da FILTERS_MOVE(-1),
  key.return=true da FILTERS_START_EDIT con el campo correspondiente a focusedRow (0 da 'query', 1
  da 'dateFrom', 2 da 'termAdd'), key.backspace=true en focusedRow===2 da accion de eliminar ultimo
  termino.
- Con editingField distinto de null: Tab/flechas/PageUp/PageDown devuelven null (ignoradas); un
  caracter imprimible (input='a') da FILTERS_UPDATE_DRAFT; key.backspace=true o key.delete=true dan
  FILTERS_UPDATE_DRAFT con el ultimo caracter quitado; key.return=true da commit; key.escape=true
  da cancel.
- key.ctrl=true con input='c' (Ctrl+C) devuelve 'QUIT' en cualquier estado, incluso en modo
  edicion.
- Cualquier combinacion no contemplada devuelve null.

Dependencias: T9. Ficheros: src/input/handleKey.ts, .test.ts. Tamano: M.

### T11 - IndicesPanel (presentacional)

Descripcion: IndicesPanel recibe items (IndexInfo[]), selectedIndex, status, error, isFocused. Sin
useInput, sin callbacks.

Criterios de aceptacion (render con ink-testing-library, sin stdin.write):
- status:'loading' hace que lastFrame() contenga "Cargando índices...".
- status:'error', error:'boom' hace que lastFrame() contenga "Error: boom" y "r para reintentar".
- status:'success', items vacio hace que lastFrame() contenga "No hay índices disponibles".
- status:'success', 3 indices, selectedIndex:1 hace que lastFrame() contenga los 3 nombres y el
  marcador ">" inmediatamente antes del nombre del indice en posicion 1 (y no antes de los otros
  dos).

Dependencias: T9. Ficheros: src/components/IndicesPanel.tsx, .test.tsx. Tamano: S.

### T12 - FiltersPanel (presentacional)

Descripcion: FiltersPanel recibe filters (FiltersState), isFocused. Renderiza las 3 lineas fijas
("Texto:", "Rango:", "Campos:") mas, si editingField no es null, la linea de edicion en curso con
el draft y, si aplica, validationError.

Criterios de aceptacion:
- queryText vacio produce una linea que contiene "Texto: (vacío)"; queryText:'error' produce
  "Texto: error".
- dateRange con from y to vacios produce "Rango: * -> *"; dateRange con from:'now-1h', to:''
  produce "Rango: now-1h -> *".
- termFilters vacio produce "Campos: (ninguno)"; con 2 pares produce "Campos: a=1, b=2".
- focusedRow:0, isFocused:true hace que el marcador ">" preceda a la linea "Texto:" y no a las
  otras dos.
- editingField:'termAdd', draft:'serv' hace que lastFrame() muestre el draft en curso (linea de
  edicion visible).
- validationError:'formato esperado campo=valor' hace que el mensaje aparezca literalmente en
  lastFrame().
- validationError:'formato de fecha invalido (usa ISO-8601 o now-Nm/Nh/Nd)' (el mismo literal
  exacto que fija T9 para dateFrom/dateTo invalidos, anadido en esta revision para que T9 y T12 no
  se contradigan) hace que el mensaje aparezca literalmente en lastFrame(), con el mismo mecanismo
  de render que el mensaje de termAdd.

Dependencias: T9. Ficheros: src/components/FiltersPanel.tsx, .test.tsx. Tamano: M.

### T13 - ResultsPanel (presentacional)

Descripcion: ResultsPanel recibe results (ResultsState), isFocused, maxRows - sin prop pageSize
independiente (corregido tras el bloqueante B3 del gate de QA: el tamano de pagina se lee de
results.pageSize, que ya viaja dentro del propio slice de estado). Usa computePagination (T7) para
la cabecera y summarizeHit (T8) por fila.

Criterios de aceptacion:
- status:'loading' produce "Cargando resultados...".
- status:'error', error:'timeout' produce "Error: timeout" y "r para reintentar".
- status:'success', total:0, hits vacio produce "Sin resultados para estos filtros".
- status:'success', total:45, page:1, pageSize:20, 20 hits produce cabecera exacta
  "Página 2/3 · 45 resultados" (calculada via computePagination(45, 20, 1)).
- Cada fila muestra id + resumen via summarizeHit; la fila en selectedIndex lleva el marcador ">".
- Con hits.length mayor que maxRows, solo se renderizan maxRows filas (no desborda).

Dependencias: T9, T7, T8. Ficheros: src/components/ResultsPanel.tsx, .test.tsx. Tamano: M.

### T14 - DetailView (presentacional)

Descripcion: DetailView recibe hit (EsHit), maxLines. Cabecera "Detalle de <id> (índice: <index>)"
mas JSON.stringify(source, null, 2) truncado con truncateLines (T8).

Criterios de aceptacion:
- Cabecera exacta con id/index dados.
- JSON con pocas lineas se muestra integro.
- JSON con mas lineas que maxLines muestra exactamente maxLines lineas de contenido mas la linea
  "... (+N líneas más)" con N correcto.

Dependencias: T9, T8. Ficheros: src/components/DetailView.tsx, .test.tsx. Tamano: S.

### T15 - App shell: composicion, layout y teclado (sin fetch de datos)

Descripcion: App recibe terminalSize, initialState opcional. Monta useReducer(appReducer,
initialState o createInitialState(20) si no se pasa), un unico useInput que llama a handleKey y
despacha (o llama a useApp().exit() si el resultado es 'QUIT'), calcula computeLayout(terminalSize)
y compone los 4 paneles con Box (columna/fila) segun las proporciones. Sin useEffect de datos
todavia (se anade en T16). El valor 20 de createInitialState(20) es solo el default de
conveniencia que usa App cuando ningun llamador le pasa initialState (util para montar el
componente aislado en tests de esta propia tarea); en produccion el pageSize real nunca sale de
aqui, sino que entra siempre desde AppConfig a traves de T17, que construye explicitamente
initialState = createInitialState(config.pageSize) antes de montar App (ver criterio anadido en
T17 tras la segunda pasada del gate de QA).

Criterios de aceptacion (con ink-testing-library, estado inicial fijado via prop para
determinismo; las secuencias de teclas se escriben en notacion de escape de JavaScript, igual que
en la tabla "Mapa de teclas"):
- Con terminalSize columns:80, rows:24 y estado inicial con 2 indices, 1 filtro con texto y 3
  hits, lastFrame() contiene simultaneamente contenido de IndicesPanel, FiltersPanel y
  ResultsPanel.
- Enviar '\t' (Tab) 3 veces devuelve el foco al panel de partida (ciclo completo), verificable
  observando que panel muestra el marcador ">" tras cada envio parcial (1 y 2 tabs).
- Criterio de salida por Ctrl+C reescrito en esta revision: waitUntilExit NO existe en
  ink-testing-library@4.0.0 (verificado contra los tipos instalados: el Instance que devuelve
  render() expone unicamente rerender, unmount, cleanup, stdout, stderr, stdin, frames y
  lastFrame; waitUntilExit pertenece al render real de ink, no al testing-library, y el criterio
  anterior era inimplementable y rompia typecheck y un test). Sustituido por: con useApp
  mockeado parcialmente (vi.mock('ink') conservando el resto del modulo real) de modo que exit
  sea un spy, enviar '\u0003' (Ctrl+C) por stdin hace que ese spy haya sido llamado exactamente
  una vez. Debe verificarse tambien con filters.editingField distinto de null (modo edicion de
  filtros), donde Ctrl+C tiene que provocar igualmente esa unica llamada a exit.
- Con estado inicial en focusedPanel:'detail' y un hit cargado, lastFrame() muestra el contenido
  de DetailView y no el de ResultsPanel; enviar '\u001B' (Esc) hace que un siguiente render
  muestre de nuevo ResultsPanel.

Dependencias: T6, T9, T10, T11, T12, T13, T14. Ficheros: src/components/App.tsx, .test.tsx. Tamano: M.

### T16 - Efectos de datos en App (carga real via EsClient)

Descripcion: anadir a App (prop nueva esClient: EsClient, defaultDateField: string) los useEffect:
(a) al montar, INDICES_LOADING mas listIndices() que resuelve en INDICES_LOADED o INDICES_ERROR;
(b) cuando cambian selectedIndexName, filtros comprometidos (no en cada tecla, solo tras commit) o
results.page, disparar RESULTS_LOADING mas search(buildSearchParams(...)) que resuelve en
RESULTS_LOADED o RESULTS_ERROR.

Criterios de aceptacion (usando InMemoryEsClient de T3, sin red real):
- Al montar App con un InMemoryEsClient con 2 indices, tras un tick lastFrame() deja de mostrar
  "Cargando índices..." y muestra ambos nombres.
- Seleccionar el primer indice (Enter sobre IndicesPanel enfocado) dispara la carga de resultados:
  lastFrame() pasa por "Cargando resultados..." y luego muestra las filas esperadas.
- Aplicar un filtro de texto que no matchea ningun documento hace que, tras la recarga,
  lastFrame() muestre "Sin resultados para estos filtros".
- Con InMemoryEsClient configurado con failConnection:true, al montar lastFrame() termina
  mostrando "Error:" seguido del mensaje de EsConnectionError en el panel de indices.
- Cambiar de pagina con PageDown vuelve a invocar search con el from recalculado (verificable
  espiando el metodo search del cliente inyectado con vi.fn()/vi.spyOn).

Dependencias: T15, T3, T8. Ficheros: src/components/App.tsx (ampliacion), .test.tsx. Tamano: L.

### T17 - Punto de entrada (src/index.tsx)

Descripcion: shebang "#!/usr/bin/env node"; lee process.env y, si existe, esconsole.config.json
del cwd; llama loadConfig; construye initialState = createInitialState(config.pageSize) (T9);
construye Client de @elastic/elasticsearch con new Client(buildEsClientOptions(config)) (T5) y
RealEsClient; obtiene terminalSize de process.stdout y se suscribe a resize; llama a
render(App) de Ink pasandole ese initialState, el esClient y terminalSize.

La suscripcion al evento resize de process.stdout es glue no testeable a proposito (decision 2):
no lleva criterio de aceptacion automatizado en esta iteracion; queda documentado explicitamente
aqui para que no se lea como un olvido de cobertura.

Criterios de aceptacion (criterios 1 y 2 reescritos tras el bloqueante B7 del gate de QA: ya no
dependen de una conexion de red real ni quedan sin cota de tiempo):
- Con ESCONSOLE_ES_URL apuntando a http://127.0.0.1:1 (puerto reservado que el sistema operativo
  rechaza de forma inmediata, sin round-trip de red real a ningun servicio) y sin fichero de
  config, ejecutar node dist/index.js no debe escribir en stdout/stderr, durante los primeros 1500
  milisegundos (margen ampliado tras la segunda pasada del gate de QA para dar colchon frente a
  los reintentos por defecto del cliente oficial en una CI cargada), ningun stack trace no
  controlado (patron tipo "at algo(archivo:numero:numero)" fuera de un mensaje de error ya
  formateado por la propia app); transcurridos esos 1500 milisegundos, enviarle '\u0003' (Ctrl+C) por stdin debe hacer que el proceso termine con exit code 0 en un maximo
  adicional de 1500 milisegundos. El test acota el tiempo total a 4000 milisegundos, matando el
  proceso con SIGKILL y marcando fallo si excede ese limite (sin dependencia de que exista o no un
  cluster real escuchando en ningun puerto).
- loadConfig con ESCONSOLE_ES_URL='no-es-una-url' no lanza y devuelve esUrl:'no-es-una-url' tal
  cual (este criterio se cubre integramente como test unitario puro en T5; aqui solo se
  referencia para dejar constancia de que "URL invalida" en el arranque no es un problema de
  loadConfig, sino, si acaso, del intento de conexion real - que ya esta cubierto por el criterio
  anterior, acotado en tiempo).
- Test unitario de la funcion de parseo de config-file-desde-disco (extraida como funcion pura
  separada del propio render) verificando que un JSON invalido en esconsole.config.json produce un
  mensaje de error claro por stderr y process.exitCode=1, sin intentar montar Ink.
- Test unitario (sin red, sin proceso real): dado un AppConfig con requestTimeoutMs:3000, el
  objeto que src/index.tsx pasa a new Client(...) (extraido a una funcion auxiliar testeable o
  verificado espiando el constructor Client con vi.spyOn) incluye requestTimeout:3000 - cierra el
  hueco de cobertura de requestTimeoutMs sin necesitar red real, reutilizando buildEsClientOptions
  (T5).
- Test unitario gemelo al anterior (sin red, sin proceso real), anadido en la segunda pasada del
  gate de QA para que ESCONSOLE_PAGE_SIZE no quede sin efecto: dado un AppConfig con pageSize:50
  (obtenido de loadConfig con ESCONSOLE_PAGE_SIZE='50', un valor distinto del default 20 a
  proposito, para que el test falle si alguien deja createInitialState(20) hardcodeado), el
  initialState con el que src/index.tsx llama a render(App) (extraido a una funcion auxiliar
  testeable, o verificado espiando createInitialState/render con vi.spyOn) tiene
  results.pageSize === 50 - cierra el hueco de cobertura de que config.pageSize llegue realmente a
  produccion, reutilizando createInitialState (T9).

Dependencias: T4, T5, T9, T16. Ficheros: src/index.tsx, test de la funcion de lectura de fichero. Tamano: M.

### T18 - README

Descripcion: documentar instalacion, scripts npm, variables de entorno (tabla de T5) y mapa de
teclas.

Criterios de aceptacion: README.md existe y contiene (verificable por grep) las cabeceras
"## Instalacion", "## Configuracion", "## Teclado", y las 7 variables de entorno de la tabla de T5
aparecen literalmente en el texto.

Dependencias: T17. Ficheros: README.md. Tamano: S.

---

## Orden de ejecucion resumido

T1 -> T2 -> {T3, T4, T5, T6, T7} -> T8 -> T9 -> T10 -> {T11, T12, T13, T14} -> T15 -> T16 -> T17 -> T18

Los bloques entre llaves son paralelizables entre si una vez resueltas sus dependencias directas.

---

## Lecciones para la proxima iteracion

Durante esta iteracion se colaron dos defectos del mismo tipo, ambos detectados solo al
implementar (no en el gate de criterios): el criterio de salida de T15 basado en
`waitUntilExit()` (metodo que no existe en `ink-testing-library@4.0.0`) y la forma plana de
`buildEsClientOptions` en T5 (que `@elastic/elasticsearch@9.4.3` ignora en silencio porque
espera `auth` anidado). En ambos casos el criterio de aceptacion escrito era internamente
coherente, especifico y en apariencia testeable - y aun asi paso en verde validando algo
incorrecto.

Causa raiz comun: los dos criterios describian la FORMA de un valor que se entrega a una
dependencia externa (el objeto `Instance` que devuelve `render()` de `ink-testing-library`; el
objeto `ClientOptions` que consume `@elastic/elasticsearch`), sin contrastar esa forma contra el
comportamiento real de la libreria en cuestion. Un test que solo mira la forma pasa igual de
verde cuando la forma es la equivocada, porque nunca ejercita el codigo de terceros que le da
sentido a esa forma.

Recomendacion para la proxima iteracion: cuando un criterio de aceptacion describa la forma de un
objeto que se va a pasar a una API externa (un cliente, un modulo de terceros, cualquier
dependencia no controlada por este proyecto), el criterio debe exigir ademas una comprobacion del
EFECTO observable de esa llamada (una cabecera HTTP resultante, una excepcion real de la
libreria, un metodo real invocado con los argumentos esperados), no solo una asercion sobre la
forma del objeto en abstracto. Idealmente, verificado contra los tipos/comportamiento reales de la
dependencia instalada (como se hizo aqui al citar `client.d.ts:105` y al construir un `Client`
real sin red), no contra una suposicion de como "deberia" funcionar la libreria.
