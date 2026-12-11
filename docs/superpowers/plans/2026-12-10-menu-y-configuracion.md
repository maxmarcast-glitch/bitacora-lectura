# Menú de cuenta y Configuración — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menú desplegable desde la foto con Configuración y Salir, página de Configuración (Tu perfil + Privacidad) y cuatro arreglos de usabilidad (vacíos sin ruido, un solo botón por acción, campo de foto propio, nombre precompletado).

**Architecture:** SPA React con rutas por hash (`src/lib/ruta.ts`). Se suma la vista `configuracion`; `Perfil.tsx` queda solo para la primera vez ("Contanos quién sos"). El menú es un componente nuevo en la barra de `App.tsx`. El botón flotante deja de vivir en `App.tsx` y lo dibuja cada vista, que sabe si está vacía.

**Tech Stack:** React 19 + Vite + TypeScript, Vitest + Testing Library (jsdom). Sin dependencias nuevas.

**Spec:** `docs/superpowers/specs/2026-12-10-menu-y-configuracion-design.md`

## Global Constraints

- Textos de la interfaz en castellano rioplatense (vos), como el resto de la app.
- Sin cambios de base de datos ni de funciones `api/`. `guardarPerfil(p: Partial<Perfil>)` ya existe y se usa tal cual.
- Sin dependencias nuevas.
- Cada commit termina con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Verificación de cada tarea: `npm test` (toda la suite) y `npm run build` (incluye `tsc -b`) pasan.
- Copia exacta del menú: "Configuración", "Salir". Botón del menú: `aria-label="Tu cuenta"`.
- Copia exacta de Privacidad: título "¿Quién puede ver cada cosa por defecto?" y explicación
  "Solo yo: nadie más lo ve. Amigos: solo la gente que aceptes como amiga (llega con la próxima versión). Todos: cualquier persona con cuenta."
- Aviso al guardar una sección: "Guardado". Botones de foto: "Elegir foto" / "Cambiar foto" / "Subiendo…".

## Review Focus

1. Guardar Privacidad no debe pisar cambios sin guardar de Tu perfil (ni al revés): cada sección manda solo sus campos. → test en Task 1.
2. Abrir `#perfil` con perfil ya hecho lleva a Configuración sin sumar historial (Atrás no rebota). → test en Task 1.
3. El menú abierto se cierra al navegar (cambio de hash). → test en Task 2.
4. Borrar el último libro muestra el vacío sin barra ni botón flotante, y "Deshacer" lo devuelve con todo. → test en Task 3.
5. Mientras sube la foto, "Guardar" de Tu perfil está desactivado. → test en Task 4.

---

### Task 1: Ruta y vista Configuración

**Files:**
- Create: `src/lib/privacidad.ts`, `src/vistas/Configuracion.tsx`
- Modify: `src/lib/ruta.ts`, `src/vistas/Perfil.tsx`, `src/App.tsx`
- Test: `tests/configuracion.test.tsx`, ajustar `tests/navegacion.test.tsx` y `tests/perfil.test.tsx` si dependen de `#perfil`

**Interfaces:**
- Produces: `Vista` incluye `'configuracion'`.
- Produces: `src/lib/privacidad.ts` exporta `VIS_INICIAL: Perfil['vis_defaults']` y `ETIQUETAS_VIS: [keyof Perfil['vis_defaults'], string][]` (movidos de `Perfil.tsx`, mismos valores).
- Produces: `Configuracion({ perfil: Perfil; onGuardado: (p: Perfil) => void })`.

- [ ] **Step 1: Write the failing tests** (`tests/configuracion.test.tsx`, mock de `../src/lib/datos` con `guardarPerfil`)
  - `muestra las secciones Tu perfil y Privacidad`: headings "Tu perfil" y "Privacidad"; la explicación exacta de Global Constraints está en pantalla.
  - `guardar Tu perfil manda solo nombre, bio y foto si cambió`: cambiar nombre a "Ana", Guardar de esa sección → `guardarPerfil` recibe `{ nombre: 'Ana', bio: '' }` (sin `vis_defaults`); aparece "Guardado"; `onGuardado` llamado.
  - `guardar Privacidad manda solo vis_defaults y no pisa el nombre sin guardar`: escribir "Otro" en Nombre sin guardar, cambiar "Leído" a Todos, Guardar de Privacidad → `guardarPerfil` recibe exactamente `{ vis_defaults: {...con leido: 'todos'} }`; el campo Nombre sigue diciendo "Otro".
  - `nombre vacío no se guarda`: alerta "Escribí tu nombre", sin llamada.
  - `si falla avisa`: alerta "No pudimos guardar. Probá de nuevo".
  - En `tests/navegacion.test.tsx`: `#perfil con perfil hecho lleva a Configuración sin sumar historial` → tras montar con `#perfil`, `window.location.hash === '#configuracion'`, heading "Tu perfil" visible, y `history.length` no creció.
  - `sin perfil se ve Contanos quién sos aunque la URL diga #configuracion`.

