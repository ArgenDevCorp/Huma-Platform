# Datos: qué vive en la base y qué sigue en el navegador

Desde la fase B2 las personas de cada organización viven en Postgres (Supabase), aisladas
por organización con RLS; desde B3 también los archivos de los legajos, los documentos
enviados a firmar y el preboarding (metadatos en Postgres, archivos en un bucket privado de
Supabase Storage). Este documento resume qué se guarda en la base, cómo se cargan
los datos de demostración y qué sigue del lado del cliente. El contrato técnico completo
(en inglés) está en [`B2-DESIGN.md`](./B2-DESIGN.md) y [`B3-DESIGN.md`](./B3-DESIGN.md); la autenticación y los permisos de
B1, en [`AUTH.md`](./AUTH.md).

## Qué vive en la base

Migración: `supabase/migrations/20261205000000_people.sql`. Tests pgTAP:
`supabase/tests/database/07_people_rls.test.sql`, `08_people_rpcs.test.sql`,
`09_people_events.test.sql`, `10_people_drafts_privacy.test.sql` y `11_people_hardening.test.sql`.

| Tabla / vista                 | Contenido                                                                                                                                                                    |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `organizations.timezone`      | Zona horaria de la organización (por defecto `America/Argentina/Buenos_Aires`). Define qué día es "hoy".                                                                     |
| `departments`, `locations`    | Áreas y sedes (país + ciudad) de la organización.                                                                                                                            |
| `employees`                   | Una fila por persona: legajo (`file_number`), nombre, puesto, área, sede, líder, modalidad, fechas, etapa.                                                                   |
| `employee_personal`           | Datos personales: email personal, teléfono, nacionalidad, hijos, idiomas, estudios.                                                                                          |
| `employee_sensitive`          | Documento, CUIL, datos bancarios y contactos de emergencia.                                                                                                                  |
| `exit_details`                | Bajas: tipo (renuncia / desvinculación), motivo, recontratable y estado. Desde B22, legible con `payroll`, `offboarding` o `analytics` view (ya no con solo `records:view`). |
| `employment_lifecycle_events` | Historial inmutable de cada cambio de etapa y de datos (solo se agrega, nunca se edita ni se borra).                                                                         |
| `employee_checklists`         | Checklists de onboarding y offboarding por persona, con versión para detectar ediciones simultáneas.                                                                         |
| `employee_drafts`             | Borradores del asistente de alta.                                                                                                                                            |
| `preboarding_links`           | Links de preboarding: solo se guarda el hash del token; vencen a los 14 días.                                                                                                |
| `employee_roster` (vista)     | Lo que leen Nómina, Legajos, Analytics, etc.; corre con los permisos de quien consulta.                                                                                      |

Reglas principales:

- **Legajos.** La base asigna el número por organización (`LG-0001`, `LG-0002`, …) y no
  cambia nunca una vez asignado. Nadie
  puede elegirlo desde la app.
- **Escrituras.** Los usuarios solo tienen permiso de lectura sobre las tablas. Toda
  escritura pasa por funciones de la base que verifican el permiso del módulo, cambian las
  filas, agregan el evento de historial y escriben `audit_log` en una misma transacción.
- **Permisos por módulo** (`module_permissions`). Owners y admins ven y editan todo. Los
  demás miembros necesitan `view` en algún módulo de personas para ver el roster; sin
  permisos ven un roster vacío, no un error. Los datos sensibles se leen y escriben solo
  con `records:edit`; quien los lee queda registrado en `audit_log`
  (`employee_sensitive.viewed`). Nunca se guardan datos de salud.
- **Etapa visible.** "Activo", "En proceso de baja", "Baja" y "Próximo ingreso" se
  calculan a partir de las fechas y del día de hoy de la organización, igual en SQL y en
  TypeScript (`src/lib/people/model.ts`).
- **"Hoy".** Siempre es la fecha en la zona horaria de la organización: `orgToday()` en
  `src/lib/org-today.ts` y `private.org_today()` en SQL.

### Archivos, documentos y preboarding (B3)

Migración: `supabase/migrations/20261206000000_files_preboarding.sql`. Tests pgTAP:
`12_files_rls`, `13_files_rpcs`, `14_storage_policies`, `15_documents`,
`16_preboarding_public` y `17_org_notifications`.

