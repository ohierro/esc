# esconsole

TUI (interfaz de terminal) para consultar Elasticsearch/OpenSearch, construida con Node.js, Ink
(React para terminal) y TypeScript. Permite explorar índices, aplicar filtros (texto libre, rango
temporal y pares campo=valor) y navegar resultados paginados con vista de detalle, todo desde la
línea de comandos.

## Instalación

Requisitos: Node.js `>=22`.

```bash
npm install
npm run build
npm link   # opcional: expone el binario `esconsole` en el PATH
```

También se puede ejecutar sin instalar globalmente:

```bash
npm run build
node dist/index.js
```

### Scripts npm

| Script | Descripción |
|---|---|
| `npm run dev` | Ejecuta `src/index.tsx` con `tsx`, sin build previo y **sin `watch`** (ver nota abajo). |
| `npm run build` | Compila el proyecto con `tsup` y genera `dist/index.js` (ejecutable, con shebang). |
| `npm start` | Ejecuta `node dist/index.js` (requiere haber hecho `npm run build` antes). |
| `npm test` | Ejecuta la suite de tests con Vitest (`vitest run`). |
| `npm run test:watch` | Ejecuta Vitest en modo watch. |
| `npm run lint` | Analiza el código con ESLint. |
| `npm run typecheck` | Comprueba los tipos con `tsc --noEmit`, sin generar salida. |

## Configuración

La configuración se resuelve con la siguiente precedencia: **variables de entorno** > **fichero
`esconsole.config.json`** (opcional, leído del directorio desde el que se ejecuta `esconsole`) >
**valores por defecto**.

Ejemplo de `esconsole.config.json`:

```json
{
  "esUrl": "http://localhost:9200",
  "pageSize": 20,
  "defaultDateField": "@timestamp"
}
```

### Variables de entorno

| Variable | Descripción | Valor por defecto |
|---|---|---|
| `ESCONSOLE_ES_URL` | URL del nodo de Elasticsearch/OpenSearch. | `http://localhost:9200` |
| `ESCONSOLE_ES_USERNAME` | Usuario para autenticación básica (ignorado si se define `ESCONSOLE_ES_API_KEY`). | *(sin definir)* |
| `ESCONSOLE_ES_PASSWORD` | Contraseña para autenticación básica (debe ir junto a `ESCONSOLE_ES_USERNAME`; una credencial incompleta se descarta). | *(sin definir)* |
| `ESCONSOLE_ES_API_KEY` | API key. Si está presente, tiene prioridad sobre usuario/contraseña. | *(sin definir)* |
| `ESCONSOLE_PAGE_SIZE` | Número de resultados por página (entero positivo). | `20` |
| `ESCONSOLE_REQUEST_TIMEOUT_MS` | Timeout de las peticiones al cliente de Elasticsearch, en milisegundos. | `5000` |
| `ESCONSOLE_DEFAULT_DATE_FIELD` | Campo de fecha usado por el filtro de rango temporal. | `@timestamp` |

Un JSON inválido en `esconsole.config.json` hace que `esconsole` muestre un mensaje de error claro
por `stderr` y termine con código de salida 1, sin llegar a arrancar la interfaz.

## Teclado

La interfaz se divide en 4 paneles: **filtros** e **índices** (arriba), **resultados** (abajo,
paginado) y **detalle** (a pantalla completa, al entrar en un resultado). El foco se mueve entre
paneles con `Tab`/`Shift+Tab`, salvo dentro del panel de detalle (donde solo `Esc` tiene efecto).

| Acción | Tecla | Secuencia |
|---|---|---|
| Panel siguiente | Tab | `'\t'` |
| Panel anterior | Shift+Tab | `'\u001B[Z'` |
| Salir | Ctrl+C | `'\u0003'` |
| Mover selección arriba/abajo (panel índices o panel resultados, según cuál esté enfocado) | flecha arriba / flecha abajo | `'\u001B[A'` / `'\u001B[B'` |
| Página siguiente/anterior (solo panel resultados) | PageDown / PageUp | `'\u001B[6~'` / `'\u001B[5~'` |
| Confirmar / entrar en detalle / empezar edición / commit edición | Enter | `'\r'` |
| Cancelar edición / volver del detalle | Esc | `'\u001B'` |
| Reintentar tras error | tecla "r" | `'r'` |
| Borrar último filtro campo=valor (fila term, sin editar) | Backspace | `'\u007F'` |

La tecla "q" no sale de la aplicación (colisionaría con escribir "q" en el filtro de texto): solo
Ctrl+C sale, en cualquier momento.

> **Nota:** `dev` no usa `tsx watch` a propósito: `tsx watch` registra un listener en `process.stdin`
> que reinicia todo el proceso al recibir cualquier byte (incluidas las flechas), lo que rompe una
> TUI interactiva que necesita leer stdin sin reiniciarse en cada tecla.

## Desarrollo

El proyecto sigue una arquitectura en capas, con toda la lógica de negocio en funciones y
reducers puros (sin I/O, 100% testeables) y el acceso a Elasticsearch aislado tras una interfaz
inyectable (`EsClient`). Ver `docs/PLAN.md` para el detalle de la arquitectura y las tareas de la
iteración.