- [ ] **Step 2: Run to verify they fail** — `npx vitest run tests/configuracion.test.tsx tests/navegacion.test.tsx` → FAIL.

- [ ] **Step 3: Implement**
  - `ruta.ts`: sumar `'configuracion'` a `Vista` y `VISTAS`.
  - `Configuracion.tsx`: dos `<form>` independientes, cada uno con su "Guardar", su error (`role="alert"`) y aviso "Guardado" con `Toast`. Tu perfil: `CampoFoto` tipo `perfil`, Nombre (maxLength 100), Sobre vos (160 con contador). Privacidad: los seis `SelectorVisibilidad` con `ETIQUETAS_VIS` y la explicación. Guardar de Tu perfil desactivado mientras sube la foto.
  - `Perfil.tsx`: importa `VIS_INICIAL`/`ETIQUETAS_VIS` de `privacidad.ts`; queda solo para la primera vez (sin cambios de comportamiento).
  - `App.tsx`: vista `configuracion` → `<Configuracion>` con `onGuardado={setPerfil}` (no navega). Si hay perfil y la ruta es `perfil`, `redirigir('#configuracion')` en un efecto. Sin perfil, la vista es siempre `perfil` (como hoy).

- [ ] **Step 4: Run tests** — `npm test` y `npm run build` → PASS.

- [ ] **Step 5: Commit** — `feat: página de Configuración con Tu perfil y Privacidad`

### Task 2: Menú de cuenta

**Files:**
- Create: `src/componentes/MenuCuenta.tsx`
- Modify: `src/App.tsx`, `src/estilos.css`
- Test: `tests/menu-cuenta.test.tsx`; ajustar tests que buscaban el botón "Salir" suelto o el link "Mi perfil"

**Interfaces:**
- Consumes: ruta `#configuracion` (Task 1).
- Produces: `MenuCuenta({ foto: string | null; nombre: string | undefined; activo: boolean; onSalir: () => void })`. `activo` marca `aria-current` cuando la vista es Configuración. Las iniciales salen de la función `iniciales` que hoy está en `App.tsx` (moverla al componente).

- [ ] **Step 1: Write the failing tests**
  - `el botón Tu cuenta abre un menú con Configuración y Salir`: `getByRole('button', { name: 'Tu cuenta' })` con `aria-haspopup="menu"` y `aria-expanded="false"`; clic → `aria-expanded="true"`, `getAllByRole('menuitem')` textos `['Configuración', 'Salir']`; el primero recibe el foco.
  - `Configuración lleva a #configuracion y cierra el menú`.
  - `Salir llama a onSalir`.
  - `Escape cierra y devuelve el foco al botón`.
  - `clic afuera cierra`.
  - `flechas recorren las opciones`: ArrowDown desde Configuración → foco en Salir; ArrowDown en Salir → vuelve a Configuración; ArrowUp inverso.
  - `se cierra al cambiar el hash` (Review Focus 3): abrir, disparar `hashchange` → no hay `menu`.
  - En App (`tests/navegacion.test.tsx`): no hay botón "Salir" fuera del menú; Salir del menú llama a `cliente.auth.signOut`.
  - Si la foto falla al cargar, se ven las iniciales (mover el test existente del avatar si lo hay).

- [ ] **Step 2: Run to verify they fail.**

- [ ] **Step 3: Implement** — botón con foto o iniciales; lista `role="menu"` con `<a role="menuitem" href="#configuracion">` y `<button role="menuitem">Salir</button>`; manejo de teclado y clic afuera (`pointerdown` en `document`); `App.tsx` reemplaza el link `.me` y el botón "Salir" por `<MenuCuenta>`. Estilos: menú flotante bajo el botón, alineado a la derecha, con los tokens de color existentes.

- [ ] **Step 4: Run tests** — `npm test`, `npm run build` → PASS.

- [ ] **Step 5: Commit** — `feat: menú de cuenta desde la foto con Configuración y Salir`

### Task 3: Vacíos sin ruido y un solo botón por acción

**Files:**
- Modify: `src/App.tsx`, `src/vistas/Biblioteca.tsx`, `src/vistas/Frases.tsx`
- Test: `tests/biblioteca.test.tsx`, `tests/frases.test.tsx`, `tests/navegacion.test.tsx`

