# Etapa 1: Cuentas y Bitácora. Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que cualquier persona pueda registrarse y tener su Bitácora de lectura propia (biblioteca, avance, puntaje, notas, frases, resumen y meta), con búsqueda de libros con tapa y sinopsis, carga a mano con foto, links, visibilidad por elemento e importación de la Bitácora vieja. Todo publicado gratis en Vercel sobre Neon.

**Architecture:** es una SPA en React + Vite que habla directo con Postgres a través de la **Neon Data API**, con el cliente `@neondatabase/neon-js`. La sesión la maneja **Neon Auth (Managed Better Auth)**, que emite un JWT. La seguridad vive en la base: cada tabla tiene RLS con `auth.user_id()`. Dos funciones serverless de Vercel (`/api/subir-foto`, `/api/vista-previa`) cubren lo que no puede hacer el navegador: firmar subidas a Neon Object Storage y leer las etiquetas Open Graph de un link. Las tapas externas se muestran desde Google Books u Open Library y no se descargan.

**Tech Stack:** React 19, Vite, TypeScript, `@neondatabase/neon-js`, Vitest + Testing Library (jsdom), `@neondatabase/serverless` (migraciones), `jose` (verificar JWT en funciones), `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` (Object Storage), y Vercel (hosting + funciones).

**Spec:** `docs/2026-12-10-red-de-lectores-design.md` (en el Task 1 pasa a `bitacora-lectores/docs/superpowers/specs/`).

## Global Constraints

- Todo en **plan gratis**: Neon Free (1 GB Postgres, 5 GB egress/mes, 5 GB Object Storage, 60k MAU) y Vercel Hobby. No sumar servicios pagos.
- El proyecto de Neon se llama **`bitacora-lectores`** y va en la región **`aws-us-east-2`**, porque Object Storage no está disponible en `sa-east-1`.
- Interfaz en **español rioplatense** (vos, "cargalo", "fijate").
- Estética: reutilizar tokens, colores y tipografías de `Bitácora de lectura.html` (Bricolage Grotesque, Figtree, Literata; paleta verde `#1F5C55` y ocre `#A66E0C`; modo oscuro).
- Visibilidad: valores `'privado' | 'amigos' | 'todos'`, que en la interfaz se muestran como "Solo yo / Amigos / Todos".
- Valores por defecto: `porleer` y `abandonado` → `privado`; `leyendo` y `leido` → `amigos`; frases → `privado`; notas → `privado`.
- La visibilidad de un ejemplar sigue el valor por defecto de su estado mientras `vis_manual = false`. Si el usuario la cambió a mano, queda fija.
- "Todos" = usuarios registrados. El rol `anonymous` **no** recibe ningún permiso en esta etapa.
- Las tapas externas se guardan como URL y **nunca** se descargan ni se copian.
- Fotos subidas: máximo **800 px** en el lado mayor, **WebP calidad 0.8**, y menos de **300 KB** después de comprimir.
- Estados del libro (los mismos valores que la app actual): `porleer | leyendo | leido | abandonado`.
- Sin contadores públicos ni likes en ninguna pantalla.

## Review Focus

1. **El libro no aparece o las APIs fallan** (Google Books devuelve 429, falla la red). Se espera ver "No lo encontramos. Cargalo a mano" con el título ya escrito, nunca una pantalla en blanco. → Test en Task 5.
2. **El mismo libro se agrega dos veces.** Se espera el aviso "Ya está en tu biblioteca" y que se abra el que ya existe, sin duplicar ni mostrar un error técnico. → Test en Task 4.
3. **Falla un guardado** (Neon tarda al despertar, se corta la conexión). Se espera un toast de error, que el formulario siga abierto con lo escrito y que no se pierda nada. → Test en Task 4.
4. **Foto que el navegador no puede leer** (HEIC de iPhone) o enorme. Se espera el aviso "No pudimos leer esa foto. Probá con otra o guardalo sin tapa", y que se pueda guardar el libro igual. → Test en Task 6.
5. **Libro sin tapa, sin páginas o sin autor.** Se espera que se muestre el lomo de color con iniciales, que se oculte la barra de avance y que diga "Autor sin indicar". → Test en Task 4.

---

## Estructura de archivos

