# B3 (cierre): archivos, documentos y preboarding real

> **Estado: hecho.** B3 se mergeó en `main` con el PR #10 el 2026-12-05, y el deploy a
> staging terminó bien. Según el PR: pgTAP (652), vitest (283), typecheck, lint, formato y build
> en verde; prueba de punta a punta en local con Storage; dos revisiones de seguridad con
> correcciones (por ejemplo, se sacaron las policies de `storage.objects` para miembros: solo el
> servidor toca Storage). El contrato quedó en `docs/B3-DESIGN.md`.
>
> **Lo único que sigue vigente de este archivo:**
>
> - El smoke test en staging de la T6, pasos 2 y 3: bucket `org-files` privado en Supabase →
>   Storage; subir y descargar un PDF en un legajo; mandar un documento y marcarlo firmado;
>   completar un preboarding. El PR no dice que se haya hecho en staging.
> - La tabla "Pendientes de B3 que pasan a otros bloques", al final.
>
> El resto (T0 a T5) queda como registro de cómo se planeó el cierre. El relevamiento de abajo
> es del 2026-12-05, sobre la rama `feat/b3-files-preboarding` antes del merge.

## Qué hay hoy

| Parte                                   | Estado                      | Evidencia                                                                                                                                                                                                                       |
| --------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Diseño (`docs/B3-DESIGN.md`)            | Hecho                       | 1090 líneas, contrato vinculante.                                                                                                                                                                                               |
| Migración + pgTAP                       | Hecho                       | `supabase/migrations/20261206000000_files_preboarding.sql`, tests `12`–`17`. El agente reportó 675 tests en verde (357 previos + 318) y `db lint` limpio, en un stack privado con la lista de exclusiones del CI.               |
| API, validación y capa de datos         | Hecho                       | `src/server/{files,documents,preboarding,notifications}/`, `src/lib/{files,documents,preboarding,org-notifications}.functions.ts` y sus carpetas, `src/upload-guard.ts`, `src/server/request-ip.ts`. 162 pruebas HTTP en verde. |
| Módulo Legajos                          | Hecho y verificado          | Reporte del agente: owner, miembro solo lectura y miembro con `records:view` + `payroll:edit`; HTML renombrado a `.pdf` rechazado con 415; descarga desde el dominio de Supabase.                                               |
| Módulo Documentos                       | Código hecho, sin verificar | El agente terminó sus checks pero no dejó reporte.                                                                                                                                                                              |
| Preboarding público + asistente de alta | Código hecho, sin verificar | El agente estaba cerrando pestañas cuando se cortó; no hay reporte.                                                                                                                                                             |
| Limpieza P2 (§7.4 del diseño)           | **No empezada**             | `src/lib/record-store.ts` sigue existiendo; `resolvePreboardingTokenFn` sigue en `src/lib/people.functions.ts`; `clearLegacyFileStorage()` existe pero nadie la llama; faltan las notas de `docs/AUTH.md` y `docs/DATA.md`.     |
| Prueba de punta a punta                 | **No empezada**             |                                                                                                                                                                                                                                 |
| Revisión de seguridad (2 enfoques)      | **No empezada**             |                                                                                                                                                                                                                                 |
| Prueba en workerd / staging             | **No empezada**             | Las pruebas HTTP corrieron en `vite dev` con bun, no en un build de Workers.                                                                                                                                                    |

Incidentes a corregir:

- **`.dev.vars.example` aparece borrado** en el árbol (nadie lo pidió). Hay que restaurarlo.
- **`main` avanzó**: tiene #8 (normalizar `SUPABASE_URL`) y #9 (selector de empresa). Los dos
  lados tocaron `src/locales/{es,en}/shell.ts` y #9 cambió `src/components/dashboard-shell.tsx`,
  que la limpieza P2 también toca: esperá conflictos.
- `bunx vitest run` puede fallar en `catalogs.test.ts` por una caché vieja que no ve
  `files.ts` y `consent.ts` (ver brief §3.4).
