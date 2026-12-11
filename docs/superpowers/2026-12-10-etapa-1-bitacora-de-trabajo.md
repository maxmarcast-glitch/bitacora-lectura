# SDD ledger — plan: C:/Users/Maxi/Desktop/APP/LIBRO/bitacora-lectores/docs/superpowers/plans/2026-12-10-etapa-1-cuentas-y-bitacora.md
Spec: docs/superpowers/specs/2026-12-10-red-de-lectores-design.md
Branch: etapa-1 (base main d174c4e)

## Setup (controller)
- Neon project orange-unit-59866722 (aws-us-east-2, pg17). main=br-patient-glitter-be7wezpl, dev=br-twilight-paper-befwx4c9.
- Neon Auth (better_auth) + Data API (neon_auth, no default grants) + bucket `fotos` public_read on main; dev branched after, inherits all (verified).
- Storage credentials dev+prod created; env in .env.local (dev) and .env.production.local (prod), both gitignored.
- Google OAuth: shared Neon credentials available (oauth_providers google type shared) -> T12 can enable.
- Ruling: T1 Step 1 (Neon provisioning) done by controller — external side effects via MCP; implementer skips it — cost if wrong: none.

## Pre-flight scan
| Tasks | Shared | Finding |
|---|---|---|
| T2→T3,T4,T8,T9,T10 | tipos.ts, tables | consistent (meta_anual in perfiles used by T9/T10) |
| T3→T4,T8 | SelectorVisibilidad | consistent |
| T3↔T12 | VITE_GOOGLE_HABILITADO | consistent |
| T4→T5→T6 | FormLibro.tsx | each adds a mode; consistent |
| T4↔T8 | undo delete restores frases | Ruling: T4 undo restores ejemplar + frases read from `frases` table before delete (table exists since T2) |
| T7→T8 | Enlaces takes Enlace[] | Ruling: frase uses Enlaces with max 1 item (prop `max`) |
| T4,T5→T10 | crearLibroManual, YaEnBiblioteca, buscarLibros | consistent |
| T6→T3 | foto de perfil | Ruling: profile photo added in T6 (plan text already says so) |
| Each task self-consistency | | T9 steps 2-4 condensed; acceptable |