```
bitacora-lectores/
  package.json, vite.config.ts, tsconfig.json, vercel.json, .env.example
  index.html                      # carga fuentes, manifest
  public/manifest.webmanifest, public/icon-192.png, public/icon-512.png, public/sw.js
  db/migrate.ts                   # aplica db/migrations/*.sql en orden, registra en schema_migrations
  db/migrations/001_esquema.sql   # tablas, grants, RLS, triggers
  api/subir-foto.ts               # Vercel: JWT → URL firmada PUT a Object Storage
  api/vista-previa.ts             # Vercel: JWT → {titulo, imagen} de un link
  api/_jwt.ts                     # verificarJWT(req): Promise<string /*userId*/>
  src/main.tsx, src/App.tsx       # rutas por hash: #biblioteca #frases #resumen #perfil #importar
  src/estilos.css                 # tokens y componentes portados de la app vieja
  src/lib/cliente.ts              # createClient de neon-js (auth + datos)
  src/lib/tipos.ts                # tipos de dominio compartidos
  src/lib/bitacora.ts             # lógica pura: pct, lomo, filtrar, ordenar, resumen
  src/lib/datos.ts                # acceso a datos (Data API)
  src/lib/busqueda.ts             # Google Books + Open Library → CandidatoLibro[]
  src/lib/fotos.ts                # comprimirFoto, subirFoto
  src/lib/importar.ts             # parsearExport, mapear a filas
  src/componentes/…               # Toast, SelectorVisibilidad, Lomo, Tapa, Estrellas
  src/vistas/…                    # Ingreso, Biblioteca, DetalleLibro, FormLibro, Frases, Resumen, Perfil, Importar
  tests/…                         # unit (jsdom) + tests/rls/*.test.ts (contra rama dev de Neon)
  docs/superpowers/specs|plans/
```

## Tipos compartidos (`src/lib/tipos.ts`)

Lo crea el Task 2. Todas las tareas usan estos nombres:

```ts
export type Visibilidad = 'privado' | 'amigos' | 'todos';
export type Estado = 'porleer' | 'leyendo' | 'leido' | 'abandonado';
export type Fuente = 'google' | 'openlibrary' | 'manual';
export interface Enlace { url: string; titulo?: string; imagen?: string }
export interface Libro { id: string; fuente: Fuente; fuente_id: string | null; isbn: string | null; titulo: string; autor: string; paginas: number | null; tapa_url: string | null; sinopsis: string | null; creado_por: string }
export interface Ejemplar { id: string; usuario_id: string; libro_id: string; libro: Libro; estado: Estado; formato: string; genero: string; paginas: number; pagina_actual: number; inicio: string | null; fin: string | null; motivo: string; puntaje: number; notas: string; notas_vis: Visibilidad; vis: Visibilidad; vis_manual: boolean; enlaces: Enlace[]; creado: string; actualizado: string }
export interface Frase { id: string; usuario_id: string; ejemplar_id: string; texto: string; pagina: number | null; nota: string; enlace: Enlace | null; vis: Visibilidad; creada: string }
export interface Perfil { id: string; nombre: string; foto_url: string | null; bio: string; meta_anual: number; vis_defaults: Record<Estado | 'frases' | 'notas', Visibilidad> }
export interface CandidatoLibro { fuente: Exclude<Fuente, 'manual'>; fuente_id: string; isbn: string | null; titulo: string; autor: string; paginas: number | null; tapa_url: string | null; sinopsis: string | null }
```

---

### Task 1: Proyecto, Neon y esqueleto de la app

