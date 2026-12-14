# Grupos de lectura

Estado: **esperando la aprobación de Maxi.** Reemplaza la sección "Clubes de lectura" del diseño del 2026-12-10 y se adelanta a la entrega 3 de Compartir (muro, avisos, WhatsApp).

## Por qué

Maxi quiere leer un mismo libro con amigos: elegirlo entre todos, ver por dónde va cada uno y compartir frases, opiniones, ideas y análisis **solo dentro de ese grupo**, con citas bien hechas.

**No es:** un chat general, un grupo público con desconocidos ni un lugar que copie libros enteros.

## Decidido por Maxi

- La sección se llama **Grupos de lectura**.
- El libro se propone y se vota.
- Cada integrante actualiza su lectura.
- Lo compartido se ve solo en el grupo y pertenece a un libro.
- El fragmento para la cita sale de una **foto de la página** (opción A). También se puede escribir a mano.

## Enfoques considerados

**Forma del grupo**
- Un grupo por libro: simple, pero hay que invitar a todos cada vez.
- **Elegido (propuesta de Claude, sin objeciones de Maxi):** el grupo sigue y suma libros; cada libro tiene su espacio.

**Pasar la foto a texto**
- Servicio pago en la nube: lee mejor, pero cuesta y la foto sale del teléfono.
- **Elegido (decisión de Claude):** lectura en el propio navegador con Tesseract.js en español. Es gratis y la foto no se sube ni se guarda. Con fotos torcidas u oscuras se equivoca más, por eso el texto siempre se revisa antes de compartir.

## Cómo funciona

### Grupo
- Se entra desde **Amigos**, con un bloque "Grupos de lectura". No se agrega un quinto botón a la barra.
- Crear: nombre (obligatorio) y descripción. Quien lo crea es **coordinador**.
- El coordinador invita a amigos suyos de la app. La invitación se acepta o se rechaza; hasta aceptar no se ve nada de adentro.
- Los integrantes no necesitan ser amigos entre sí. Al aceptar se avisa quiénes están y que verán tu nombre, tu foto y tu avance en el libro del grupo.
- Hasta 30 integrantes. Cualquiera puede salir. El coordinador puede sacar a alguien, pasar la coordinación y borrar el grupo, con confirmación. Si se va el coordinador, pasa al integrante más antiguo; si no queda nadie, el grupo se borra.
- Bloqueo: no se puede invitar a alguien con quien hay un bloqueo. Si dos integrantes se bloquean, dejan de ver lo que escribe el otro, sin sacar a nadie del grupo.

### Elegir el libro
- Cada integrante propone un libro de su Biblioteca, con un motivo opcional. Hasta 3 propuestas por persona en cada votación.
- Un voto por persona; se puede cambiar hasta el cierre. Se ven los totales, no quién votó qué.
- Cierra el coordinador. Gana el más votado; si hay empate, elige el coordinador entre los empatados. Sin votos no se puede cerrar.
- Hay un solo libro en lectura por grupo a la vez.

### Leer juntos
- Cada uno toca **Sumarme a la lectura**. Si no tiene el libro, se agrega a su Biblioteca como "Leyendo" y se le piden las páginas de su edición. Si ya lo tiene, se usa ese.
- El avance es **el mismo de la Biblioteca**: se cambia en cualquiera de los dos lados.
- El grupo muestra el porcentaje de cada uno. Se ve aunque el libro esté en "Solo yo", pero solo ahí y solo ese dato: ni el puntaje ni las notas.

### Compartir
- Cuatro tipos: **Frase, Opinión, Idea, Análisis**. Texto y página opcional; la Frase puede llevar un comentario propio.
- Una Frase se puede traer de las que ya están guardadas en la Bitácora. Se manda una copia: la original conserva su privacidad.
- Cada aporte admite respuestas. El autor y el coordinador los pueden borrar; cualquiera puede reportarlos, y el reporte llega a la pantalla de administración que ya existe.
- **Sin adelantos:** un aporte con página queda tapado para quien todavía no llegó. Se compara por porcentaje, porque las ediciones tienen distinta cantidad de páginas. Se puede destapar a mano. Sin página se ve siempre, con el aviso "Puede contar partes del libro" antes de publicarlo.
- Lo tapado no es un secreto: es una ayuda para no arruinarse el final.

### Citas
- Formato: «Texto» — Autor, *Título*, pág. 45. Botón **Copiar cita**.
- La página es la de la edición de quien cita. Si no hay página, se omite.
- No se arman citas académicas (APA y similares): faltan editorial y año confiables.
- **Desde una foto:** sacar o elegir foto, recortar la parte, pasar a texto, revisar y corregir, poner la página. Nunca se publica sin revisar. Si la lectura falla o no hay conexión para bajar el lector la primera vez, queda el campo para escribir.
- Tope de 2.000 caracteres por fragmento.
- La misma opción de foto aparece al guardar una frase en la Bitácora personal.

### Terminar
- El coordinador cierra la lectura. Cada uno puede dejar un puntaje y una línea de cierre, propios del grupo.
- El libro pasa a **Leídos en el grupo** con todo lo compartido, y se abre la próxima votación. Después del cierre se puede leer todo y responder.

### Avisos
- Dentro de la app, en el número de Amigos: invitaciones, votación abierta, libro elegido y respuestas a lo tuyo. No hay mails ni WhatsApp en esta etapa.

## Seguridad y datos
- Tablas propias, sin acceso directo desde el navegador: se lee y escribe por funciones que comprueban que la persona sea integrante **en cada llamada**, como en las charlas. Al salir se pierde el acceso; lo que escribió queda, con su nombre, hasta que lo borre su autor o el coordinador.
- Funciones nuevas con `public.usuario_actual()`, nunca `auth.user_id()`.
- Un libro cargado a mano es privado de quien lo cargó: el grupo guarda una copia de título, autor, páginas y tapa, y cada integrante recibe la suya. Se recuerda qué ejemplar usa cada uno.
- Las cuentas suspendidas no pueden crear, proponer ni compartir.
- Límites: 10 grupos creados por persona; 60 aportes o respuestas por hora.

## Entregas
1. **Grupo completo para leer:** crear, invitar, proponer, votar, avance, compartir con página y sin adelantos, respuestas, copiar cita escribiendo el fragmento, cerrar e historial.
2. **Foto de la página:** en el grupo y en la Bitácora. Arranca probando el lector con fotos reales de libros; si el resultado no sirve, se vuelve a hablar con Maxi antes de construir el resto.

## Queda para después
Grupos abiertos o por link, turnos para elegir, tramos con fechas, encuentros y avisos fuera de la app.
