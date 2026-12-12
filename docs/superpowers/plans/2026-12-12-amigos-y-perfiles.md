# Amigos y perfiles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que dos personas se hagan amigas en la app (pedir y aceptar) y vean lo que cada una les comparte.

**Architecture:** Las tablas de amistades, bloqueos y reportes no se exponen: la app las usa solo por funciones `security definer` de `public`, llamadas por RPC. La RLS de ejemplares, frases, notas y libros consulta funciones del esquema `interno`, que la Data API no publica. La pantalla suma dos vistas (`amigos`, `lector`) y dos secciones en Configuración.

**Tech Stack:** Postgres (Neon) con RLS y Data API, React 19, TypeScript, Vitest. Sin dependencias nuevas.

**Spec:** `docs/superpowers/specs/2026-12-12-amigos-y-perfiles-design.md`

## Global Constraints

- Textos en castellano rioplatense (vos).
- `relacion` es siempre `'ninguna' | 'enviada' | 'recibida' | 'amigo'`.
- Buscar: desde 2 letras, hasta 20 resultados. Hasta 50 solicitudes pendientes por persona. Un rechazo dura 30 días.
- Rechazar, eliminar y bloquear no le avisan a la otra persona, y ninguna respuesta de la base lo delata.
- Nunca se devuelve el mail, `meta_anual` ni `vis_defaults` de otra persona.
- La migración no cambia la visibilidad de datos ya cargados, y la versión publicada hoy tiene que seguir andando con ella.
- Las pruebas de permisos corren solo en la rama dev. Producción se toca recién en la Tarea 6, con el sí de Maxi.
- Commits terminan con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Cancelar un pedido que ya fue rechazado y volver a pedir no salta los 30 días (Tarea 1).
2. Los dos se piden a la vez: quedan amigos, sin error ni fila duplicada (Tarea 1).
3. Buscar `%` o `_` no devuelve a todo el mundo; "jose" encuentra a "José" (Tarea 1).
4. Abrir `#lector?id=` propio, inexistente o de alguien que te bloqueó muestra un mensaje, no una pantalla rota (Tarea 4).
5. Tocar dos veces "Agregar" o "Aceptar" con conexión lenta manda un solo pedido (Tarea 3).

---

### Task 1: Base de datos

**Files:**
- Create: `db/migrations/005_amigos.sql`, `tests/rls/amigos.test.ts`, `tests/rls/ayudas.ts` (mover ahí `nuevoUsuario`, `nuevoLibro`, `nuevoEjemplar`, `crearDb` desde `esquema.test.ts`)

**Interfaces — Produces (RPC, todas `to authenticated`):**
- `buscar_lectores(texto text)`, `ver_lector(otro text)`, `mis_lectores()` → filas `(id text, nombre text, foto_url text, bio text, relacion text, leyendo text[])`. `leyendo` trae los títulos en estado `leyendo` que quien pregunta puede ver. `mis_lectores` trae amigos, recibidas y enviadas.
- `pedir_amistad(otro text)`, `responder_amistad(otro text, aceptar boolean)`, `quitar_amistad(otro text)` → `text` (la relación resultante). `quitar_amistad` cancela un pedido propio o elimina una amistad.
- `bloquear(otro text)`, `desbloquear(otro text)` → `void`; `mis_bloqueados()` → `(id, nombre, foto_url)`
- `reportar(otro text, motivo text, texto text)` → `void`; motivo en `'spam' | 'ofensivo' | 'suplantacion' | 'otro'`, texto hasta 1000
- `mis_reportes_admin()` → `(id uuid, creado timestamptz, motivo text, texto text, de_nombre text, sobre_id text, sobre_nombre text)`; vacío si no sos administrador

