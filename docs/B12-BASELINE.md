# B12 · C01 · Base y dependencias operativas

## Base de trabajo

**Verificado en local.** La referencia local `origin/main` resuelve a `16b4fee09c54bf41ed3ec1cf9eb6027bffd7ece7` (merge #109 desde develop). El último timestamp del árbol es **`20270121000000`**, de `20270121000000_link_hash_verification.sql`. Se usó la referencia local sin hacer fetch ni cambiar de rama. Reproducción desde el repositorio:

```powershell
git -c safe.directory=D:/Proyectos/Huma-Platform rev-parse origin/main
git -c safe.directory=D:/Proyectos/Huma-Platform ls-tree --name-only origin/main:supabase/migrations | Sort-Object | Select-Object -Last 1
```

**Verificado en código.** `docs/plan/README.md` describe la diferencia entre CI (`db reset`, orden por timestamp) y despliegue (`db push --include-all`, aplica pendientes). C03 debe reservar versiones posteriores a los objetos vigentes en main al integrar y usar migraciones separadas para extender enums y referenciar sus nuevos valores. El máximo local anterior sirve de piso provisional. Evidencia adicional de convención: pares `20270107000000_onboarding_pulses_enums.sql` y `20270107000100_onboarding_pulses.sql`. Se revisaron `AGENTS.md`, el brief `docs/plan/00-brief-agentes.md`, `docs/plan/README.md`, `docs/plan/B12-ats.md` y `docs/RUNBOOKS.md` en ese SHA.

## Dependencias

| Dependencia | Estado | Evidencia e implicación para C03 |
| --- | --- | --- |
| B9, identidad/tenancy y permisos | Verificado en código | `20261204000100_auth_tenancy.sql`, `src/server/people/context.ts` y `src/lib/admin/{types,permission-presets}.ts`. `requireModule` resuelve la membresía activa, da edit a owner/admin y evalúa **cualquiera** de los módulos pedidos para el resto. Componer controles separados para Selección y Personas. Acotar visibilidad de ATS por vacante en RLS/RPC además del guard de ruta. |
| Módulo, rutas y flags B12 | Pendiente | `src/lib/people/types.ts`, `src/lib/admin/types.ts`, `src/components/dashboard-shell.tsx` y el árbol de `src/routes` aún no registran `recruiting` ni rutas ATS. Hay precedente de ajuste por empresa en `20261224000000_org_email_sandbox.sql`. C03 debe congelar default cerrado, flags independiente por capacidad y permisos de URL directa. Rutas existentes reutilizables: `/dashboard/people/$employeeId` y `/preboarding/$token`. |
| B4, cola y modo de prueba | Verificado en código | `src/server/email/{queue,worker,runtime,transport}.ts`, `src/server/cron/jobs.ts`, `src/routes/api.webhooks.email.ts` y `20261224000000_org_email_sandbox.sql`. El transporte dev no entrega. El sandbox por empresa admite allowlist; usarla vacía para garantizar que las pruebas no envíen. N16/N19 deben integrar tipos ATS, idempotencia y el adjunto de calendario. |
| B3/B10, archivos y antivirus | Verificado en código | `docs/B3-DESIGN.md`, `20261206000000_files_preboarding.sql`, `20261217000000_antivirus.sql`, `20270113000000_b15_security_fixes.sql`, `src/server/files/{scanner,scan-job}.ts` y `ops/clamav-scanner/`. Hay área privada, scanner HTTP y reintentos; scanner ausente devuelve `not_scanned`, fallo de scanner configurado deja `pending`. La autorización de archivos existente bloquea `infected` y `pending`; el ATS exige su propia autorización por postulación y permitir únicamente `clean`. Fijar tratamiento de URL firmada ya emitida al revocar. |
| B10, acceso y controles públicos | Requiere validación operativa | `docs/plan/B10-seguridad-y-lanzamiento.md` parte D, `docs/RUNBOOKS.md`, `src/server/security/{turnstile,rate-limit}.ts` y `src/security-headers.ts`. Cablear rutas y probar las reglas efectivas de Access, CSP y rate limit desde navegador sin sesión antes de abrir F2. |
| B2, alta y legajo | Verificado en código | `docs/B2-DESIGN.md`, `src/lib/people.functions.ts`, `src/server/people/service.ts` y definición vigente de `hire_employee` en `20261214000000_encryption.sql`. Exige `payroll:edit` o `records:edit`, y `records:edit` para datos sensibles. El servicio conserva validación de fecha y cifrado. `p_start_onboarding` elige etapa inicial. `src/components/new-hire-wizard.tsx` y la ruta de legajo ya existen. Para ATS, el vínculo, el cupo y el evento deben escribirse en la transacción de contratación, con regla expresa de consentimiento para copiar el CV. |
| B3/B4, preboarding de alta | Verificado en código | `src/lib/people.functions.ts` y `src/server/people/service.ts` separan emisión y reenvío, actualmente con guard `onboarding:edit` o `payroll:edit` en ambos. Emisión con envío solicitado y sin correo personal devuelve URL y `no_personal_email`; si falta firma, el fallback puede emitir enlace y devolver `unavailable` para correo. C03 debe autorizar emisión y envío como acciones separadas y N16 preservar deduplicación y recuperación. |

## Comprobaciones de staging para el responsable del ambiente

- **Deploy y cron** — requiere validación operativa. Confirmar SHA desplegado y versiones aplicadas para el Worker de staging, cron en ejecución, observabilidad y drenaje de correo/reescaneo. Evidencia de referencia: `.github/workflows/deploy.yml`, `wrangler.jsonc`, `src/server/cron/jobs.ts`.
- **Correo y preboarding** — requiere validación operativa. Confirmar configuración de `EMAIL_API_KEY`, `EMAIL_FROM_DOMAIN`, `EMAIL_WEBHOOK_SECRET` y `LINK_SIGNING_SECRET`, dominio verificado, webhook autorizado y modo sandbox de empresa de prueba. Probar envío/recepción solo con destinatario autorizado y caso sin correo personal con URL utilizable. Validar el smoke B3 pendiente de `docs/plan/B3-cierre.md`.
- **Antivirus** — requiere validación operativa. Confirmar `AV_SCANNER_URL` y `AV_SCANNER_TOKEN` en ambos extremos, disponibilidad del scanner gestionado y reescaneo tras indisponibilidad. Demostrar CV limpio, rechazo de fixture de prueba aprobado y bloqueo ante scanner no disponible.
- **Access y activación** — requiere validación operativa. Confirmar que staging sigue protegido, definir excepciones acotadas para recorrido anónimo de prueba, Turnstile y límites, y evidenciar revisión externa antes de abrir F2 según P07. Mantener flags ATS cerrados hasta aprobar los smoke correspondientes.

El relevamiento verificó el árbol Git y la evidencia de implementación. Quedan por ejecutar pruebas de runtime y comprobaciones del responsable del ambiente. Se enumeran identificadores de configuración sin leer sus valores.
