# Menú de cuenta, Configuración y arreglos de usabilidad

Fecha: 2026-12-10 · Tamaño: cambio mediano (diseño corto) · Base: etapa 1 publicada (rama `red-de-lectores`)

## Para qué

Antes de sumar amigos (etapa 2), dejar la app ordenada con los principios de Norman y las
10 heurísticas de Nielsen. La etapa 2 va a sumar cosas a la pantalla; si ahora hay ruido y
botones repetidos, se multiplican. Lo pidió Maxi: menú desplegable desde la foto de perfil,
con Configuración y Salir; editar el perfil y (más adelante) eliminar amigos van en Configuración.

## Enfoques considerados

- A. Solo el menú y Configuración. Lo más chico, pero deja ruido que la etapa 2 agranda.
- **B. Menú, Configuración y los arreglos 3 a 6 de la revisión (elegido por Maxi).**
- C. B más una ayuda de primera vez. Se descartó por ahora: alcanza con explicar dentro de Privacidad.

## Qué se construye

### 1. Menú de cuenta (decidido por Maxi)
- Tu foto (o tus iniciales) en la barra de arriba es un botón que despliega un menú con
  **Configuración** y **Salir**. Desaparece el botón "Salir" suelto.
- Mi decisión: se abre con clic o Enter/Espacio; se cierra con Escape, clic afuera o al
  elegir; flechas arriba/abajo recorren las opciones; el foco vuelve al botón al cerrar
  (patrón de menú accesible: `aria-haspopup="menu"`, `aria-expanded`, `role="menu"`).
- Mi decisión: Salir no pide confirmación (no se pierde nada).

### 2. Configuración (decidido por Maxi: editar perfil; amigos más adelante)
- Nueva ruta `#configuracion`. `#perfil` sigue funcionando y lleva a Configuración
  (redirección sin sumar historial), para no romper enlaces viejos.
- Una página con secciones, cada una con su propio "Guardar" y aviso "Guardado":
  - **Tu perfil:** foto, nombre, sobre vos.
  - **Privacidad** (mi decisión: sale del perfil): los seis "¿Quién ve cada cosa por
    defecto?", con una línea que explica las opciones: *Solo yo* nadie más lo ve; *Amigos*
    solo la gente que aceptes como amiga (llega con la próxima versión); *Todos* cualquier
    persona con cuenta. Mantiene los mismos valores guardados que hoy.
  - **Amigos** con "eliminar amigo": no se muestra hasta la etapa 2 (no hay amigos todavía).
- La primera vez (sin perfil) sigue apareciendo "Contanos quién sos", igual que hoy, sin
  menú de por medio.
- La ruta actual de foto, recorte y subida no cambia.

### 3. Biblioteca vacía sin ruido (revisión, punto 3)
- Sin libros, no se muestran buscador, orden ni filtros: solo el mensaje de bienvenida
  con sus botones. Aparecen apenas hay un libro.

### 4. Un solo botón por acción (revisión, punto 4)
- El botón flotante (+ Agregar libro / + Agregar frase) no se muestra cuando la pantalla
  ya ofrece esa acción en su mensaje de vacío, ni cuando la acción no se puede hacer
  (Frases sin ningún libro).

### 5. Elegir foto con el estilo de la app (revisión, punto 5)
- `CampoFoto` (perfil y tapa) muestra la foto actual (círculo para perfil, forma de tapa
  para libros) y un botón "Elegir foto" / "Cambiar foto"; el selector nativo queda oculto
  y se activa desde ese botón (sigue accesible por teclado y lector de pantalla).
  Durante la subida, el botón dice "Subiendo…" y queda desactivado.

### 6. Nombre de la cuenta ya escrito (revisión, punto 6)
- En "Contanos quién sos", el nombre viene completado con el que se escribió al crear la
  cuenta (o el de Google). Se puede cambiar.

## Fuera de esto
- Amigos, eliminar amigo, perfiles que otros visitan, borrar la cuenta (etapa 2).
- Ayuda de primera vez (enfoque C).
- Cambios en la base de datos: ninguno.

## Lo que queda al implementador
- Estilos del menú y de la página de Configuración, siguiendo los de la app.
- Nombres internos de componentes y pruebas.

## Cómo se comprueba
- Pruebas automáticas de cada punto (menú con teclado y mouse, redirección de `#perfil`,
  secciones de Configuración guardan por separado, vacíos sin ruido, botón flotante,
  campo de foto, nombre precompletado), suite completa y build.
- Recorrido en la app publicada en computadora y celular.