**Esquema:**
- `amistades(a, b, pedida_por, estado in ('pendiente','aceptada','rechazada'), visible boolean default true, creada, respondida, primary key (a, b), check (a < b), check (pedida_por in (a, b)))`
- `bloqueos(quien, a_quien, creado, primary key (quien, a_quien), check (quien <> a_quien))`
- `reportes(id, de, sobre, motivo, texto, creado)`, `administradores(usuario_id primary key)`
- Las cuatro con RLS activada, sin políticas y sin permisos para `authenticated` ni `anonymous`.
- Esquema `interno` (`grant usage` a `authenticated`) con `puede_ver(dueno text, vis text) returns boolean` y `libro_compartido(libro uuid) returns boolean`, `security definer`, `stable`, `search_path = ''`.

**Reglas que los nombres no determinan:**
- `puede_ver`: `false` si hay bloqueo en cualquier sentido; `true` si vis es `todos`; con `amigos`, solo si hay amistad aceptada.
- Un rechazo guarda `estado = 'rechazada'` y `respondida = now()`. Quien pidió sigue viendo `enviada` mientras `visible` y no pasaron 30 días; después ve `ninguna`. Cancelar un rechazo solo pone `visible = false`, y volver a pedir antes de los 30 días solo pone `visible = true`.
- Si quien rechazó pide después: con `visible` quedan amigos; sin `visible`, nace un pedido nuevo suyo.
- Pedir a alguien inexistente, a uno mismo o con bloqueo da el mismo error, `no_disponible`. Pasado el tope, `limite`.
- Toda función que cambia una amistad toma `pg_advisory_xact_lock(hashtextextended(a || '|' || b, 0))` antes de leer.
- La búsqueda compara en minúsculas y sin tildes con `translate`, y escapa `%`, `_` y `\`.
- `perfiles_select` pasa a `id = auth.user_id()`.
- `ejemplares_select`, `frases_select` y `notas_select`: dueño, o `interno.puede_ver(usuario_id, vis)`; frases y notas exigen además ver el ejemplar, como hoy. `libros_select` suma `or interno.libro_compartido(id)`: alguien que lo tiene me deja ver su ejemplar, o ya lo tengo yo.

- [ ] **Step 1:** Escribir `tests/rls/amigos.test.ts` con A, B, C (desconocido) y D (bloqueado). Pruebas:
  - `pedir y aceptar: cada uno ve la relación correcta` (A `enviada`, B `recibida`, después los dos `amigo`)
  - `nadie puede aceptar su propio pedido` (A llama `responder_amistad(B, true)`; sigue `enviada`)
  - `pedidos cruzados dejan amigos` (con `Promise.all`; una sola fila)
  - `el amigo ve lo de amigos, el desconocido no` para ejemplar, frase y nota
  - `nadie ve lo privado` para los tres
  - `eliminar corta el acceso para los dos`
  - `rechazar no se delata y cancelar no salta los 30 días`; con `respondida` movida 31 días atrás por SQL, vuelve a llegar
  - `bloquear oculta en los dos sentidos`: buscar, ver_lector, ejemplar `todos` y `pedir_amistad` → `no_disponible`; desbloquear no devuelve la amistad
  - `buscar` con `%`, `_`, una letra → 0 filas; `jose` encuentra `José`; nunca me devuelve a mí
  - `el perfil ajeno no se lee por la tabla` (select de `perfiles` → 0 filas) y `ver_lector` no trae claves de más
  - `un libro manual se ve solo si puedo ver el ejemplar`, y `puedo sumarlo a mi biblioteca`
  - `las tablas internas no se leen ni se escriben`; `anonymous no puede llamar ninguna función`
  - `reportes: solo el administrador los ve`
- [ ] **Step 2:** `npx vitest run tests/rls/amigos.test.ts` → FALLA (función inexistente).
- [ ] **Step 3:** Escribir `005_amigos.sql` y aplicarla con `npm run db:migrate -- --dev`.
- [ ] **Step 4:** `npm run test:rls` → PASA todo, también `esquema.test.ts`.
- [ ] **Step 5:** Commit `feat: amistades, bloqueos y reportes en la base`.

### Task 2: Capa de datos

**Files:** Create `src/lib/lectores.ts`, `tests/lectores.test.ts`. Modify `src/lib/tipos.ts`, `src/lib/datos.ts` (exportar `aEjemplar` y `SELECT_EJEMPLAR`).

**Interfaces — Produces:**
```ts
export type Relacion = 'ninguna' | 'enviada' | 'recibida' | 'amigo'
export interface Lector { id: string; nombre: string; foto_url: string | null; bio: string; relacion: Relacion; leyendo: string[] }
export type MotivoReporte = 'spam' | 'ofensivo' | 'suplantacion' | 'otro'