**Files:**
- Create: `C:\Users\Maxi\Desktop\APP\LIBRO\bitacora-lectores\` (Vite react-ts), `src/estilos.css`, `index.html`, `public/manifest.webmanifest`, `public/sw.js`, `.env.example`, `.gitignore`, `vercel.json`
- Move: `LIBRO/docs/2026-12-10-red-de-lectores-design.md` → `bitacora-lectores/docs/superpowers/specs/`; `LIBRO/docs/superpowers/plans/*` → `bitacora-lectores/docs/superpowers/plans/`
- Test: `tests/app.test.tsx`

**Interfaces:**
- Produces: `npm run dev`, `npm test` (Vitest jsdom), `npm run db:migrate`. Variables: `VITE_NEON_DATABASE_URL`, `DATABASE_URL`, `DATABASE_URL_DEV`, `VITE_NEON_DATABASE_URL_DEV`, `NEON_STORAGE_ENDPOINT`, `NEON_STORAGE_KEY_ID`, `NEON_STORAGE_SECRET`, `NEON_STORAGE_BUCKET=fotos`, `NEON_AUTH_JWKS_URL`.

- [ ] **Step 1:** Crear el proyecto Neon `bitacora-lectores` en `aws-us-east-2` (conector Neon, `create_project`). Habilitar **Data API con Managed Better Auth** (Console → Data API → Enable). Crear la rama `dev` para tests. Crear el bucket `fotos` con acceso `public_read` y una credencial de Object Storage. Anotar todas las URLs en `.env.local`, que no se commitea.
- [ ] **Step 2:** `git init`, scaffold de Vite `react-ts`, instalar las dependencias del Tech Stack, configurar Vitest con jsdom y mover los docs.
- [ ] **Step 3: Escribir el test que falla**: `tests/app.test.tsx` → `render(<App/>)` sin sesión muestra el heading "Bitácora de lectura" y un botón "Entrar".
- [ ] **Step 4:** `npm test`. Expected: FAIL.
- [ ] **Step 5:** Crear `App.tsx` con un placeholder de ingreso. Portar a `src/estilos.css` los tokens `:root`, el modo oscuro y las clases de `Bitácora de lectura.html` (líneas 13–152). Agregar el manifest PWA (nombre "Bitácora de lectura", `theme_color #1F5C55`, `display standalone`) y un `sw.js` mínimo que cachee el shell.
- [ ] **Step 6:** `npm test`. Expected: PASS. `npm run build` sin errores.
- [ ] **Step 7:** Commit `chore: esqueleto de la app y proyecto Neon`.

### Task 2: Esquema, RLS y visibilidad por defecto

**Files:**
- Create: `db/migrate.ts`, `db/migrations/001_esquema.sql`, `src/lib/tipos.ts`
- Test: `tests/rls/esquema.test.ts` (corre contra la rama `dev` y lo saltea si falta `VITE_NEON_DATABASE_URL_DEV`)

**Interfaces:**
- Produces: tablas `perfiles`, `libros`, `ejemplares`, `frases` con las columnas de los tipos de arriba. Además:
  - `ejemplares`: `unique(usuario_id, libro_id)` y `enlaces jsonb default '[]'`.
  - `frases`: `enlace jsonb null` y `ejemplar_id` con `on delete cascade`.
  - `libros`: índice único parcial `(fuente, fuente_id) where fuente <> 'manual'`.
  - Todo `usuario_id`/`creado_por`/`id` de perfil es `text default auth.user_id()`.
  - Función `public.vis_por_defecto(estado text) returns text`, que lee `perfiles.vis_defaults` del usuario actual y, si falta, devuelve el default global.
  - Trigger `before insert or update of estado on ejemplares`: si `vis_manual = false`, entonces `vis := vis_por_defecto(new.estado)`.
  - Defaults en insert de `frases.vis` y `ejemplares.notas_vis` desde `vis_defaults`.
  - Trigger `actualizado = now()` en update.

- [ ] **Step 1: Escribir los tests que fallan** (dos usuarios de prueba creados con `client.auth.signUp.email` en la rama `dev`, con mails aleatorios):
  - `A crea ejemplar 'porleer' → vis === 'privado'`; `update estado='leyendo' → vis === 'amigos'`.
  - `A pone vis='todos' y vis_manual=true; cambia estado → vis sigue 'todos'`.
  - `B no ve ejemplares privado/amigos de A` (select devuelve 0 filas); `B ve el ejemplar de A con vis='todos'`.
  - `B no ve frases de A con vis='privado' aunque el ejemplar sea 'todos'`; `B ve frase 'todos' solo si el ejemplar también es visible`.
  - `B no puede update/delete nada de A` (0 filas afectadas).
  - `libro manual de A no es visible para B`; `libro 'google' sí`; `B no puede editar un libro 'google'`.
  - `insertar dos veces el mismo (usuario, libro) → error código 23505`.
- [ ] **Step 2:** `npm run test:rls`. Expected: FAIL (no existen las tablas).
- [ ] **Step 3:** Escribir `001_esquema.sql`:
  - Tablas, checks (`puntaje between 0 and 5`, `estado in (…)`, `vis in (…)`) y RLS habilitado en todas.
  - `GRANT select, insert, update, delete … TO authenticated`, sin grants a `anonymous`.
  - Políticas:
    - Dueño: CRUD donde `usuario_id = auth.user_id()`.
    - `ejemplares` select extra: `vis = 'todos'`.
    - `frases` select extra: `vis = 'todos' and exists(ejemplar visible)`.
    - `libros` select: `fuente <> 'manual' or creado_por = auth.user_id()`. Insert: `creado_por = auth.user_id()`. Update y delete: solo `fuente = 'manual' and creado_por = auth.user_id()`.
    - `perfiles` select: cualquier `authenticated`. Update e insert: solo el propio.
  - `migrate.ts` aplica los `.sql` pendientes en una transacción usando `DATABASE_URL` (o `--dev` → `DATABASE_URL_DEV`).
- [ ] **Step 4:** `npm run db:migrate -- --dev && npm run test:rls`. Expected: PASS. Correr también el **Data API advisor** de Neon sobre `dev`: sin advertencias de tablas expuestas.
- [ ] **Step 5:** Commit `feat(db): esquema con RLS y visibilidad por defecto`.

### Task 3: Registro, ingreso y perfil básico

**Files:**
- Create: `src/lib/cliente.ts`, `src/vistas/Ingreso.tsx`, `src/vistas/Perfil.tsx`, `src/componentes/SelectorVisibilidad.tsx`
- Modify: `src/App.tsx`
- Test: `tests/ingreso.test.tsx`, `tests/perfil.test.tsx`

**Interfaces:**
- Consumes: tablas `perfiles` (Task 2).
- Produces:
  - `cliente` (createClient con `BetterAuthReactAdapter`).
  - Hook `useSesion(): { usuario: { id: string; email: string } | null; cargando: boolean }`.
  - `obtenerPerfil(): Promise<Perfil | null>` y `guardarPerfil(p: Partial<Perfil>): Promise<Perfil>` en `src/lib/datos.ts`.
  - `<SelectorVisibilidad valor onCambio etiqueta />`, que muestra "Solo yo / Amigos / Todos".

- [ ] **Step 1: Tests que fallan** (cliente mockeado):
  - Ingreso con mail y contraseña llama a `signIn.email`. Si hay error, muestra "El mail o la contraseña no coinciden".
  - "Crear cuenta" pide nombre, mail y contraseña (mínimo 8).
  - Con sesión y sin perfil, la app lleva a `#perfil` con el texto "Contanos quién sos".
  - El perfil guarda nombre (obligatorio), bio (máximo 160) y los 6 `vis_defaults` con `SelectorVisibilidad`.
  - "Salir" llama a `signOut`.
- [ ] **Step 2:** `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implementar. Ingreso con mail y contraseña, más un botón "Entrar con Google" que se muestra solo si `VITE_GOOGLE_HABILITADO=true` (se activa en el Task 12). La foto de perfil no va en esta tarea: la agrega el Task 6.
- [ ] **Step 4:** `npm test`. Expected: PASS. Verificar a mano en el navegador de vista previa: crear una cuenta en la rama dev, completar el perfil y salir.
- [ ] **Step 5:** Commit `feat: cuentas y perfil`.

### Task 4: Biblioteca y detalle del libro (lo que hace la app de hoy)

**Files:**
- Create: `src/lib/bitacora.ts`, `src/vistas/Biblioteca.tsx`, `src/vistas/DetalleLibro.tsx`, `src/vistas/FormLibro.tsx`, `src/componentes/{Lomo,Tapa,Estrellas,Toast}.tsx`
- Modify: `src/lib/datos.ts`
- Test: `tests/bitacora.test.ts`, `tests/biblioteca.test.tsx`

**Interfaces:**
- Consumes: `Ejemplar`, `Libro` (Task 2), `cliente` (Task 3).
- Produces en `datos.ts`:
  - `listarEjemplares(): Promise<Ejemplar[]>` (select con `libro:libros(*)`).
  - `agregarEjemplar(libroId: string, datos: Partial<Ejemplar>): Promise<Ejemplar>`. Si da error 23505, lanza `new YaEnBiblioteca(ejemplarIdExistente)`.
  - `actualizarEjemplar(id: string, cambios: Partial<Ejemplar>): Promise<Ejemplar>`.
  - `borrarEjemplar(id: string): Promise<void>`.
  - `crearLibroManual(d: {titulo; autor; paginas?; tapa_url?}): Promise<Libro>`.
- Produces en `bitacora.ts` (puro, portado de la app vieja):
  - `pct(e): number`
  - `colorLomo(titulo, autor): number` (hue)
  - `inicialesLomo(titulo): string`
  - `filtrar(lista, filtro, q)`
  - `ordenar(lista, 'recientes' | 'titulo' | 'autor' | 'puntaje')`
- `<Tapa ejemplar grande? />`: muestra `libro.tapa_url` con `loading="lazy"`. Si no hay tapa o falla la carga (`onError`), muestra `<Lomo>`.

- [ ] **Step 1: Tests que fallan:**
  - `pct({paginas:0})===0`, `pct({paginas:200,pagina_actual:50})===25`, nunca más de 100.
  - `inicialesLomo('El nombre del viento')==='NV'`, `inicialesLomo('Yo')==='Y'`.
  - `ordenar(…,'titulo')` usa `localeCompare('es')`.
  - **Review Focus 5:** un ejemplar sin tapa, páginas ni autor muestra el lomo, "Autor sin indicar" y no muestra la barra.
  - Chips con cuentas por estado. Búsqueda por título, autor o género. Vacío: "Tu biblioteca está vacía".
  - Detalle: "Empezar a leer" pone `estado='leyendo'` e `inicio=hoy`. "Lo terminé" pone `leido`, `fin=hoy` y `pagina_actual=paginas`. Las estrellas permiten des-marcar tocando la misma. "Guardar avance" no supera el total de páginas.
  - Eliminar muestra un toast con "Deshacer", que re-inserta el ejemplar y sus frases.
  - **Review Focus 2:** si `agregarEjemplar` lanza `YaEnBiblioteca`, muestra el toast "Ya está en tu biblioteca" y abre ese detalle.
  - **Review Focus 3:** si `actualizarEjemplar` rechaza, muestra el toast "No se pudo guardar el cambio. Probá de nuevo." y el textarea de notas conserva el texto.
  - En el detalle, `SelectorVisibilidad` del libro (al cambiarlo pone `vis_manual=true`) y de las notas.
- [ ] **Step 2:** `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implementar, portando el markup y los textos de `renderBiblioteca` y `renderDetalle` de la app vieja (líneas 335–492). En esta tarea `FormLibro` tiene solo el modo manual (título, autor, estado, formato, género, páginas, fechas, motivo). El buscador llega en el Task 5.
- [ ] **Step 4:** `npm test`. Expected: PASS. Revisar en el navegador de vista previa contra la rama dev.
- [ ] **Step 5:** Commit `feat: biblioteca y detalle`.

### Task 5: Buscar libros con tapa y sinopsis

**Files:**
- Create: `src/lib/busqueda.ts`, `src/vistas/BuscarLibro.tsx`
- Modify: `src/vistas/FormLibro.tsx` (primer paso: buscar; link "Cargalo a mano"), `src/lib/datos.ts`
- Test: `tests/busqueda.test.ts`, `tests/buscarLibro.test.tsx`

**Interfaces:**
- Produces:
  - `buscarLibros(q: string, signal?: AbortSignal): Promise<{ candidatos: CandidatoLibro[]; fallaron: ('google'|'openlibrary')[] }>`.
  - `asegurarLibro(c: CandidatoLibro): Promise<Libro>` en `datos.ts`: hace insert y, si da 23505, select por `(fuente, fuente_id)`.

- [ ] **Step 1: Tests que fallan** (fetch mockeado con respuestas guardadas en `tests/fixtures/`):
  - Google: `GET https://www.googleapis.com/books/v1/volumes?q=<q>&maxResults=10&printType=books` (con `&key=` si existe `VITE_GOOGLE_BOOKS_KEY`). La tapa pasa a `https://` y se le quita `&edge=curl`. El ISBN es el ISBN_13 o, si no hay, el ISBN_10.
  - Open Library: `GET https://openlibrary.org/search.json?q=<q>&limit=10&fields=key,title,author_name,number_of_pages_median,isbn,cover_i`. La tapa es `https://covers.openlibrary.org/b/id/<cover_i>-M.jpg`.
  - Merge: primero Google y después Open Library. Se descartan los de OL cuyo ISBN ya vino de Google. Máximo 12.
  - **Review Focus 1:** si Google responde 429 y OL anda, devuelve los de OL con `fallaron:['google']`. Si fallan los dos, `candidatos:[]`. La vista muestra "No lo encontramos. Cargalo a mano" y, al tocarlo, abre el modo manual con el título ya escrito.
  - La búsqueda espera 400 ms desde la última tecla y cancela la anterior con AbortController.
  - Al elegir un candidato se ve la tapa, la sinopsis (recortada a 4 líneas con "Ver más") y "Agregar a mi biblioteca" con selector de estado.
- [ ] **Step 2:** `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `npm test`. Expected: PASS. Probar en vivo: "Rayuela", "Mariana Enriquez", un ISBN y un título inventado.
- [ ] **Step 5:** Commit `feat: búsqueda de libros con tapa`.

### Task 6: Fotos (tapa propia y foto de perfil)

**Files:**
- Create: `api/_jwt.ts`, `api/subir-foto.ts`, `src/lib/fotos.ts`
- Modify: `src/vistas/FormLibro.tsx` (campo "Foto de la tapa"), `src/vistas/Perfil.tsx` (foto)
- Test: `tests/fotos.test.ts`, `tests/api/subir-foto.test.ts`

**Interfaces:**
- Produces:
  - `verificarJWT(req: Request): Promise<string>`: valida contra `NEON_AUTH_JWKS_URL` con `jose.createRemoteJWKSet`, devuelve `sub` y, si no es válido, lanza un error que corresponde a 401.
  - `POST /api/subir-foto` con body `{tipo:'tapa'|'perfil'}` → `{ urlSubida: string; urlPublica: string }`. La key es `<userId>/<tipo>/<uuid>.webp`. La URL firmada vence en 5 minutos y exige `Content-Type: image/webp`.
  - `comprimirFoto(f: File): Promise<Blob>`: usa `createImageBitmap`, lleva a 800 px de lado mayor con canvas, `toBlob('image/webp',0.8)`. Si sigue arriba de 300 KB, reintenta con 0.6 y después 0.4. Si no puede decodificar, lanza `FotoIlegible`.
  - `subirFoto(f: File, tipo): Promise<string /*urlPublica*/>`.

- [ ] **Step 1: Tests que fallan:**
  - La API sin `Authorization` responde 401. Con un JWT válido (JWKS mockeado), responde con un `urlSubida` cuya key empieza con el `sub`. Con `tipo` inválido responde 400.
  - `comprimirFoto`: imagen de 4000×3000 → blob de 800×600 tipo `image/webp`.
  - **Review Focus 4:** si `createImageBitmap` rechaza (HEIC), lanza `FotoIlegible`. La vista muestra "No pudimos leer esa foto. Probá con otra o guardalo sin tapa" y el botón "Guardar libro" sigue habilitado.
- [ ] **Step 2:** `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implementar (S3 client con `endpoint=NEON_STORAGE_ENDPOINT`, `forcePathStyle:true`, `region:'us-east-2'`).
- [ ] **Step 4:** `npm test`. Expected: PASS. Con `vercel dev`, subir una foto real desde el celular o la PC y ver que la tapa se muestra.
- [ ] **Step 5:** Commit `feat: fotos de tapa y perfil`.

