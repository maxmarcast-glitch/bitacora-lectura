# Bitácora de lectura → red de lectores: diseño

Fecha: 2026-12-10 · Estado: borrador para aprobar

## 1. Intención y porqué

La Bitácora de lectura hoy es una app personal: una sola persona registra sus libros, su avance, puntajes, notas y frases. La idea es convertirla en **una app de lectores para lectores**.

El objetivo, en palabras de Maxi: **compartir ese libro que te gustó, ayudar a salir del bloqueo lector y estimular la lectura.**

Lo que destraba a alguien no es un algoritmo. Es **otra persona que le cuenta de un libro** con un mensaje o una llamada, o que le comparte un fragmento. La app tiene que facilitar ese gesto humano, no reemplazarlo.

**Para quién:** primero, el grupo de amigos de Maxi. Después, cualquier persona a la que le guste leer. La app es **abierta desde el día uno**: registro libre, sin invitación.

## 2. Objetivos

- Cada persona tiene **cuenta y perfil propio**, con su Bitácora: biblioteca, estados, avance, puntaje, notas y frases. Conserva todo lo que la app hace hoy.
- **Cada uno elige qué comparte**, elemento por elemento.
- **Recomendar un libro a alguien** con un mensaje personal y un fragmento. El otro puede contestar.
- **Compartir frases**, cada una con un link opcional, y que otros las **comenten**.
- **Clubes de lectura**: proponer libros, elegir por votación o rotación, leer por tramos sin spoilers, y compartir preguntas y reflexiones.
- **"Estoy trabado"**: pedir ayuda para salir del bloqueo y recibir recomendaciones con fragmento.
- **Tapas y reseñas automáticas**, mostradas desde servicios externos sin descargarlas, como los afiches de la cartelera de cine.
- **Todo gratis** de operar, al menos mientras sea chica.

## 3. No-objetivos (por ahora)

- App nativa en Play Store o App Store. Se usa desde el navegador y se puede instalar en el celular (PWA).
- Chat general entre usuarios. Las conversaciones siempre giran alrededor de un libro, una frase, una recomendación o un club.
- Llamadas o videollamadas dentro de la app. Se comparten por WhatsApp o con un link, y la app solo abre la puerta.
- Recomendaciones por algoritmo o "gente que leyó esto también leyó".
- Monetización, publicidad o tienda.

## 4. Anti-objetivos (lo que la haría un fracaso aunque funcione)

- **Sobreinformación:** pantallas cargadas, muros infinitos, números por todos lados.
- **Interacción exagerada:** notificaciones constantes, presión de likes, competencia de seguidores.
- **No poder cargar un libro** porque no aparece en la búsqueda.
- **Límites para compartir:** que algo "no entre" en el formato de la app.

Reglas de diseño que salen de esto:

- **No hay contadores públicos** de likes ni de seguidores. Se reacciona con un **"Me llegó"**, que solo ve quien compartió.
- **El muro termina:** muestra lo de los últimos días (sugerido: 14) y cierra con un "Estás al día".
- **Notificaciones solo para:** una recomendación recibida, una respuesta o comentario a algo tuyo, una respuesta a tu "estoy trabado" y novedades de tus clubes (votación abierta o cerrada, nuevo tramo, encuentro, turno de elegir).
- **Estética calma:** se mantiene la de la Bitácora actual, con mucho aire, la tipografía Literata en las frases y la paleta verde y ocre.

## 5. Restricciones

- **Gratis.** Supabase queda descartado porque los 2 proyectos gratuitos de la cuenta ya están ocupados (control-tarjeta y gestion-cultura).
- **Neon, plan Free** (confirmado el 2026-12-08): 100 proyectos (la cuenta usa 2), 1 GB de Postgres por proyecto, 100 CU-horas por mes, 5 GB de egress por mes, Auth para 60k usuarios activos por mes, 5 GB de Object Storage, Data API incluida y Realtime en beta gratis. No se pausa por inactividad: escala a cero y arranca en milisegundos.
- **Vercel, plan Hobby:** gratis para uso no comercial.
- **5 GB de egress por mes en Neon** es el límite más probable de alcanzar. Por eso las tapas se sirven desde Open Library o Google Books (no cuentan para Neon), y las fotos subidas se comprimen a un tamaño chico. Ver sección 9.
- El usuario es una sola persona, no programador, que publica con ayuda de Claude. Todo tiene que poder mantenerse desde acá.
- Español rioplatense en toda la interfaz.