## Tasks
Task 1: complete (commits d174c4e..304eee9, review clean). Minor parked: sw.js caches /api and non-ok responses -> Ruling: fix in T11 (owns sw.js) — exclude /api/, cache only res.ok — cost if wrong: stale API errors cached until then (no APIs until T6).
T2 implementer concerns noted: (1) after each migration refresh Data API schema cache (update_data_api / refresh-schema) — carry to T12 deploy + any later migration; (2) functions calling auth.user_id() need `begin atomic` body (authenticated lacks USAGE on auth); (3) RLS tests sign up via raw HTTP with Origin header, leave test users in dev; (4) libro manual not visible to B even if ejemplar 'todos' — stage-2 concern, ledgered.
T2 review (head 9bc4270): Needs fixes. Important: (1) manual vis change doesn't set vis_manual; (2) notas readable when ejemplar 'todos' regardless of notas_vis.
Ruling (finding 2): move notes to own table `notas` (ejemplar_id pk/fk cascade, usuario_id, texto, vis) with RLS (owner, or vis='todos' and ejemplar visible); drop ejemplares.notas/notas_vis via migration 002. tipos.ts Ejemplar keeps `notas`/`notas_vis` fields; T4 datos.ts maps them from embedded `notas` relation (upsert on save). — why: spec says DB enforces privacy per element — cost if wrong: one extra join in T4.
Task 2: minor (deferred): vis_defaults values unchecked; catalog squatting of google/openlibrary rows (stage 2+); perfiles_select exposes vis_defaults; migrate.ts defaults to main (should require --main) + no advisory lock; impersonation test accepts 23505; no explicit revoke from anonymous.
Task 2: fix round 1/5 (2 addressed, 0 open; commits 9bc4270..8abe020)
Task 2: complete (commits 304eee9..8abe020, review clean)
Task 2: minor (deferred): on INSERT an explicit vis without vis_manual:true is replaced by state default -> T4 client must send vis_manual:true with explicit vis; tipos.ts Ejemplar.notas/notas_vis stale vs DB (T4 maps from `notas` table per ruling).
Task 3: complete (commits 8abe020..ee58d59, review clean)
Task 3: minor (deferred): guardarPerfil accepts id in Partial<Perfil>; sign-up lacks client check for empty nombre/bad mail; Google signIn.social not awaited/no error (T12); bio counter uses .err + inline color; no feedback if email verification enabled (check prod auth in T12); signOut fire-and-forget; vi.unstubAllEnvs not in afterEach. Test account task3-prueba-0412@example.test left in dev.
T4 review (head 120e9fb): Needs fixes. Important: restore forces vis_manual true; restore non-atomic/stale list; toast not announced over modal; "Editar datos" missing.
Ruling (Editar datos): implement in T4 — spec says new Bitácora keeps everything the old app does. FormLibro edit mode edits ejemplar fields (estado, formato, genero, paginas, pagina_actual, inicio, fin, motivo); titulo/autor editable only when libro.fuente='manual' and creado_por = current user (updates the libros row; RLS allows). — cost if wrong: small extra UI.
Task 4: minor (deferred): toast timeouts short; Modal Escape discards form w/o confirm + no d.close() focus return; Estrellas span lacks role=img; FormLibro retry can orphan manual libros rows; no fin>=inicio validation; missing tests for vis-only nota upsert and failed restore (fix round will add restore test).
Task 4: fix round 1/5 (3 addressed, 1 open — toast lands in inert page region when modal opens in same commit; commits 120e9fb..62cbd08)
Task 4: minor (deferred): role=alert inside polite region may double-announce; rollback-delete failure ignored; edit save non-atomic (idempotent retry); opening Editar datos discards unsaved detail drafts; readOnly title/author lack hint; check toast positioning inside dialog visually.
Task 4: fix round 2/5 (1 addressed, 0 open; commits 62cbd08..ae29b21)
Task 4: complete (commits ee58d59..ae29b21, review clean)
Task 4: minor (deferred): toast re-announced when modal closes; data-toast-region attr dropped (grep before merge); no test for stacked modals.
T5 concern: Google Books anon quota 429 in live test; synopsis mostly needs VITE_GOOGLE_BOOKS_KEY -> T12 user step (free API key).
T5 review (head 799acb1): Needs fixes. Important: stale "No lo encontramos"/stale title during debounce; Google sinopsis shows raw HTML tags/entities.
Ruling: include line-ending normalization (.gitattributes `* text=auto eol=lf` + renormalize) in T5 fix round — why: CRLF churn inflates every later review diff — cost if wrong: one extra commit.
Task 5: minor (deferred): no-ISBN dedupe; redundant role=searchbox + duplicated heading; generic catch marks both providers failed; results count not announced; "Ver más" by length heuristic.
Task 5: fix round 1/5 (3 addressed, 0 open; commits 799acb1..4aff1db)
Task 5: complete (commits ae29b21..4aff1db, review clean)
Task 5: minor (deferred): newline collapse ignores whitespace-only lines; check sinopsis CSS uses pre-wrap/pre-line.
T6 concerns: Neon storage ignores signed Content-Type and presigned PUT can't cap size (user can upload arbitrary bytes under own prefix); old photos not deleted on replace; canvas/webp only stub-tested; Vercel needs NEON_AUTH_JWKS_URL + NEON_STORAGE_* env.
Ruling: storage abuse risk accepted for stage 1 — app is free, small audience, objects confined to own prefix, 5 GB free cap — cost if wrong: quota fill; revisit with server-side proxy upload + size cap before opening widely (final review note).
Ruling: real-browser photo upload check deferred to T11/T12 manual pass (dev middleware exists).
T6 review (head 69c0ad6): Needs fixes. Important: JWT verify lacks issuer/algorithms; missing env/JWKS outage mapped to 401 (should be generic 500); createImageBitmap without imageOrientation from-image.
Task 6: minor (deferred): extreme aspect zero-size canvas; no-webp browser shows retryable error; vite loadEnv hardcoded mode; dev middleware res.end(String(e)); node types in tsconfig.app.json; CampoFoto setState after unmount.
Task 6: fix round 1/5 (3 addressed, 0 open; commits 69c0ad6..c9963bd)
Task 6: complete (commits 4aff1db..c9963bd, review clean)
Task 6: minor (deferred): JWKSNoMatchingKey on misconfigured JWKS gives 401; orphan objects; 2 test objects (34 B) in dev bucket.
T7 concern: DNS rebinding not closed (fetch re-resolves); charset from header only.
T7 review (head 582ffd1): Needs fixes. Important: render-time http(s) check on enlace url/imagen missing (stored XSS later); lost update on rapid Quitar/mixed actions.
Ruling: DNS rebinding accepted as Low (JWT-gated, Vercel has no internal metadata, response limited to title/og:image) — cost if wrong: limited SSRF; revisit if self-hosted.
Ruling: include meta-tag regex quoted-'>' fix and port 80/443 restriction in T7 fix round (cheap).
Task 7: minor (deferred): charset only from header; extra reserved IPv4 ranges/6to4/Teredo; no rate limit; max reached mid-flight silent; JWKS outage returns 500 not {}.
Task 7: fix round 1/5 (3 addressed, 1 new open — meta regex quadratic, blocks event loop past abort; commits 582ffd1..b91681a)
Ruling: in round 2 also make hidden non-http stored links removable (render a Quitar-only row) — Task 8 uses max=1 and would lock the input — cost if wrong: tiny UI.
Task 7: minor (deferred): throwing onCambio unhandled; actual.current reset every render fragile; unmount mid-queue.
Task 7: fix round 2/5 (1 addressed, 1 open — attribute regex still quadratic; new: toLowerCase index misalignment with İ; commits b91681a..f253f0c)
Task 7: fix round 3/5 (2 addressed, 0 open; commits f253f0c..1594316)
Task 7: complete (commits c9963bd..1594316, review clean)
Task 7: minor (deferred): empty og content blocks later duplicate; tags >4KB skipped; <titlefoo> prefix match.
T8 concern: 'Ver libro' from #frases card deferred to T11; clipboard only unit-tested.
Task 8: complete (commits 1594316..d9de517, review clean)
Task 8: minor (deferred): detail lacks per-quote vis selector; undo FK failure retries forever; unconfirmed link text dropped on save; "(0)" while loading; f.nota null guard; missing tests (no clipboard, undo missing parent).
T9 concerns: tests written after code (no RED); used existing dev test session in pane; started vite via npx in Bash; promedio/generos over all read books (as old app).
Task 9: complete (commits d9de517..cd24126, review clean)
Task 9: minor (deferred): fake frases array to pass count; missing view tests (meta toasts, clamp 999, bars).
Ruling (T10): implementer edits only the local "Bitácora de lectura.html" (export button + dialog) plus the new app's importer; the controller publishes the same edit to artifact ed77b536 via edit_version after review — subagents lack artifact tools — cost if wrong: none.
Ruling (T10): verifying Maxi's real export needs his browser data; implementer verifies with a synthetic export produced by the old app's own norm()/export code in the browser; the real-data check is a user step at T12.
T10 concerns: artifact replay + real export check pending; summary uses literal plural '1 libros'; COLUMNAS now includes creado/actualizado.
T10 review (head b5de11e): Needs fixes. Important: frase failure aborts remaining frases of the book and retry skips them; no pacing/no surfacing of search failures; manual dedupe over-matches (empty author / first names).
Ruling: also pluralize summary text (spec says copy in good rioplatense; brief literal "N libros" is a template) — cost if wrong: copy change.
Task 10: minor (deferred): live regions mounted with content; implausible timestamps/calendar-invalid dates; orphan manual libros on failure; one untitled book rejects whole paste; concurrent import after navigation; in-paste duplicates.
T10: artifact ed77b536 published version 1796917831-d980 (export button; same 3 edits as local HTML; local file already matches).
Task 10: fix round 1/5 (4 addressed, 0 open; commits b5de11e..4d5b3fb)
Task 10: complete (commits cd24126..4d5b3fb, review clean)
Task 10: minor (deferred): retry hint copy outdated ("se saltea" — also completes frases); "ya estaba" list doesn't mention completed frases; manual dedupe disabled silently on listarEjemplares failure.
T11 concerns: OS file picker untested (DataTransfer injection worked); SW only tested in jsdom/vm (registers in PROD only) -> check after T12 deploy.
T11 review (head 0be99f8): Needs fixes. Important: back-button trap Frases-empty FAB redirect (push instead of replace); avatar img no onError fallback.
⚠️ ruling 5 photo check: evidenced in implementer report (DataTransfer injection, upload+cover OK); OS picker untested — accepted.
Task 11: minor (deferred): cache.put not in waitUntil; ?libro= not cleared on list failure; Frases empty-state link without add flow; no toast for stale Ver libro.
Task 11: fix round 1/5 (3 addressed, 0 open; commits 0be99f8..d2f5afb)
Task 11: complete (commits 4d5b3fb..d2f5afb, review clean)
Ruling: run the final whole-branch review BEFORE Task 12 — T12 is deploy/ops (Neon main migration, GitHub/Vercel, auth config), publishing unreviewed code is worse, and T12 needs the user's go-ahead (stop point: publish/external side effects) — cost if wrong: none.
Final review (d174c4e..d2f5afb): With fixes. C1 catalog creado_por leaks private libraries; I1 no upload size cap; I2 catalog squatting/cover URLs; I3 no length limits; I4 nota vis selector shows Solo yo but saves default; I5 api imports without .js; I6 no password reset/account deletion.
Ruling: I1 — replace presigned PUT with upload through the function (300 KB cap, webp magic check, per-user object cap 200) instead of accepting the risk — supersedes the T6 storage ruling — cost if wrong: one more function hop per photo.
Ruling: I6 — password reset handled in T12 only if Neon Auth can send email; "Borrar mi cuenta" deferred to before inviting beyond friends (stage 2 backlog) — cost if wrong: a user can't self-delete during friends phase.
Ruling: I2 — only the cover-host restriction now; server-side catalog creation deferred to stage 2 — cost if wrong: first adder can still set a wrong title/synopsis.
Final fix wave: commits d2f5afb..f517d62 (C1,I2,I3,I4,I5,I1,M2,T3,M4,M5). Dev Data API cache refreshed; test:rls 27/27 after refresh.
Final fix re-review: all findings ADDRESSED; new Important: motivo cap 200 < form maxLength 300 (breaks add/edit + import); sinopsis/titulo not truncated vs caps. Minors: enlaces max=20 in DetalleLibro, nombre maxLength 100, vis_defaults size check, 200-photo cap is per-lifetime (no delete path).
Ruling: apply one small residual fix (migration 004 motivo≤2000 + vis_defaults size, truncation in busqueda/importar, UI maxLength/max) instead of surfacing — breaks a core form, trivial and mechanical — cost if wrong: one extra small commit outside the single-wave rule.
Ruling: 200-photo lifetime cap accepted for friends launch; orphan sweep/delete path to stage 2 — cost if wrong: a heavy user hits "sin lugar para fotos".
Final residual round: commits f517d62..8af4774 (004 motivo≤2000 + vis_defaults size, recortar, UI caps, orphan libro cleanup); npm test 378, test:rls 27. Final review closed.
T12: main migrated (001-004), Data API cache refreshed, RLS on all tables, anon no select. Code pushed to maxmarcast-glitch/bitacora-lectura branch red-de-lectores (user choice; main = old app on GitHub Pages, untouched). Vercel project bitacora-lectores (team maxmarcast-7755), prod deploy dpl_5ZgCBvNBjXrzFpABTm5QGQoZn2Zv from red-de-lectores → https://bitacora-lectores.vercel.app. Trusted domains added; allow_localhost=false on main. Google = shared creds, VITE_GOOGLE_HABILITADO=true.
T12 smoke: signup, profile, Rayuela via Open Library (Google 429 w/o key), manual book, frase + link preview, Resumen OK. Privacy: B sees 0 ejemplares/frases/notas of A, catalog creado_por null, anon 401. Photo upload 500 SignatureDoesNotMatch → NEON_STORAGE_SECRET value in Vercel wrong (user must re-paste). Project not git-linked (no auto-deploy on push) — user can link in Settings→Git with production branch red-de-lectores. Test accounts humo-a/humo-b-1210@example.com left on prod.
T12: photo upload confirmed by Maxi in prod after re-pasting NEON_STORAGE_SECRET. Task 12: complete.