### Task 7: Links con vista previa

**Files:**
- Create: `api/vista-previa.ts`, `src/componentes/Enlaces.tsx`
- Modify: `src/vistas/DetalleLibro.tsx`
- Test: `tests/api/vista-previa.test.ts`, `tests/enlaces.test.tsx`

**Interfaces:**
- Produces:
  - `GET /api/vista-previa?url=<u>` (requiere JWT) → `{ titulo?: string; imagen?: string }`. Nunca falla hacia el cliente: si algo sale mal, devuelve `{}`.
  - `obtenerVistaPrevia(url): Promise<Enlace>` en `src/lib/enlaces.ts`.
  - `<Enlaces valor: Enlace[] onCambio />`: pegar un link, ver la tarjeta, quitarlo.

- [ ] **Step 1: Tests que fallan:**
  - Solo acepta `http:` y `https:`, y rechaza hosts que resuelven a IPs privadas o de loopback (10/8, 172.16/12, 192.168/16, 127/8, ::1, 169.254/16) con `{}`.
  - Timeout de 4 s, máximo 512 KB leídos.
  - Toma `og:title` o `<title>` y `og:image`, este último convertido a URL absoluta.
  - En la interfaz, pegar `notaurl` muestra "Ese link no parece válido". Un link sin vista previa se muestra igual, con su dominio.
