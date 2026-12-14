# Grupos de lectura, entrega 1: plan

**Spec:** `docs/superpowers/specs/2026-12-14-grupos-de-lectura-design.md`. Ejecución directa (inline), una revisión independiente al final. No se publica sin el ok de Maxi.

## Base (`db/migrations/010_grupos.sql`, pruebas en `tests/rls/grupos.test.ts`)
Tablas sin permisos directos: `grupos`, `integrantes` (invitado/activo), `rondas` (votacion → leyendo → terminado, una abierta por grupo, copia del libro), `propuestas`, `votos` (uno por persona y ronda), `lecturas_grupo` (qué ejemplar usa cada uno y su cierre), `aportes`, `respuestas_aporte`.

Funciones: `crear_grupo`, `editar_grupo`, `invitar_a_grupo`, `responder_invitacion`, `quitar_integrante`, `salir_de_grupo`, `pasar_coordinacion`, `borrar_grupo`, `mis_grupos`, `ver_grupo`, `proponer_libro`, `borrar_propuesta`, `votar`, `elegir_libro`, `sumarme_a_lectura`, `compartir_aporte`, `responder_aporte`, `borrar_aporte`, `borrar_respuesta_aporte`, `cerrar_lectura`, `dejar_cierre`. Se amplían `frenar`, `reportar_contenido`, `mis_reportes_admin` y `moderar`.

Errores: `no_disponible`, `limite`, `texto`, `repetido` (libro ya propuesto), `cambio` (la votación cambió), `pagina` (mayor que la edición), `lleno`.

## Pantallas
- `src/lib/grupos.ts`, `src/componentes/MisGrupos.tsx` (bloque en Amigos), `src/vistas/Grupo.tsx`, `src/componentes/grupo/{Integrantes,Votacion,Lectura,Aportes,Cierre}.tsx`.
- Ruta `#grupo?id=…&libro=…` (libro = ronda del historial). El número de Amigos suma invitaciones y grupos con novedades.

## Para mirar en la revisión
1. Alguien que salió, fue sacado o solo está invitado no lee ni escribe nada.
2. Dos personas con ediciones distintas: lo tapado se calcula en proporción, sin redondeos.
3. Votos simultáneos con el cierre; empate; gana un libro cuyo proponente se fue.
4. Libro cargado a mano: cada uno recibe su copia y nunca el original ajeno.
5. Bloqueos entre integrantes y coordinador suspendido.