## 6. Enfoques considerados

| Enfoque | A favor | En contra | Decisión |
|---|---|---|---|
| **Neon (Postgres + Auth + Data API + Object Storage) + Vercel** | Gratis y con lugar en la cuenta. No se pausa. La privacidad se aplica en la base con Row Level Security. Las consultas sociales (muro, votos) son naturales en SQL. Conector disponible. | Neon Auth, Data API y Realtime son productos más nuevos que los de Supabase. | **Elegido** |
| Supabase + Vercel | El ecosistema más maduro para esto. | Sin proyectos gratis disponibles. El plan pago sale USD 25/mes, y el gratis pausa por inactividad. | Descartado por costo |
| Firebase + hosting | Se parece a cómo guarda datos la app actual. | Las reglas de privacidad para "amigos" en NoSQL son enredadas y fáciles de equivocar. Cobra por lectura, y un muro lee mucho. Storage exige plan pago. | Descartado |
| Seguir en claude.ai (artifact) | Lo más rápido. | Solo entran personas con cuenta de Claude invitadas, y la app tiene que ser abierta. | Descartado |

## 7. Decisiones tomadas

### Plataforma
- **Neon:** un proyecto nuevo, `bitacora-lectores`. Usa Postgres, Neon Auth (Managed Better Auth) con mail y Google, la Data API para leer y escribir desde el navegador con JWT, Object Storage para las fotos y Realtime para votaciones y comentarios del club.
- **Privacidad en la base:** cada tabla con datos de usuarios lleva **Row Level Security**. La pantalla nunca es la única barrera.
- **Vercel** publica el frontend, y lo que se sube a GitHub se publica solo.
- **PWA**, instalable en el celular.

### Modelo social: mixto (opción C)
- Seguís a quien quieras. Si los dos se siguen, son **amigos**.
- Cada libro de tu biblioteca, cada frase, cada nota y cada puntaje tiene visibilidad **Solo yo / Amigos / Todos**.
- **Valores por defecto:** frases y notas en *Solo yo*. Los libros "Leyendo" y "Leído", con su puntaje, en *Amigos*. "Por leer" y "Abandonado" en *Solo yo*. Se pueden cambiar en los ajustes del perfil.
- **Perfil:** nombre, foto, una línea ("qué me gusta leer"), lo que está leyendo ahora y lo que eligió mostrar. Un perfil sin nada compartido muestra solo nombre y foto.
- Se puede **bloquear** a una persona: deja de ver lo tuyo y no puede recomendarte ni comentarte.
- **Quién puede llegar a vos (decidido por Maxi, opción B):** seguir a alguien no requiere aprobación. **Solo pueden recomendarte libros las personas que vos seguís.** Lo que pusiste en *Todos* (frases, pedidos de "estoy trabado") lo puede comentar o responder cualquier usuario registrado. Lo que está en *Amigos* lo comentan solo tus amigos. Siempre tenés bloquear y reportar.

### Libros: búsqueda y carga
- **Búsqueda:** al agregar un libro escribís el título o el autor. La app consulta **Google Books** (mejor en castellano, trae sinopsis) y **Open Library** (tapas por ISBN, sin clave), y muestra resultados con tapa. Elegís uno y se completan título, autor, páginas, ISBN, tapa y sinopsis.
- **Las tapas no se descargan:** se guarda la URL externa y se muestra desde ahí.
- **Carga a mano, como opción de igual peso:** título, autor y, opcionalmente, **foto de la tapa** desde el celular, que se comprime y va a Object Storage. Un libro cargado a mano se usa en todos lados igual que uno encontrado.
- **Catálogo compartido:** un libro existe una sola vez (por ISBN o por fuente externa) y cada usuario tiene su **ejemplar** en su biblioteca, con estado, avance, puntaje y notas. Así un club, una recomendación y una biblioteca apuntan al mismo libro.
- **Links:** a un libro o a una frase se le puede pegar cualquier link (librería, nota, video, blog). Se muestra con vista previa (título e imagen) cuando se puede obtener.