- [ ] **Step 2:** `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implementar. Los enlaces del ejemplar se guardan en `ejemplares.enlaces`.
- [ ] **Step 4:** `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: links con vista previa`.

### Task 8: Frases

**Files:**
- Create: `src/vistas/Frases.tsx`, `src/vistas/FormFrase.tsx`
- Modify: `src/lib/datos.ts`, `src/vistas/DetalleLibro.tsx` (frases del libro)
- Test: `tests/frases.test.tsx`

**Interfaces:**
- Consumes: `Enlaces` (Task 7) para el link de la frase (uno solo), y `SelectorVisibilidad`.
- Produces: `listarFrases(): Promise<(Frase & {ejemplar: Ejemplar})[]>`, `agregarFrase(d): Promise<Frase>`, `actualizarFrase(id, c)`, `borrarFrase(id)`.

- [ ] **Step 1: Tests que fallan:**
  - La frase al azar arriba ("Una de tus frases") con "Mostrar otra", que nunca repite la actual si hay más de una.
  - La búsqueda incluye texto, título, autor y nota.
  - "Copiar" copia `«texto» — Autor, Título`.
  - Una frase nueva nace con `vis` desde `vis_defaults.frases` (verificado en la fila devuelta).
  - Una frase con link muestra la tarjeta del enlace.
  - Borrar muestra un toast con "Deshacer".
  - Estado vacío según haya o no libros (textos de la app vieja, líneas 386–391).
- [ ] **Step 2:** `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implementar, portando `renderFrases` y `citaHTML`.
- [ ] **Step 4:** `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: frases con link y visibilidad`.