| Tabla / vista                                  | Contenido                                                                                                                                                                 |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stored_files`                                 | Un archivo guardado en Storage: ruta del objeto, nombre original saneado, tipo detectado, tamaño, sha256 y `scan_status`.                                                 |
| `employee_folders`                             | Carpetas propias de cada legajo (las diez carpetas estándar son constantes del código).                                                                                   |
| `employee_files`                               | Archivos del legajo: carpeta estándar o propia, origen (`record`, `signature`, `preboarding`) y referencia a `stored_files`.                                              |
| `documents`, `document_recipients`             | Documentos enviados a firmar y sus destinatarios por `employee_id`, con estado (pendiente, firmado, cancelado), vencimiento, recordatorio y fecha de firma.               |
| `preboarding_links` (columnas nuevas)          | `collect_sensitive`, `completed_at` y cupo de subidas (`upload_count`, `upload_bytes`).                                                                                   |
| `preboarding_submissions`                      | Prueba del consentimiento (versión, idioma, hash del texto, nombre de la empresa, fecha, IP, user agent) y qué campos y cuántos archivos se enviaron (nunca los valores). |
| `org_notifications`, `org_notification_states` | Notificaciones internas para RRHH (hoy: "pre-boarding completado") y su estado leído/descartado por usuario.                                                              |
| `private.rate_limits`                          | Contadores por ventana fija del preboarding público (hash de la IP y hash del token).                                                                                     |
| `employee_file_rows`, `document_rows` (vistas) | Lo que leen Legajos y Documentos; corren con los permisos de quien consulta. "Vencido" se calcula con el "hoy" de la organización.                                        |

Reglas principales:

- **Bucket privado `org-files`.** Lo crea la migración (`public = false`, 10 MB por archivo,
  solo PDF, PNG, JPEG, WEBP, DOCX y XLSX). La ruta de cada objeto empieza por el id de la
  organización (`{org}/employees/{empleado}/{uuid}` o `{org}/documents/{uuid}`); el nombre
  del objeto es un uuid sin extensión y el nombre original solo vive en Postgres. `storage.objects`
  no tiene ninguna política para `anon` ni `authenticated` en este bucket: solo el servidor
  (clave secreta) sube, lee, firma y borra objetos, después de verificar el permiso del
  módulo, y la función de la base que registra el archivo lo vuelve a verificar. Con su
  propio token un usuario no puede subir, listar, firmar, borrar ni sobrescribir objetos.
- **Subidas a través del Worker.** El navegador manda el archivo a una server function, que
  verifica el permiso, el tamaño (10 MB; el request se corta antes de leerse si declara más),
  los _magic bytes_ (no la extensión ni el MIME que declara el navegador; HTML, SVG,
  ejecutables y DOCX/XLSX con macros o cifrados se rechazan), sanea el nombre, calcula el
  sha256, pasa el archivo por el escáner (hoy ninguno, ver [`AUTH.md`](./AUTH.md)), lo sube y
  recién entonces registra los metadatos con una función de la base que vuelve a verificar
  el permiso, comprueba que el objeto exista y escribe la auditoría en la misma transacción.
  Se eligió así (y no URLs firmadas de subida) para que ningún objeto sin validar quede
  accesible. Si la función de la base falla, el servidor borra el objeto.
- **Descargas con URL firmada de 60 s.** "Descargar" pide al servidor una URL firmada, que se
  emite después de verificar el permiso y escribir `file.downloaded` en `audit_log`. La URL
  es del dominio de Supabase (otro origen que la app), con `Content-Disposition: attachment`
  y el `Content-Type` detectado. Los archivos subidos nunca se muestran dentro de la app
  (sin `blob:`, `<img>` ni `<iframe>` de contenido subido); "Ver" abre un diálogo con los
  datos del archivo y el botón de descarga.
- **Permisos.** Ver archivos y carpetas: `records:view`. Subir: `records:edit` o
  `payroll:edit`. Crear carpetas: `records:edit`. Documentos: `documents:view` para ver y
  descargar, `documents:edit` para enviar, recordar, cancelar y marcar firmado. Todavía no
  se pueden borrar, renombrar ni mover archivos, carpetas o documentos.
- **Firma manual.** RRHH marca el documento como firmado; eso archiva en el legajo un
  `employee_files` que apunta al mismo archivo (no se copia). La firma electrónica real
  queda fuera de alcance. El recordatorio sigue siendo un borrador de Gmail (no hay SMTP) y
  queda registrado en la base.
- **Preboarding público.** Ver "Preboarding público" en [`AUTH.md`](./AUTH.md).
- **Ausencias (B13 parte D).** `absence_types` (tipos por empresa; se siembran vacaciones,
  enfermedad, estudio, licencia parental, mudanza y otra al crear la empresa), `absences`
  (sin superposición por empleado: constraint de exclusión sobre las activas; se anulan con
  `cancelled_at`, no se borran) y `absence_balance_adjustments` (ajustes manuales con motivo).
  Lectura con `absences:view`; carga con `absences:edit`, `records:edit` o `payroll:edit`.
  Calendario e Inicio leen por `absences_in_range`, que devuelve el tipo solo con
  `absences:view` (si no, "Ausente") y nunca notas ni comprobante. El comprobante es un
  `employee_files` con `source = 'absence'` en la carpeta Licencias (solo `records:view`).
  Sin campo de diagnóstico; las notas no van al `audit_log`.
- **Feriados y convenios (B17).**
  - Tablas: `holidays` y `holiday_regions` (catálogo **global**, sin `organization_id`, de solo
    lectura para todos; es la única excepción a la regla de tablas por empresa),
    `org_time_off_settings`, `org_holidays`, `org_holiday_overrides`, la región de `locations`
    (`country_code`, `subdivision_code`), `labor_agreements`, `labor_agreement_days`,
    `labor_agreement_defaults` y `employee_labor_agreements`. Todo se escribe por RPC security
    definer con auditoría.
  - Días libres de una persona: `private.employee_days_off` y su espejo en TS
    (`applicableDaysOff`). Cuentan los feriados de su región, los días propios de la empresa, los
    no laborables según la empresa, el convenio o la excepción por fecha, y los días del gremio.
  - Período vacacional (supuestos a revisar con el contador): del 1/10 al 30/4, vence el 31/5 del
    año siguiente, arrastre automático de hasta 1/3 del derecho y medio día como unidad de
    redondeo. El saldo es un ledger por período desde `ledger_start_year`
    (`src/lib/absences/period-balance.ts`). Cada ajuste tiene un tipo: corrección, arrastre o
    apertura.
  - Art. 151: los días hábiles trabajados **descuentan feriados**, y los tipos con
    `counts_as_worked` cuentan como trabajados. Esto corrige el texto anterior de este documento.
  - Proceso anual de feriados: editar `supabase/holidays/AR.json`, correr
    `bun run holidays:check -- --country AR --years <años>` contra ArgentinaDatos, y después
    `bun run holidays:sql` para generar una migración nueva de siembra.
- **Saldo de vacaciones (supuestos v1, reemplazado por B17: ver arriba).** Se calculaba en el
  servidor por año calendario: antigüedad al 31/12 →
  14 / 21 / 28 / 35 días corridos (con 5, 10 y 20 años exactos ya corresponde el tramo
  superior; la letra del art. 150 "no exceda de 5 años" dejaría 14 días con 5 años justos).
  Art. 151: si los días hábiles trabajados (lunes a viernes, **sin feriados** porque no están
  en la base, desde el ingreso o el 1/1 hasta el 31/12 o la baja, sin descontar ausencias) son
  menos de la mitad de los del año, corresponde 1 día cada 20 trabajados. Saldo = derecho +
  ajustes − días corridos de ausencias de tipos que descuentan saldo con inicio en el año
  (medio día = 0,5). El arrastre de años anteriores solo por ajuste manual.

En la app, el acceso pasa por las server functions de `src/lib/people.functions.ts`
(implementadas en `src/server/people/`) y los hooks de `src/lib/people/hooks.ts`
(`usePayrollModel`, `usePayrollPage`, `useEmployeeDetail`, `useChecklists`, …), que usan el
`QueryClient` del router. El roster se carga en el servidor al entrar a `/dashboard`.
Archivos, documentos, preboarding y notificaciones usan `src/lib/files.functions.ts`,
`documents.functions.ts`, `preboarding.functions.ts` y `org-notifications.functions.ts`
(implementadas en `src/server/{files,documents,preboarding,notifications}/`) y los hooks de
`src/lib/files/hooks.ts`, `src/lib/documents/hooks.ts` y `src/lib/org-notifications/`.

### Cobertura del equipo (B18)

Migraciones `20270105000000_coverage.sql`, `20270105000100_coverage_requests.sql` (T6a) y
`20270105000200_coverage_holidays.sql`. Tests pgTAP: `b18_coverage_math`, `b18_coverage_rls`,
`b18_coverage_requests` y `b18_coverage_holidays`.

| Tabla                           | Contenido                                                                                                 |
| ------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `coverage_rules`                | Mínimo por área (porcentaje y/o cantidad de personas disponibles), días de la semana en que aplica, nota. |
| `coverage_blackouts`            | Fechas clave (cierres, lanzamientos, temporada alta) que avisan o bloquean pedidos.                       |
| `coverage_blackout_departments` | Áreas a las que aplica cada fecha clave (sin filas: toda la empresa).                                     |

Se leen con `absences:view` o `calendar:view` y se escriben solo por RPC con `absences:edit`
(con auditoría). El cálculo vive en `private.coverage_grid`: por día y grupo cuenta
planificados, días libres (descanso y feriados de B17 vía `employee_days_off`), personas que
todavía no ingresaron y ausentes. `coverage_by_day` devuelve el mapa compacto (tope de 6.000
celdas por pedido, por los 10 ms de CPU de Workers Free) y `check_absence_coverage` simula el
impacto de una ausencia antes de cargarla. Costura con B14 (T6): `pending` cuenta los pedidos pendientes de `absence_requests` (informativo,
nunca baja `available`; solo lo ve `absences:view` o el aprobador vigente);
`coverage_for_request` da el impacto de un pedido a su aprobador (cuenta de portal) o a RRHH, con
empleado, fechas y tipo tomados del pedido; `coverage_request_notice` le da al empleado solo los
nombres de las fechas clave y dos banderas (`belowMinimum`, `blocked`), con rate limit de 60
consultas cada 10 minutos. `private.coverage_blocking_blackouts` frena los pedidos de
autoservicio (lo llama `private.absence_request_validate` de B14, al pedir y al mover).

### Solicitudes de ausencia (B14 parte B)

Migraciones `20270101000200`, `20270101000300`, `20270104002000` y `20270110000000`. Tests
pgTAP: `b14_absence_requests`, `b14_absence_actions` y `b17_b14_holidays`.

| Tabla                          | Contenido                                                                                         |
| ------------------------------ | ------------------------------------------------------------------------------------------------- |
| `absence_request_settings`     | Una fila por empresa: encendido, saldo negativo, aprobar por mail, comprobantes (sin fila = no).  |
| `absence_requests`             | Pedido o aviso del colaborador: tipo, fechas, medio día, estado y versión.                        |
| `absence_request_assignments`  | Quién debe decidir (líder, delegado, escalación o cola de RR.HH.) y cuándo se avisó.              |
| `absence_approval_delegations` | Delegación de aprobaciones por rango de fechas.                                                   |
| `absence_action_links`         | Link de aprobación por mail: hash y nonce, vence a los 7 días, un solo uso (solo `service_role`). |

Estados: `pending` → `approved` (crea la ausencia con `request_id`), `rejected` (con
comentario), `withdrawn` (el colaborador) o `cancelled` (RR.HH., o el colaborador si estaba
aprobada y no empezó). Ruteo: líder activo, o su delegado vigente; sin líder, la cola de
RR.HH.; a los 3 días hábiles sin decisión escala al jefe del jefe y después a RR.HH. Con B17
el saldo descuenta pendientes y feriados; con B18 `pending` ya alimenta la cobertura y las
fechas clave que bloquean frenan los pedidos de tipos que descuentan saldo.

### Historia laboral y sueldos (B19)

Migraciones `20270106000000_job_history.sql`, `20270106000010_lifecycle_identity_privacy.sql`,
`20270106000100_compensation.sql` y `20270106000200_timeline_reads.sql`. Tests pgTAP:
`b19_job_history`, `b19_identity_privacy`, `b19_compensation` y `b19_timeline_reads`.

| Tabla                    | Contenido                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------ |
| `employee_job_history`   | Append-only: puesto, área, sede, líder, modalidad, contrato y jornada con la fecha en que rigen. |
| `employee_compensations` | Sueldo con fecha efectiva; monto cifrado (B10), moneda, período y motivo. Solo `payroll:edit`.   |

Se leen con `records:view` o `payroll:view` (sueldos: `payroll:edit`) y se escriben solo por
RPC. La línea de tiempo (`src/server/timeline/`) se arma al vuelo desde cada dominio; ver
`docs/B19-DESIGN.md`. `admin:seed-demo` carga historia para un tercio de la demo y sueldos
solo si `DATA_MASTER_KEY` está definida.

### Ingreso, sesiones y SSO (B21)

Migraciones `20270111…` (`auth_mail`, `auth_sessions`, `auth_placeholders`, `sso_policy` y `auth_support`). Tests pgTAP: `b21_security_mail`, `b21_sessions`, `b21_placeholders`, `b21_sso_policy` y `b21_auth_support`.

| Tabla                 | Contenido                                                                                                 |
| --------------------- | --------------------------------------------------------------------------------------------------------- |
| `org_sso_connections` | Conexión SSO por empresa y proveedor: dominios de Google o tenant de Microsoft, estado. Owner/admin leen. |
| `user_sso_identities` | Vínculo persona ↔ cuenta del proveedor (subject) por conexión. Sin políticas: solo RPC.                   |
| `auth_session_sso`    | Prueba SSO por sesión de Supabase y empresa (edad máxima en `organizations.sso_session_max_hours`).       |

Las sesiones propias se leen de `auth.sessions` por RPC (`list_my_sessions`). La exportación de
una empresa incluye `org_sso_connections`; los vínculos y las pruebas se excluyen (son por persona).

### Plantillas de documentos y mail v2 (B16)

Migraciones `20270103000000_doc_templates_enums.sql`, `20270103000100_doc_templates.sql` y
`20270103000200_email_templates_v2.sql`. Tests pgTAP: `b16_doc_templates`, `b16_doc_generation`,
`b16_doc_review` y `b16_email_templates_v2`.

| Tabla                        | Contenido                                                                                         |
| ---------------------------- | ------------------------------------------------------------------------------------------------- |
| `template_blocks`            | Bloques de empresa (firma, pie legal, membrete) compartidos por mails y documentos.               |
| `document_templates`         | Plantilla de documento: nombre, categoría, idioma por defecto, versión vigente, archivada.        |
| `document_template_versions` | Borrador (con revisión) y versiones publicadas inmutables: diseño de página y campos a completar. |
| `document_template_contents` | Título y cuerpo HTML por idioma de cada versión.                                                  |
| `document_generation_jobs`   | Lotes (máx. 200 personas, vencen a los 7 días, fijan la versión).                                 |
| `document_generation_items`  | Una fila por persona del lote con estado y código de error (nunca valores).                       |
| `generated_documents`        | Registro inmutable de cada PDF generado (modo legajo o conformidad, claves usadas, sin valores).  |
| `email_template_versions`    | Copia de cada alta o edición de una plantilla de mail (últimas 50).                               |

Los PDF van al legajo (`employee_files.source = 'generated'`) o a una solicitud de conformidad de
B6. Los valores de los campos a completar nunca se guardan: viajan en el pedido y quedan solo en
el PDF. Generar pide `documents:edit` + `records:view`; guardar en el legajo, además,
`records:edit` o `payroll:edit`; las plantillas con DNI o CUIL, `records:edit`.

Pulsos de onboarding (B20): `onboarding_pulse_settings`, `onboarding_pulse_invitations` (token
derivado HMAC, solo hash y nonce) y `onboarding_pulse_responses` (identificadas, retención de 24
meses, purga del cron). Las respuestas se leen solo con `onboarding:edit` y cada lectura queda
en la auditoría; la señal de atención (`onboarding_risk_state`) sale de reglas visibles, sin
puntaje. Ver `docs/B20-DESIGN.md`.

## Cómo cargar los datos de demostración

El script carga el roster de demostración (329 personas) en una organización **que ya
existe**; nunca crea organizaciones. Primero creá la organización con
`bun run admin:bootstrap` (ver [`AUTH.md`](./AUTH.md)).

### En staging

Aplicá antes las migraciones (`bunx supabase db push`). Después, desde la raíz del repo:

```bash
export SUPABASE_URL="https://<proyecto-staging>.supabase.co"
export SUPABASE_SECRET_KEY="<sb_secret_… de staging>"