### Frases
- Lo de hoy (texto, página, comentario propio) más un **link opcional** y la visibilidad.
- Las frases visibles para otros se pueden **comentar**. Esos comentarios arman una charla sobre el fragmento.
- "Me llegó" en cada frase compartida.
- "Copiar" sigue existiendo, y se suma **"Compartir por WhatsApp"**: texto de la frase con libro y autor, más un link a la frase en la app.

### Recomendaciones ("Te lo recomiendo")
- Desde cualquier libro: elegís a **una o varias personas que seguís**, escribís tu mensaje y opcionalmente adjuntás una de tus frases o escribís un fragmento con su página.
- Quien la recibe ve la tapa, la sinopsis, tu mensaje y el fragmento. Puede **"Sumar a Por leer"** con un toque y **contestar**, lo que arma un hilo sobre ese libro entre esas personas.
- Botón **"Compartir por WhatsApp"** para mandarla a alguien que no está en la app. El link abre una vista pública del libro, el mensaje y el fragmento, con invitación a registrarse.

### Muro ("Tus lectores")
- Solo gente que seguís, con lo que te dejaron ver: empezó, terminó y puntuó un libro; compartió una frase; abrió un pedido de "estoy trabado".
- Últimos 14 días, de lo más nuevo a lo más viejo, y termina en "Estás al día".

### Clubes de lectura
- **Crear un club:** nombre, descripción, **abierto** (cualquiera entra) o **por invitación** (link). Quien lo crea es **coordinador** y puede nombrar a otros.
- **Modo de elección, por club:**
  - *Votación:* los integrantes proponen libros con un mensaje de por qué. El coordinador abre la votación con fecha de cierre, cada uno tiene un voto y gana el más votado. Si hay empate, decide el coordinador.
  - *Rotación:* hay un orden de integrantes. Al terminar un libro le toca elegir al siguiente, con un mensaje de por qué. El coordinador puede saltear a alguien.
- **Ritmo por tramos:** el coordinador divide el libro en tramos ("hasta la pág. 120 para el viernes 20"). Cada integrante marca hasta dónde llegó.
- **Charla por tramo, sin spoilers:** cada tramo tiene su espacio de **preguntas y reflexiones**. Los tramos que todavía no alcanzaste aparecen tapados ("Llegá a la pág. 120 para ver esta charla"), y podés destaparlos si querés.
- **Frases al club:** cualquier frase de tu Bitácora de ese libro se manda al club con un toque, ubicada en su tramo según la página.
- **Encuentro opcional:** fecha, hora y lugar o link de videollamada.
- **Cierre:** cada uno puntúa y deja una línea. El libro pasa al **historial del club** con sus frases y reflexiones, y empieza la próxima elección.
- Leer en club actualiza tu Bitácora personal: avance y estado.

### "Estoy trabado"
- Publicás un pedido corto ("Salgo de algo pesado, quiero algo corto que atrape") y elegís quién lo ve: amigos o todos.
- Te responden con un libro, un mensaje y opcionalmente un fragmento, con el mismo formato que una recomendación.
- Podés marcar una respuesta como **"Me lo llevo"**: lo suma a tu "Por leer" y le avisa a quien te lo recomendó.

### Migración de la Bitácora actual
- La Bitácora actual vive en claude.ai (artifact `ed77b536-…`, colección `libros` y `ajustes/meta`).
- Desde esa versión se agrega un botón **"Exportar"** que descarga un JSON. En la app nueva, **"Importar mi Bitácora"** carga libros, frases, notas, puntajes y meta anual en la cuenta nueva, todo con visibilidad *Solo yo*.
- Los libros importados se intentan asociar a Google Books u Open Library por título y autor. Si no hay coincidencia clara, quedan como cargados a mano.