### Task 9: Resumen y meta anual

**Files:**
- Create: `src/vistas/Resumen.tsx`
- Modify: `src/lib/bitacora.ts` (`calcularResumen(ejemplares, frases, anio): ResumenDatos`)
- Test: `tests/resumen.test.ts`

**Interfaces:**
- Produces: `calcularResumen` → `{ leidosAnio, paginas, leyendo, frases, promedio: string | '', porMes: number[12], generos: [string, number][] /*top 5*/ }`. La meta se guarda en `perfiles.meta_anual`.

- [ ] **Step 1: Tests que fallan:** reproducir las reglas de `renderResumen` (líneas 403–444).
  - Las páginas cuentan `paginas` si el libro está leído y `pagina_actual` si no.
  - El promedio va con coma (`'4,5'`).
  - Meses según la fecha `fin` del año actual.
  - Meta: textos "Cumpliste tu meta…" y "Te faltan N".
- [ ] **Step 2–4:** FAIL → implementar → PASS.
- [ ] **Step 5:** Commit `feat: resumen y meta`.

### Task 10: Importar la Bitácora vieja

**Files:**
- Modify: artifact de claude.ai `ed77b536-702b-4666-bf4d-d29dd47391f4`: en Resumen, botón "Exportar mi Bitácora" que abre un diálogo con el JSON en un `<textarea readonly>` y "Copiar". Va con `edit_version`, y el archivo local `LIBRO/Bitácora de lectura.html` se actualiza igual.
- Create: `src/lib/importar.ts`, `src/vistas/Importar.tsx`
- Test: `tests/importar.test.ts`