bun run admin:seed-demo -- --slug nombre-empresa --remote --dry-run   # solo muestra cuántas filas insertaría
bun run admin:seed-demo -- --slug nombre-empresa --remote
```

- Muestra primero el host de destino. Sin `--remote` se niega a escribir en un proyecto que
  no sea el stack local (`localhost` / `127.0.0.1`).
- Se niega si la organización ya tiene personas que no son de la demo (cargadas a mano o
  por el wizard), porque las personas de la demo solo se borran borrando la organización.
  `--force` lo permite igual; no lo uses en la organización real de un cliente.

- Es idempotente: una segunda corrida inserta 0 y completa lo que haya quedado a medias si
  una corrida anterior falló.
- No actualiza personas ya cargadas. Las fechas relativas (próximos ingresos, bajas en
  curso) quedan fijas el día de la primera corrida. Para volver a sembrar desde cero hay
  que borrar la organización.
- Las diez personas que ya tenían legajo en la demo conservan `LG-0001` a `LG-0010`; el
  resto recibe los números siguientes.
- Avisa (sin fallar) cuando un líder no existe en el roster, como "Florencia Méndez": esas
  personas quedan sin líder ("—").
- Escribe una fila `employees.seeded` en `audit_log` por corrida y nunca imprime claves.
- Al terminar, cerrá la shell o hacé `unset SUPABASE_SECRET_KEY`.

### En local

Con el stack local levantado (ver "Desarrollo local" en [`AUTH.md`](./AUTH.md)), el script
toma `SUPABASE_URL` y `SUPABASE_SECRET_KEY` de `.dev.vars`:

```bash
bun run admin:bootstrap -- --org "Demo" --slug demo --email persona@demo.test
bun run admin:seed-demo -- --slug demo
```

El script todavía no carga archivos ni documentos de ejemplo: en una organización recién
sembrada, Legajos (carpetas estándar sin archivos) y Documentos empiezan vacíos.

`seed-demo` también siembra check-ins de onboarding respondidos (paso 9b, `scripts/pulse-demo.ts`)
para los ingresos recientes de la demo; la señal aparece después de `bun run cron:tick`.

Ojo: los tests pgTAP (`bunx supabase test db`) asumen una base vacía. Corré
`bunx supabase db reset` antes de correrlos si sembraste alguna organización.

## Qué sigue en el navegador

Estos datos siguen en `localStorage`, sin aislamiento por organización en el servidor,
hasta la fase B5:

- Encuestas: plantillas, encuestas lanzadas y finalizadas. Los resultados de demostración
  se calculan sobre el roster real.
- Plantillas de email, eventos propios del calendario y metas de Analytics.
- Personas del panel de administración (`huma-admin-people`), facturación y plan.
- Configuración: logo, nombre de la empresa, orden del menú y tema.
- Notificaciones locales (por ejemplo "documento firmado" y las de demostración): se guardan
  por organización en `huma-notifications:<organizationId>`. La de "pre-boarding
  completado" viene de la base y se muestra junto a estas.

Ningún archivo se guarda en el navegador: IndexedDB ya no se usa. Las exportaciones (CSV,
ficha del legajo, reportes) se generan en el navegador y se descargan en el momento.

Al entrar al dashboard se borran las claves viejas `huma-people-store`,
`huma-onboarding-checklists` y `huma-offboarding-checklists` (B2) y, desde B3,
`huma-legajo-docs`, `huma-legajo-folders`, `huma-preboarding-uploads`, `huma-documents` y la
base IndexedDB `huma-files`: su contenido era de demo, sin organización, así que no se migra.

## Pendiente

- **Cifrado de datos sensibles.** Documento, CUIL, datos bancarios y contactos de
  emergencia se guardan sin cifrar a nivel de columna (sí protegidos por RLS y
  `records:edit`). El cifrado queda para una fase posterior.
- **Archivos: antivirus, backups y huérfanos.** Ver "Limitaciones actuales" en
  [`AUTH.md`](./AUTH.md): no hay escáner antivirus todavía, los objetos de Storage no entran
  en los backups/PITR de la base y los objetos huérfanos no se limpian solos.
- **Columnas de Nómina sin orden.** El servidor no ordena por modalidad, cumpleaños, líder,
  emails, tipo de baja, motivo, recontratable ni estado; esos encabezados no se pueden
  ordenar.

## Selección (B12, piloto)

Tablas públicas por empresa (RLS por vacante): `recruiting_jobs`, `recruiting_stages`,
`recruiting_job_team`, `recruiting_job_postings`, `recruiting_candidates`,
`recruiting_applications`, `recruiting_application_history` (con `reason_code` y `note` en los
rechazos), `recruiting_application_notes`, `recruiting_interviews`,
`recruiting_interview_evaluations` y `recruiting_rejection_reasons` (lista de motivos de la
empresa; sin filas usa la de HUMA). Entran en la exportación de la empresa.

Privadas (solo funciones de la base): configuración (`recruiting_settings`), formulario público y
sus versiones (`recruiting_public_forms`, `recruiting_public_form_versions`), postulaciones
públicas sin confirmar (`recruiting_public_captures`, vencen a las 48 h), respuestas confirmadas
(`recruiting_public_application_intake`), vínculo de CV (`recruiting_application_files`) y
papelera de objetos (`recruiting_object_trash`).

Retención y pedidos de datos: ver [`B12-RETENTION.md`](./B12-RETENTION.md).
