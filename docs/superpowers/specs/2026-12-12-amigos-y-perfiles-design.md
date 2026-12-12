# Amigos y perfiles: diseño (etapa 2, entrega 1)

Parte de `2026-12-10-red-de-lectores-design.md`. Estado: **esperando aprobación de Maxi**.

## Para qué

Que el grupo de Maxi se encuentre en la app y vea qué está leyendo cada uno. Es lo que hace que la
opción "Amigos" de Privacidad, que ya existe, empiece a significar algo.

La etapa 2 sale en tres entregas: **1) amigos y perfiles (esta)**; 2) frases comentadas, "Me llegó" y
"Te lo recomiendo"; 3) muro, avisos y links de WhatsApp.

## Cómo se hace uno amigo: alternativas

- **Pedir y aceptar (elegida por Maxi, 2026-12-12).** Una solicitud, y la otra persona acepta. Deja claro
  quién ve tus cosas.
- Seguirse mutuamente. Permite seguir a desconocidos, pero es fácil no notar que alguien ya ve lo tuyo.

Esto **reemplaza** "seguís a quien quieras" del diseño general. Donde decía "las personas que seguís"
(recomendaciones, muro) ahora se lee "tus amigos".

## Qué ve cada persona

| | Vos | Amigo | Otra persona con cuenta | Persona bloqueada |
|---|---|---|---|---|
| Nombre, foto y "Sobre vos" | sí | sí | sí | no |
| Libros, frases y notas en *Todos* | sí | sí | sí | no |
| Libros, frases y notas en *Amigos* | sí | sí | no | no |
| Lo que está en *Solo yo* | sí | no | no | no |
| Meta anual, ajustes de privacidad y mail | sí | no | no | no |

- Una frase o nota se ve solo si también se ve su libro, como hoy.
- Con el libro se ven estado, avance, puntaje, fechas, "por qué lo leo" y links. Con la frase, su comentario.
- Un libro **cargado a mano** lo ve quien puede ver el ejemplar de alguien con ese libro.
- Las reglas se cumplen en la base (RLS), no solo en la pantalla.

## Pantallas

**Amigos**, una sección nueva en la barra, entre Frases y Resumen:
- Arriba, las solicitudes recibidas, si hay, con **Aceptar** y **Rechazar**. La barra muestra un número.
- Tus amigos: foto, nombre y lo que están leyendo. Tocarlos abre su perfil.
- "Buscar lectores" por nombre, desde 2 letras, hasta 20 resultados. Cada resultado dice qué sos de esa
  persona: **Agregar**, **Pedido enviado** (se puede cancelar), **Aceptar** o **Amigos**.
- Sin amigos: un mensaje corto y el buscador, sin más controles.

**Perfil de otra persona** (`#lector?id=…`): foto, nombre, "Sobre vos", el botón de amistad, "Leyendo ahora",
sus libros y sus frases visibles. Tocar un libro muestra su detalle solo para leer, con **"Sumar a Por leer"**.
Si no comparte nada: "Todavía no compartió nada con vos". Un menú ⋯ ofrece Eliminar amigo, Bloquear y Reportar.

**Configuración** suma dos secciones:
- **Amigos:** la lista, con **Eliminar** en cada uno (lo pidió Maxi).
- **Bloqueados:** con **Desbloquear**. Aparece solo si hay alguno.

El texto de Privacidad pierde "(llega con la próxima versión)".

## Reglas

- Si A le pide a B y B ya le había pedido a A, quedan amigos directamente.
- Rechazar no avisa a la otra persona. Puede volver a pedir 30 días después.
- Eliminar un amigo no avisa y vale para los dos. Pide confirmación, porque para volver hay que pedir de nuevo.
- Bloquear termina la amistad y borra las solicitudes. Ninguno encuentra ni ve al otro, y no se avisa.
  Desbloquear no devuelve la amistad.
- Hasta 50 solicitudes pendientes por persona, para frenar el abuso.
- Reportar: un motivo y un texto opcional. Le llega a Maxi en una lista que solo ve su cuenta. Borrar contenido
  ajeno y suspender cuentas llegan con la entrega 2, cuando haya comentarios.

## No entra en esta entrega

Comentarios, "Me llegó", recomendaciones, muro, avisos fuera del número en la barra, links públicos, clubes,
borrar la cuenta y mandar mails.

## Cuidados al construir

- **La biblioteca propia tiene que filtrar por dueño.** Hoy algunas consultas confían en que la base solo
  devuelve lo tuyo. Con amigos eso deja de ser cierto: sin el filtro, sus libros aparecerían mezclados con los tuyos
  en Biblioteca, Frases, Resumen y al importar.
- **Los perfiles hoy exponen de más:** cualquiera con cuenta puede leer la meta anual y los ajustes de privacidad de
  otro. Se separa lo público de lo privado.
- Aceptar, rechazar y bloquear pasan por funciones de la base, para que nadie pueda aceptarse a sí mismo.
- Pruebas de permisos con tres cuentas (dueño, amigo, desconocido) y una bloqueada, en la rama de desarrollo.
- La migración no cambia la visibilidad de nada ya cargado.

## A criterio de quien construye

Esquema exacto, textos menores y diseño visual dentro del estilo actual.