**Interfaces:**
- Formato de export: `{ version: 1, exportado: string /*ISO*/, meta: number, libros: LibroViejo[] }`. `LibroViejo` es la salida de `norm()` de la app vieja (titulo, autor, estado, genero, formato, paginas, paginaActual, inicio, fin, motivo, puntaje, notas, creado, actualizado, frases[{texto, pagina, nota, creada}]).
- Produces:
  - `parsearExport(texto: string): ExportViejo`: lanza `ExportInvalido` con mensaje en castellano.
  - `importar(exp, alProgresar: (n, total) => void): Promise<{ libros: number; frases: number; aMano: number }>`.

- [ ] **Step 1: Tests que fallan:**
  - Si el JSON es inválido o `version !== 1`, muestra "Ese texto no es una exportación de la Bitácora".
  - Para cada libro, busca con `buscarLibros(titulo + ' ' + autor)` y elige el primer candidato cuyo título normalizado (sin acentos ni mayúsculas, sin subtítulo después de ":") coincida exactamente y cuyo autor, si existe, comparta un apellido. Si no hay coincidencia, usa `crearLibroManual`.
  - Todos los ejemplares y frases entran con `vis='privado'` y `vis_manual=true`. `notas_vis='privado'`.
  - Se conservan estado, fechas, puntaje, páginas y avance.
  - Si el libro ya estaba en la biblioteca (`YaEnBiblioteca`), se saltea y se cuenta.
  - Al final: "Se importaron N libros y M frases (K cargados a mano)". La meta va a `perfiles.meta_anual` si era > 0.