- `bun run typecheck` pasa sobre el árbol actual (verificado el 2026-12-05).

## Tareas

### T0. Asegurar el trabajo y actualizar la rama — coordinador, esfuerzo bajo

Ningún agente corre hasta terminar esto.

1. `git checkout -- .dev.vars.example` para restaurarlo.
2. Confirmar que `.dev.vars` está ignorado (`git check-ignore .dev.vars`) y no aparece en
   `git status`.
3. Commit de resguardo en la rama. Antes, revisar `git status --porcelain`: no tiene que
   aparecer ningún `.dev.vars*` ni archivos de scratch o de contraseñas de los agentes. La
   rama todavía no tiene el `.gitignore` nuevo de `main`, que ignora `.dev.vars*`. Después:
   `git add -A -- . ':!.dev.vars*' && git commit -m "wip(b3): files, documents and preboarding (unverified)"`
   y `git push -u origin feat/b3-files-preboarding`. No abrir PR todavía.
4. `git merge origin/main` y resolver conflictos:
   - `src/locales/{es,en}/shell.ts`: quedarse con **las claves de los dos lados** (son claves
     nuevas distintas; el test de paridad lo confirma).
   - `src/components/dashboard-shell.tsx`: mantener el `OrganizationSwitcher` de #9.
5. `bun install --frozen-lockfile`, `bun run check`, `bun run build`. Commit del merge y push.
6. **Riesgo para el CI (verificar antes del PR):** el job "Database tests" de
   `.github/workflows/ci.yml` arranca Supabase **sin** `storage-api`
   (`supabase start -x studio,imgproxy,realtime,storage-api,...`). La migración de B3 inserta
   en `storage.buckets` con `file_size_limit` y `allowed_mime_types`, crea políticas sobre
   `storage.objects`, y los tests 12 a 17 usan Storage. Es probable que esas columnas las cree
   `storage-api` con sus propias migraciones. Si es así, el job falla y bloquea el merge,
   porque es un check obligatorio. Probarlo en un stack privado con el mismo `-x` del CI. Si
   falla, sacar `storage-api` de esa lista en `ci.yml` y dejar el resto igual.

### T1. Verificar y completar Documentos — en paralelo con T2, esfuerzo medio

**Archivos exclusivos:** `src/routes/dashboard.documents.tsx`, `src/locales/{es,en}/documents.ts`.

Leer §3.2, §4 y §7.2 (fila `documents`) de `docs/B3-DESIGN.md`. Con un stack local **con
`storage-api` corriendo** y una organización de prueba sembrada:

1. Owner: crear un documento (PDF) para 2 destinatarios elegidos de la lista de activos;
   marcar uno como firmado y comprobar que aparece en el legajo de esa persona (carpeta que
   corresponda a la categoría); cancelar el otro; ver que un documento con vencimiento de ayer
   se muestra como vencido.
2. Recordatorio: el botón abre el link de Gmail (sigue así hasta B4) y después registra la
   acción en el servidor (`actions.remind`).
3. Subir un HTML renombrado a `.pdf`: tiene que rechazarse con el mensaje de tipo no permitido.
   Subir un PNG: rechazado (Documentos acepta solo PDF).
4. Descargar: la URL es del dominio de Supabase, llega como adjunto, la página no navega.
5. Miembro con `documents:view`: ve la lista y puede descargar; no ve "Nuevo documento",
   "Reenviar aviso", "Cancelar" ni "Marcar firmado". Llamar `createDocumentFn` y
   `markDocumentSignedFn` directo: 403.
6. Miembro sin acceso a documentos: mensaje de sin acceso.

Arreglar lo que falle **solo en tus archivos**. Si el problema está en un archivo congelado
(§7.1 del diseño), describilo en el reporte.

### T2. Verificar y completar Preboarding y asistente — en paralelo con T1, esfuerzo alto