**Interfaces:**
- Produces: el botón flotante (`className="btn fab"`, mismos textos "+ Agregar libro" / "+ Agregar frase") lo renderiza cada vista; `App.tsx` ya no lo dibuja. Sigue funcionando el pedido por URL `?agregar=1`.

- [ ] **Step 1: Write the failing tests**
  - Biblioteca vacía: no existen `Buscar libros`, el select `Ordenar` ni los chips de estado; no hay "+ Agregar libro"; sí "Agregar mi primer libro".
  - Biblioteca con un libro: buscador, orden, chips y "+ Agregar libro" visibles; el botón abre el formulario de agregar.
  - Review Focus 4: con un libro, eliminarlo → vacío sin barra ni botón flotante; "Deshacer" → vuelve el libro, la barra y el botón.
  - Frases sin libros: no hay buscador ni "+ Agregar frase".
  - Frases con libros y sin frases: no hay buscador ni "+ Agregar frase"; sí "Agregar una frase".
  - Frases con frases: buscador y "+ Agregar frase" visibles.
  - Mientras carga o si falló la carga: sin botón flotante.

- [ ] **Step 2: Run to verify they fail.**

- [ ] **Step 3: Implement** — mostrar barra y botón flotante solo con lista cargada y no vacía; el botón abre el formulario directamente (estado local), sin pasar por la URL.

- [ ] **Step 4: Run tests** → PASS.

- [ ] **Step 5: Commit** — `fix: vacíos sin controles de más y un solo botón por acción`

### Task 4: Campo de foto con el estilo de la app

**Files:**
- Modify: `src/componentes/CampoFoto.tsx`, `src/estilos.css`
- Test: `tests/fotos-vistas.test.tsx` (y los que suban fotos por etiqueta)

**Interfaces:**
- Consumes/Produces: misma firma de `CampoFoto` (`etiqueta, tipo, url, alt, onSubida, onOcupado`); el `<input type="file">` sigue etiquetado con `etiqueta` (los tests existentes que suben por `getByLabelText(etiqueta)` siguen valiendo), pero visualmente oculto.

- [ ] **Step 1: Write the failing tests**
  - Sin foto: botón "Elegir foto"; con foto: muestra la imagen (`alt`) y botón "Cambiar foto".
  - Clic en el botón abre el selector (espía `click` del input).
  - Durante la subida: botón "Subiendo…" desactivado; al terminar vuelve a "Cambiar foto".
  - Review Focus 5: en Configuración, mientras sube, "Guardar" de Tu perfil está desactivado.
  - Sin foto, tipo `perfil` muestra un círculo vacío; tipo `tapa` un rectángulo de tapa vacío (ambos `aria-hidden`).

- [ ] **Step 2: Run to verify they fail.**

- [ ] **Step 3: Implement** — input oculto con clase visualmente oculta (no `display:none`, para que siga accesible); botón `btn tonal` que llama a `inputRef.current?.click()`. Errores con el mismo `Toast` de hoy.

- [ ] **Step 4: Run tests** → PASS.

- [ ] **Step 5: Commit** — `feat: elegir foto con vista previa y botón propio`

### Task 5: Nombre de la cuenta precompletado

**Files:**
- Modify: `src/lib/cliente.ts`, `src/App.tsx`, `src/vistas/Perfil.tsx`
- Test: `tests/perfil.test.tsx`, `tests/navegacion.test.tsx`

**Interfaces:**
- Produces: `Usuario` suma `nombre: string` (de `user.name`, `''` si no hay). `Perfil` suma la prop opcional `nombreSugerido?: string`.

- [ ] **Step 1: Write the failing tests**
  - `Perfil sin perfil usa el nombre sugerido`: `render(<Perfil perfil={null} nombreSugerido="Ana Pérez" .../>)` → campo Nombre con "Ana Pérez"; se puede cambiar.
  - `con perfil manda el nombre del perfil`, no el sugerido.
  - App: sesión con `nombre: 'Ana Pérez'` y sin perfil → "Contanos quién sos" con Nombre "Ana Pérez".

- [ ] **Step 2: Run to verify they fail.**

- [ ] **Step 3: Implement** — `useSesion` agrega `nombre: user.name ?? ''`; `App.tsx` pasa `nombreSugerido={usuario.nombre}` a `Perfil`.

- [ ] **Step 4: Run tests** → PASS.

- [ ] **Step 5: Commit** — `feat: el nombre de la cuenta ya aparece al completar el perfil`