### Etapas (cada una se publica y se usa por sí sola)
1. **Cuentas y Bitácora:** registro e ingreso, perfil básico, Bitácora completa con lo actual (biblioteca, frases, resumen, meta), búsqueda con tapa y sinopsis, carga a mano con foto, links, visibilidad por elemento e importación.
2. **Compartir:** seguir y amigos, perfiles visibles, recomendaciones con hilo, frases compartidas con comentarios y "Me llegó", muro, WhatsApp y vista pública por link, bloquear y notificaciones dentro de la app.
3. **Clubes:** todo lo de la sección de clubes.
4. **Estoy trabado.**

### Precisiones tras la revisión (decisiones de Claude, a confirmar por Maxi)
- **Visibilidad por estado:** mientras no la toques a mano, la visibilidad de un libro sigue el valor por defecto de su estado. Por ejemplo, pasa de *Solo yo* a *Amigos* cuando lo empezás a leer. Si la cambiaste a mano, queda fija. El puntaje sigue al libro. Las frases y notas tienen su propia visibilidad. En el muro, "empezó" y "terminó" aparecen solo para quien puede ver ese libro.
- **"Todos" = cualquier persona registrada en la app.** Los perfiles y lo compartido no son públicos en internet ni aparecen en Google.
- **Links para compartir (WhatsApp):** compartir algo crea un **link propio** que deja verlo a quien lo tenga, aunque no tenga cuenta, con invitación a registrarse. No cambia la visibilidad del elemento y se puede revocar. La vista previa en WhatsApp (tapa y título) la arma el servidor.
- **Catálogo:** los libros que vienen de Google Books u Open Library son compartidos por todos. Un libro **cargado a mano** pertenece a quien lo cargó y solo esa persona lo edita. Otros lo ven únicamente si llega compartido, y en ese caso lo pueden sumar a su biblioteca. Si dos personas cargan a mano el mismo libro, quedan como dos libros distintos: en esta versión no se unen duplicados.
- **Moderación:** Maxi tiene una pantalla de **administración** en la app. Ahí ve los reportes y puede borrar contenido y suspender cuentas. No se mandan mails, así no hace falta un servicio de correo.
- **Club y páginas:** los tramos se definen en páginas de la **edición del club**, que es la que eligió el club, y cada tramo muestra también su porcentaje. Quien lee otra edición marca su avance por porcentaje. Hay **un solo avance por persona y libro**: el club y la Bitácora muestran el mismo. Si ya tenías el libro como "Leído", entrás al club con todo destapado.

## 8. Lo que queda a criterio de quien construye

- Framework del frontend y estructura del repositorio. La Bitácora actual es un solo HTML con JavaScript sin framework, y se puede reutilizar su CSS y su lógica de presentación.
- Esquema SQL exacto, índices y políticas RLS concretas, siempre que respeten las reglas de visibilidad de arriba.
- Cómo se obtiene la vista previa de links (por ejemplo, una función de Neon o de Vercel que lea las etiquetas Open Graph).
- Cómo se combinan los resultados de Google Books y Open Library, y si hace falta una clave de API de Google Books.
- Tamaño y compresión de las fotos, siempre que queden chicas para cuidar el egress.
- Si los avisos son solo dentro de la app (un ícono de campanita) o también push en la PWA. Como mínimo, dentro de la app.
- Diseño visual de cada pantalla nueva, dentro del estilo existente.
- Nombre definitivo de la app y dirección web. Mientras tanto: "Bitácora de lectura" en `*.vercel.app`.

## 9. Riesgos conocidos

- **Egress de 5 GB por mes en Neon:** con fotos comprimidas y tapas externas debería alcanzar para cientos de usuarios activos. Si se acerca al límite, se pasa al plan Launch (pago por uso, unos USD 15 por mes) o las fotos van a otro almacenamiento.
- **Vercel Hobby es para uso no comercial.** Si algún día la app genera ingresos, hay que pasar de plan.
- **Moderación:** al ser abierta, alguien puede publicar contenido inapropiado. Para el arranque: bloquear usuarios, un botón para reportar, y que el coordinador de un club pueda borrar mensajes y sacar integrantes. Los reportes le llegan a Maxi.
- **Cobertura de libros en castellano:** las APIs no tienen todo. Por eso la carga a mano es de primera clase.