**Archivos exclusivos:** `src/routes/preboarding.$token.tsx`, `src/components/new-hire-wizard.tsx`
(solo el paso de documentos y la subida posterior al alta), `src/components/notifications-popover.tsx`,
`src/locales/{es,en}/{preboarding,newHire,shell}.ts`.

Leer §5 y §4.4 del diseño. Flujo público en un hostname **sin sesión** (por ejemplo
`ingresante.localhost`):

1. Desde Onboarding (owner) generar un link para un próximo ingreso. Abrirlo sin sesión:
   consentimiento → formulario → subir 2 archivos (PDF y JPG) → enviar. El link queda cerrado:
   abrirlo de nuevo muestra la tarjeta de completado.
2. Comprobar en la base: datos personales aplicados (solo las claves permitidas, §5.4), fila de
   consentimiento con versión, IP y user agent, archivos en `stored_files` del empleado,
   eventos de historial con actor nulo, una notificación.
3. El owner ve la notificación en la campana; un miembro sin `onboarding:view` no la ve.
4. Link generado por alguien **sin** `records:edit`: el formulario no pide documento ni CUIL, y
   mandarlos igual (llamada directa) se rechaza.
5. Links vencido, revocado y ya usado: tarjeta de link inválido o completado según el caso.
6. Rate limit: 21 intentos con tokens inválidos desde la misma IP bloquean también un token
   válido durante la ventana (§5.3). En local se puede simular la IP con `cf-connecting-ip`;
   recordá que en producción solo Cloudflare la pone.
7. Asistente de alta: subir documentos en el paso 4 y después del alta; quien solo tiene
   `payroll:edit` puede subir; quien solo tiene `payroll:view` no ve el botón.

### T3. Limpieza P2 y documentación — después de T1 y T2, esfuerzo bajo

**Archivos exclusivos:** `src/lib/record-store.ts` (borrar), `src/lib/file-store.ts`,
`src/lib/people.functions.ts`, `src/lib/people/schemas.ts`, `src/lib/legacy-storage.ts`,
`src/components/dashboard-shell.tsx`, `docs/AUTH.md`, `docs/DATA.md`, `docs/B3-DESIGN.md`.

1. Borrar `src/lib/record-store.ts`; dejar en `src/lib/file-store.ts` solo `downloadBlob` (lo
   usan Analytics, el informe de encuestas y la ficha del legajo).
2. Quitar `resolvePreboardingTokenFn` y su schema (B2) si ya nadie lo usa.
3. Llamar `clearLegacyFileStorage()` junto a `clearLegacyPeopleStorage()` en
   `dashboard-shell.tsx`.
4. `grep -rn "record-store\|saveFile\|getFile\|viewFile\|indexedDB\|huma-documents" src/` no
   devuelve nada fuera de `legacy-storage.ts`.
5. Documentación en español según §9 del diseño: antivirus como brecha conocida, Storage fuera
   de los backups, archivos huérfanos (el barrido queda para B4), `download=` no es un control,
   límites reales del preboarding (§5.3), IP de `cf-connecting-ip`, sin cuota por organización.
   Actualizar "Qué vive en la base" y "Qué sigue en el navegador" en `docs/DATA.md`. Anotar en
   `docs/B3-DESIGN.md` los resultados de los checks de §0.1 (están en el reporte del agente de
   API: los checks 1, 1b, 2, 3 y 5 pasaron).

### T4. Prueba de punta a punta — después de T3, esfuerzo medio

Stack privado con Storage, `db reset`, dos organizaciones (A sembrada, B vacía) y tres usuarios
en hostnames distintos (owner de A, owner de B, miembro de A con solo `records:view`).

1. Owner A: sube un archivo a un legajo, lo descarga, crea una carpeta, manda un documento a
   firmar, lo marca firmado y lo encuentra en el legajo; genera un link de preboarding; el
   ingresante (sin sesión) completa todo; el owner ve la notificación y los datos.