buscarLectores(texto: string): Promise<Lector[]>   // con menos de 2 letras: [] sin consultar
verLector(id: string): Promise<Lector | null>
misLectores(): Promise<Lector[]>
pedirAmistad(id) / quitarAmistad(id): Promise<Relacion>; responderAmistad(id, aceptar: boolean): Promise<Relacion>
bloquear(id) / desbloquear(id): Promise<void>; misBloqueados(): Promise<Pick<Lector, 'id' | 'nombre' | 'foto_url'>[]>
reportar(id, motivo: MotivoReporte, texto: string): Promise<void>; reportesAdmin(): Promise<Reporte[]>
ejemplaresDe(id: string): Promise<Ejemplar[]>; frasesDe(id: string): Promise<FraseConEjemplar[]>
export const CAMBIO_AMIGOS = 'bitacora:amigos'     // evento de window que sale después de cada cambio de amistad
```

- [ ] **Step 1:** Pruebas con el mock de `tests/datos-frases.test.ts`, sumando `rpc`: nombre y argumentos de cada RPC, que un error se propaga, el evento, y que `listarEjemplares` y `listarFrases` filtran por `usuario_id`.
- [ ] **Step 2:** Correr → FALLA. **Step 3:** Implementar. **Step 4:** `npm test` → PASA. **Step 5:** Commit `feat: datos de lectores y amistades`.

### Task 3: Vista Amigos

**Files:** Create `src/vistas/Amigos.tsx`, `src/componentes/FilaLector.tsx`, `src/componentes/BotonAmistad.tsx`, `src/componentes/Avatar.tsx`, `tests/amigos.test.tsx`. Modify `src/App.tsx`, `src/lib/ruta.ts` (vistas `amigos` y `lector`), `src/estilos.css`, `tests/navegacion.test.tsx`.

**Interfaces — Produces:**
- `Avatar({ nombre, foto }: { nombre: string; foto: string | null })`: foto, o iniciales si falta o falla.
- `BotonAmistad({ lector, onCambio, avisar }: { lector: Lector; onCambio: (r: Relacion) => void; avisar: (mensaje: string, error?: boolean) => void })`: `ninguna` → "Agregar"; `enviada` → "Pedido enviado" y "Cancelar pedido"; `recibida` → "Aceptar" y "Rechazar"; `amigo` → texto "Amigos". Se desactiva mientras espera.
- `hashLector(id: string): string` → `#lector?id=…`

**Textos:** título "Amigos"; "Te quieren agregar"; "Tus amigos"; "Buscar lectores"; vacío "Todavía no tenés amigos acá. Buscá a alguien por su nombre."; sin resultados "No encontramos a nadie con ese nombre."; `limite` → "Tenés muchos pedidos sin responder. Cancelá alguno para mandar otro."; otro error → "No se pudo. Probá de nuevo."

- [ ] **Step 1:** Pruebas: cada estado de `BotonAmistad`; doble clic manda un pedido; aceptar pasa la persona a "Tus amigos"; la búsqueda espera 300 ms y descarta respuestas viejas; vacío y fallo con "Probá de nuevo"; la barra muestra el número y su nombre accesible es "Amigos, 2 pedidos"; el número baja al aceptar; sin pedidos no hay número.
- [ ] **Step 2:** Correr → FALLA. **Step 3:** Implementar. App lee `misLectores()` al entrar, al volver a la pestaña y con `CAMBIO_AMIGOS`; si falla, no muestra número. **Step 4:** `npm test` y `npm run build` → PASAN. **Step 5:** Commit `feat: sección Amigos con pedidos y buscador`.