- [ ] **Step 2–4:** FAIL → implementar (de a 1 libro por vez, para respetar los límites de la API) → PASS.
- [ ] **Step 5:** Publicar el cambio del artifact viejo y verificar que el JSON exportado de la Bitácora real de Maxi se parsea sin errores.
- [ ] **Step 6:** Commit `feat: importar la Bitácora anterior`.

### Task 11: Navegación, PWA y pulido

**Files:**
- Modify: `src/App.tsx` (barra superior con Biblioteca / Frases / Resumen y avatar → Perfil; en celular, navegación inferior y FAB, como hoy), `public/sw.js`
- Test: `tests/navegacion.test.tsx`

- [ ] **Step 1: Tests que fallan:**
  - Las rutas `#biblioteca`, `#frases`, `#resumen`, `#perfil` e `#importar` funcionan. Una ruta desconocida lleva a Biblioteca.
  - El FAB dice "+ Agregar libro" o "+ Agregar frase" según la vista y se oculta en Resumen.
  - Si no hay libros y no se importó nada, el estado vacío ofrece "Agregar mi primer libro" e "Importar mi Bitácora anterior".
- [ ] **Step 2–4:** FAIL → implementar → PASS.
- [ ] **Step 5:** Auditoría rápida de accesibilidad: foco visible, `aria-current` y diálogos con `<dialog>`. Verificar en el navegador de vista previa en 375 px y en escritorio, en claro y en oscuro.
- [ ] **Step 6:** Commit `feat: navegación y PWA`.

### Task 12: Publicar

**Files:**
- Modify: `vercel.json`, `README.md` (cómo correr, variables, migrar)

- [ ] **Step 1:** `npm run db:migrate -- --main` contra la rama principal de Neon (después, refrescar la caché de esquema de la Data API). Correr el Data API advisor: sin advertencias.
- [ ] **Step 2:** Crear el repo de GitHub `bitacora-lectores` (privado) y hacer push. Crear el proyecto en Vercel conectado al repo y cargar las variables de entorno de producción.
- [ ] **Step 3:** En Neon Auth, agregar el dominio de Vercel a los orígenes permitidos. **Google:** si Neon ofrece credenciales administradas, activarlo y poner `VITE_GOOGLE_HABILITADO=true`. Si pide un cliente OAuth propio, dejarlo apagado y anotar en el README los pasos que tiene que hacer Maxi en Google Cloud.
- [ ] **Step 4: Prueba de humo en producción** (navegador de vista previa): crear una cuenta, completar el perfil, buscar "Rayuela" y agregarla, cargar un libro a mano con foto, guardar una frase con link, ver el Resumen, importar el JSON real, instalar como PWA (Lighthouse "installable") y confirmar que otra cuenta no ve lo privado.
- [ ] **Step 5:** Commit y push `chore: publicación etapa 1`. Pasarle a Maxi la URL.