2. Owner B: no ve nada de A. Intentar leer el objeto de A directo por la API de Storage con el
   token de B (debe fallar) y pedir la descarga de un archivo de A por id (`not_found`).
3. Miembro de A solo lectura: no puede subir, crear carpetas ni mandar documentos (403 en
   llamadas directas).
4. Un `.exe` y un `.html` renombrados a `.pdf`: rechazados.
5. Al final `db reset` de tu stack. Reportar evidencia de cada punto.

### T5. Revisión de seguridad — dos agentes en paralelo, después de T4, esfuerzo alto (no bajar)

Cada agente revisa el diff de la rama contra `main` con un enfoque distinto, reproduce cada
sospecha en un stack local antes de darla por confirmada, corrige lo confirmado con un test de
regresión (pgTAP o vitest) y vuelve a correr todos los checks. Como trabajan en paralelo,
releen el archivo antes de editarlo y hacen cambios chicos.

- **Enfoque 1, archivos y Storage:** políticas de `storage.objects`, path traversal, alcance y
  duración de las URLs firmadas, `Content-Type` y XSS en la descarga, bypass de magic bytes
  (políglotas, SVG, HTML disfrazado), límites de tamaño, nombres de archivo, objetos huérfanos.
- **Enfoque 2, preboarding público y permisos:** entropía, hash, vencimiento, revocación y
  límites de uso de los tokens; evasión del rate limit (headers falsos, distribuido); qué puede
  alcanzar `anon` directo por PostgREST/RPC con la clave publicable; integridad del
  consentimiento; asignación masiva de campos; ids de otra organización; huecos de permisos en
  las RPCs nuevas; cobertura de auditoría; fugas en el HTML del SSR; headers de caché. Además:
  el token viaja en la URL de la página y también en la query de `resolvePreboardingFn`, que es
  `GET` (`src/lib/preboarding.functions.ts`). Evaluar pasarla a `POST` y que la página no
  cargue nada de terceros (el token se filtraría por `Referer`). El header `Referrer-Policy`
  global queda para B10.

### T6. Cierre — coordinador

> **Estado 2026-12-10:** el paso 3 pasó completo en local (stack privado, Mailpit). Falta
> repetirlo en staging con workerd y Storage real: pasos en [`CIERRES-2026-12-10.md`](./CIERRES-2026-12-10.md), sección 4.

1. Todos los checks + `db reset` + `test db` + `db lint` en un stack limpio.
2. PR a `main`, CI, merge. Mirar el deploy de staging: la migración tiene que aplicarse y crear
   el bucket `org-files` **privado** (verificarlo en Supabase → Storage).
3. Smoke test en staging (ahora sí en workerd, con Storage real), en la empresa HUMA Test:
   subir y descargar un PDF en un legajo, mandar un documento y marcarlo firmado, completar un
   preboarding.
   - Ojo: Cloudflare Access protege todo el dominio, también `/preboarding/...`. Para probar,
     el ingresante tiene que ser alguien con acceso (por ejemplo vos desde el celular, con el
     PIN). No conviene abrir una excepción de Access para el preboarding: las server functions
     comparten la ruta `/_serverFn/` y quedarían todas expuestas sin Access. Se resuelve al
     lanzar, cuando se saca Access de la app (B10).
4. Actualizar `docs/plan/README.md` (B3 terminado).

## Pendientes de B3 que pasan a otros bloques

| Pendiente                                                             | Bloque |
| --------------------------------------------------------------------- | ------ |
| Mails de recordatorio de firma y aviso por mail a RR.HH.              | B4     |
| Barrido de archivos huérfanos (cron)                                  | B4     |
| Borrar, renombrar y mover archivos y carpetas                         | B9     |
| Antivirus real                                                        | B10    |
| Copia de Storage a R2 y cuota por organización                        | B10    |
| Firma electrónica real                                                | B6     |
| Persistir en la base las notificaciones que hoy viven en el navegador | B9     |
| Cifrado de datos sensibles (viene de B2)                              | B10    |