### Task 4: Perfil de un lector

**Files:** Create `src/vistas/PerfilLector.tsx`, `src/vistas/LibroDeOtro.tsx`, `src/componentes/MenuLector.tsx`, `tests/perfil-lector.test.tsx`. Modify `src/App.tsx`, `src/estilos.css`.

**Interfaces — Consumes:** Tareas 2 y 3; `agregarEjemplar(libro_id, { estado: 'porleer' })` y `YaEnBiblioteca` de `datos.ts`.

**Textos:** "Leyendo ahora", "Libros", "Frases"; "Todavía no compartió nada con vos."; "No encontramos a esta persona."; "Sumar a Por leer" → "Se sumó a tu biblioteca." o "Ese libro ya está en tu biblioteca."; menú "Más opciones": "Eliminar amigo" (solo amigos), "Bloquear", "Reportar". Confirmaciones: "¿Eliminar a {nombre} de tus amigos? Para volver a serlo, hay que pedirlo de nuevo." y "¿Bloquear a {nombre}? Dejan de verse los dos y se termina la amistad."

- [ ] **Step 1:** Pruebas: muestra solo lo que devuelven los datos; el detalle no tiene ningún control para editar; sumar, y sumar uno que ya está; nada compartido; `id` ausente o inexistente; el propio `id` redirige a `#biblioteca`; eliminar y bloquear piden confirmación y cancelar no hace nada; bloquear vuelve a `#amigos`; reportar manda motivo y texto; al aceptar o eliminar se recargan libros y frases; cambiar de `id` no mezcla datos de dos personas.
- [ ] **Step 2:** Correr → FALLA. **Step 3:** Implementar. **Step 4:** `npm test` y `npm run build` → PASAN. **Step 5:** Commit `feat: perfil de otro lector`.

### Task 5: Configuración

**Files:** Create `src/vistas/ConfigAmigos.tsx`, `tests/config-amigos.test.tsx`. Modify `src/vistas/Configuracion.tsx`, `tests/configuracion.test.tsx`.

- [ ] **Step 1:** Pruebas: título "Configuración" en la página; sección "Amigos" con "Eliminar a {nombre}" y confirmación; sin amigos dice "Todavía no tenés amigos."; "Bloqueados" aparece solo si hay alguno y "Desbloquear a {nombre}" lo saca; "Reportes" aparece solo si `reportesAdmin()` trae filas; si una lista falla, perfil y privacidad siguen andando; la explicación queda exactamente "Solo yo: nadie más lo ve. Amigos: solo la gente que aceptes como amiga. Todos: cualquier persona con cuenta."
- [ ] **Step 2:** Correr → FALLA. **Step 3:** Implementar. **Step 4:** `npm test` y `npm run build` → PASAN. **Step 5:** Commit `feat: amigos y bloqueados en Configuración`.

### Task 6: Prueba completa y publicación

- [ ] **Step 1:** En el navegador, contra dev, con dos cuentas de prueba: buscar, pedir, aceptar, ver un libro, sumarlo, eliminar y bloquear. En 375 px y en escritorio, con claro y oscuro.
- [ ] **Step 2:** Revisión final de toda la rama y arreglos.
- [ ] **Step 3:** Pedir el sí de Maxi para publicar.
- [ ] **Step 4:** Migrar producción (`npm run db:migrate -- --main`, 005 y 006), refrescar la caché de la Data API de main (`update_data_api`) y comprobar que la versión publicada sigue andando. Cargar la cuenta de Maxi en `administradores`.
- [ ] **Step 5:** Subir a `red-de-lectores`, desplegar, esperar `READY` y comprobar en la app publicada.
