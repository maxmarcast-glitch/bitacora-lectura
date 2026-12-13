# Charlas y recomendaciones: plan

> REQUIRED SUB-SKILL: superpowers:executing-plans (método elegido por Maxi: directo, un revisor al final).

**Spec:** `../specs/2026-12-12-charlas-y-recomendaciones-design.md`

**Arquitectura:** tablas nuevas sin permisos para nadie; la app las usa solo por funciones `security definer` que devuelven jsonb.
`src/lib/charlas.ts` las envuelve. Vistas nuevas `#frase?id=` y `#recomendacion?id=`, con un componente `Hilo` compartido.

## Global Constraints

- Todo permiso se decide en la base. Nada delata un bloqueo ni una suspensión: el mismo `no_disponible` o `null`.
- `main` de la base no se toca sin el ok de Maxi. Después de migrar, `update_data_api` en esa rama.
- La versión publicada (cb54aaa) tiene que seguir andando con la migración aplicada.
- Textos en español rioplatense; objetivos táctiles de 44 px; claro y oscuro.

## Review Focus

- Frase borrada y otra persona crea una con el mismo id: no hereda la charla.
- Comentario abierto en pantalla y la frase pasa a privada: comentar falla con un mensaje claro, sin perder lo escrito.
- Doble toque en Enviar con conexión lenta: un solo comentario o recomendación.
- Amistad terminada con una recomendación abierta: se lee, no se contesta.
- Textos largos sin espacios, HTML y emojis: se muestran como texto y no rompen el ancho.

## Tareas

- [ ] **1. Base:** `db/migrations/007_charlas.sql`, `tests/rls/charlas.test.ts`, `tests/rls/esquema.test.ts`.
      `estado_frases(ids uuid[])`, `ver_charla(frase)`, `comentar(frase, texto)`, `borrar_comentario(id)`, `me_llego(frase, si)`,
      `recomendar(libro, personas text[], mensaje, fragmento, pagina)`, `ver_recomendacion(id)`, `responder_recomendacion(id, texto)`,
      `borrar_respuesta(id)`, `borrar_recomendacion(id)`, `para_vos()`, `reportar_contenido(tipo, ref, motivo, texto)`,
      `moderar(reporte, accion)`, y `mis_reportes_admin()` ampliada.
- [ ] **2. Cliente:** `src/lib/charlas.ts`, tipos, `imagenConfiable` en `src/lib/imagenes.ts` usada por `Avatar` y `Tapa`.
- [ ] **3. Frases:** `Hilo`, `AccionesFrase`, `Reportar` (sale de `MenuLector`), `vistas/Charla.tsx`; enlaces desde Frases, perfil y libro ajeno.
- [ ] **4. Recomendar:** `vistas/Recomendar.tsx` desde `DetalleLibro`, `vistas/Recomendacion.tsx`, "Para vos" en `Amigos`, número en la barra.
- [ ] **5. Moderación y teclado:** acciones en los reportes de `ConfigAmigos`; foco y anuncios en `BotonAmistad`.
- [ ] **6.** Recorrido en el navegador, revisión final independiente, pedir el ok para publicar.
