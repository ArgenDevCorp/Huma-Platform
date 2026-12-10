# B16. Plantillas de documentos con PDF y firma

**Objetivo:** que RR.HH. arme **plantillas de documentos** (constancias, contratos, anexos,
acuerdos, certificados) con el mismo editor enriquecido de las plantillas de mail (TipTap, PR
#59), las complete con los datos de cada empleado, genere el **PDF en el servidor** y lo guarde
en el legajo o lo mande directo al circuito de conformidad de B6. Incluye membrete con el logo
de la empresa, numeración de páginas, **versiones** de cada plantilla, política de qué
variables se pueden usar (datos sensibles cifrados), vista previa, generación **en lote** para
muchos empleados y plantillas en **dos idiomas**. Además, suma al módulo de plantillas de mail
las mejoras que encajan: columna explícita `body_format`, **bloques reutilizables de empresa**
(firma, pie legal, membrete), **historial de versiones** y **"Enviarme una prueba"**.

**Depende de:** B3 (archivos y legajo), B4 (cola de mails), B6 (conformidad con firma
electrónica propia), B9 (datos y logo de la empresa), B10 parte B (cifrado de datos sensibles) y
el editor de PR #59.
**Rama:** `feat/b16-doc-templates` (una rama; la parte F, mejoras de mail, se puede mergear por
separado después de la parte A).
**Migraciones:** prefijo asignado `20270103000000` a `20270103099999`.

Como B5 a B8 y B13, el bloque arranca con una tarea de **contrato** (T0), que además corre una
**prueba de concepto** del motor de PDF con resultado sí/no (README, regla 5: nunca se midió la
CPU de `pdf-lib` en este repo). Las decisiones y el modelo de datos de abajo son los que la T0
tiene que respetar.

## Estado actual (relevado el 2026-12-05 sobre `develop`, commit `64da1d7`)

- **Plantillas de mail (B4 + PR #59):** tabla `email_templates`
  (`supabase/migrations/20261211000000_email.sql`): `name` (≤ 120, sin saltos), `subject`
  **obligatorio** (≤ 200), `body` (1 a **20.000** caracteres), `kind`, `category`,
  `source_key`, `archived_at`. RPCs `create_email_template`, `update_email_template`,
  `archive_email_template`, `copy_email_template` y `send_email_template`, con permiso de módulo
  `templates` (`private.require_access`). La política de `select` es `templates:view`.
  `leader_alert_settings.template_id` y `email_outbox.template_id` tienen FK compuesta a esa
  tabla. El catálogo de modelos HUMA vive en código (`src/server/email/templates/catalog.ts`).
  La edición **pisa** la fila: no hay historial (solo `audit_log` `email_template.updated` con
  los nombres de los campos tocados). No existe envío de prueba. Cada plantilla tiene un solo
  idioma.
- **Editor (PR #59):** `src/components/templates/rich-template-editor.tsx` (TipTap con carga
  diferida). Guarda **HTML** (`editor.getHTML()`), no JSON de ProseMirror. Soporta títulos
  h1 a h3, negrita, cursiva, subrayado, tachado, listas, cita, alineación como `data-align` (sin
  estilos en línea), links, tablas sin redimensionar (el menú no ofrece combinar celdas), línea
  divisoria y variables como "chips" atómicos (`<span data-variable="x">{{x}}</span>`). Props:
  `value`, `onChange`, `variables: readonly string[]`, `ariaLabel`.
- **Sanitizador:** `src/lib/email-templates/rich-text.ts`, puro y sin DOM (corre en Workers).
  Reconstruye el HTML desde una allowlist de etiquetas y atributos: no hay `style`, `img`, `div`
  ni manejadores de eventos, y los links solo pueden ser `http`, `https` o `mailto`. Se aplica al
  guardar (en el zod de `src/lib/email-templates.functions.ts`, con `normalizeStoredBody`) y otra
  vez al renderizar el mail (`src/server/email/render.ts`, con `{ email: true }`). El formato
  (texto viejo o HTML) **se detecta por el contenido** con `isHtmlBody` (regex `BLOCK_START`):
  no hay columna. `fillHtmlVariables` escapa los valores.
- **Variables de mail:** `src/lib/email-templates/variables.ts` define 13
  `TEMPLATE_VARIABLES` y 7 `SERVER_VARIABLES` (las únicas que completa la cola: `nombre`,
  `apellido`, `empresa`, `puesto`, `area`, `ubicacion`, `fecha_ingreso`). `{{firma_rrhh}}` no se
  puede completar desde la cola: al adoptar una plantilla del catálogo se reemplaza por el texto
  fijo `HR_SIGNATURE_TEXT` (`src/server/email/templates/service.ts`). Los nombres de variable
  siguen el regex `[a-z_]` (sin dígitos) en el editor, el sanitizador y el render.
- **Pantalla:** `src/routes/dashboard.templates.tsx` (769 líneas) tiene las pestañas
  "Plantillas" e "Historial" y una vista previa con datos de muestra (`SAMPLE`,
  `TemplateBodyPreview` en `src/components/templates/template-body-preview.tsx`).
- **Firma (B6):** `public.send_document_for_signature` (`20261219000100_signatures.sql`, con
  parámetros `p_org`, `p_document`, `p_file`, `p_links`, `p_expires_at` y `p_ip`) manda **un**
  PDF a **muchos** destinatarios: `documents.file_id` es único e inmutable (trigger
  `documents_file_immutable`). Empieza con
  `private.require_access(..., 'documents', 'edit')`, que necesita `auth.uid()` (sesión de
  usuario; con service role falla). Registra el archivo en el área `documents` con
  `uploaded_via = 'app'`, rechaza empleados `exited` (con `not_found`, no con un código propio)
  y sin mail (`recipient_without_email`), acepta hasta 200 links y encola `signature_request`
  **sin cuota** (el tope de 200 lo acota). Ojo: aunque no aplique la cuota, cada fila de
  `email_outbox` **cuenta** para el tope diario por empresa de `private.email_enqueue`
  (`private.email_daily_cap` = 500 por día, todas las clases de mail): muchos envíos de firma en
  un día dejan sin cupo a invitaciones, recordatorios y plantillas de esa empresa.
  La constancia se genera con `pdf-lib` en `src/server/signatures/evidence-pdf.ts`
  (Helvetica/Courier estándar, `winAnsiSafe`, `wrapText`). `src/server/signatures/evidence.ts`
  muestra el patrón de subir el objeto (`upsert: false`) y después llamar a la RPC. La CPU de esa
  constancia en Workers Free **todavía no se midió** (`PENDIENTES-USUARIO.md`, B6).
- **Archivos y legajo (B3):** `stored_files` (áreas `employees`, `documents` y `org_resources`;
  allowlist de MIME; 10 MB; layout de rutas con check), `employee_files` con `source` (`record`,
  `signature`, `preboarding`, `signature_evidence`, `signature_offline`, `absence`) y un check
  que exige `document_recipient_id` solo para las tres fuentes de firma.
  `create_employee_file` exige `records:edit` o `payroll:edit`. La descarga va siempre con URL
  firmada de 60 s. Las categorías son slugs (`src/lib/doc-categories.ts`).
  Helpers de servidor: `validateUpload`, `rpcFile` y `sha256Hex` (`src/server/files/upload.ts`),
  `storeThenCommit` (`src/server/files/service.ts`), `documentObjectPath`,
  `employeeObjectPath` y `uploadObject` (`src/server/files/storage.ts`) y `sanitizeFileName`
  (`src/server/files/sanitize.ts`, corta la base en **120** caracteres más la extensión).
  `storeThenCommit` recibe un `ValidatedUpload` (que normalmente arma `validateUpload` desde un
  `File`, con el escáner): para un PDF generado hay que armarlo a mano (`id`, `bytes`, `mime`,
  `sha256`, `scanStatus: "skipped"`), como hace `src/server/signatures/evidence.ts`.
  `private.register_stored_file` acepta el `scanStatus` que manda el servidor.
- **Datos del empleado:** `employees` (nombre, legajo, puesto, área, sede, jefe, modalidad,
  tipo de contrato, jornada, nacimiento, ingreso, egreso, mail laboral), `employee_personal`
  (mail personal, teléfono, nacionalidad; `select` con `records`, `payroll`, `onboarding` u
  `offboarding` en `view`) y `employee_sensitive` (documento, CUIL, CUIT, CBU, alias y contactos
  de emergencia, **cifrados en la app** según `docs/B10-ENCRYPTION.md`; `select` solo con
  `records:edit`). Se descifran en el Worker con `openSensitiveRow` de
  `src/server/crypto/sensitive.ts`, como hace `getEmployeeDetail` en
  `src/server/people/service.ts`: la fila se lee con el token del usuario (la RLS es el chequeo
  de permiso) y **recién después** se carga el keyring con la clave secreta
  (`getOrgKeyring(createAdminClient(), ...)`, porque `org_keys` está cerrada a los usuarios).
  `getEmployeeDetail` deja `audit_log` `employee_sensitive.viewed` cada vez que descifra.
  La vista `employee_roster` trae además `gender`, `gender_other`, `exit_type`, `exit_reason` y
  `rehire_eligible`. **No hay sueldo ni remuneración en la base.**
- **Empresa (B9):** `organizations.display_name`, `legal_name`, `tax_id` (CUIT),
  `country_code`, `default_locale`, `timezone` y `logo_path` en el bucket público
  `org-branding` (PNG, JPEG o **WebP**, hasta 512 KB). No hay domicilio de la empresa.
- **CSP** (`src/security-headers.ts`): `object-src 'none'` y `frame-src` solo para Turnstile.
  No se puede embeber un visor de PDF en la app sin aflojar la CSP, y B3 prohíbe mostrar
  archivos en el origen de la app.
- **Workers:** `wrangler.jsonc` no tiene bindings. En Free hay 10 ms de CPU y 50 subrequests
  por invocación. La decisión de pasar a Workers Paid sigue abierta (`PENDIENTES-USUARIO.md` #7).
- **Rate limits:** `private.rate_limit_hit(bucket, max, window)` en SQL y `consumeRateLimit`
  (`src/server/security/rate-limit.ts`) desde el servidor.
- **Exportación de empresa:** `scripts/org-lifecycle.ts` (`EXPORT_TABLES` /
  `EXCLUDED_TABLES`). `org-lifecycle.test.ts` exige que toda tabla pública esté en una de las
  dos listas. Las tablas de mail están cerradas a `service_role` y se exportan con
  `viaRpc: true` por `public.org_export_email_rows`, que tiene una lista fija de tablas: una
  tabla nueva de mail que quede cerrada a `service_role` obligaría a redefinir esa función.
  El patrón de B13 (buddy) es `revoke all ... from public, anon, authenticated, service_role` y
  `grant select ... to authenticated, service_role`.
- **Lint de seguridad** (`supabase/tests/database/00_security_lint.test.sql`): el check 6 exige
  que toda función pública con `p_org` llame **directamente** (busca en el texto de la función)
  a `private.can_access`, `private.has_role` o `private.require_access`; un helper propio no
  cuenta. El check 7 llama a cada una con todos los argumentos nulos como dueño de otra empresa
  y exige `42501`.
- **Permisos en el servidor:** `requireModule(session, modules, level)`
  (`src/server/people/context.ts`) pasa si el usuario tiene el nivel en **alguno** de los
  módulos (OR). Para exigir dos módulos a la vez (por ejemplo `documents:edit` **y**
  `records:view`) hay que sumar `meets(ctx.access, ["records"], "view")`.
- **Envío inmediato de mails:** `sendSoon` (`src/server/email/send-now.ts`) manda el mail en
  `waitUntil` dentro de la **misma** invocación (reclamar, contexto, render, Resend, marcar:
  unos 4 o 5 subrequests por mail). B6 lo usa para hasta 20 mails por envío.
- **No hay plantillas de documentos** en ningún lado (`docs/ANALISIS-Y-PLAN.md` ya lo marcaba).

## Motor de PDF: opciones y recomendación

**Entrada del motor:** el **HTML saneado** que ya guarda el editor, no el JSON de ProseMirror.
El HTML es la única fuente de verdad, compartida con los mails. El sanitizador ya corre en
Workers y deja un subconjunto chico y canónico (unas 20 etiquetas). Guardar también el JSON
sumaría una segunda fuente de verdad y necesitaría su propio validador y el esquema de
ProseMirror en el servidor. El motor parsea la salida del sanitizador a un árbol propio
(sección "Motor", decisiones 17 a 24).

| Criterio                    | **A. `pdf-lib` + motor de layout propio (recomendada)**                                                                                                 | B. Cloudflare Browser Run (antes "Browser Rendering")                                                                                                                                    | C. Generar en el navegador                                                                                     |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Fidelidad                   | Lo que hace el editor: párrafos, títulos, listas, cita, tablas (sin `rowspan`), alineación incluida la justificada, saltos de página. Fuentes estándar. | Total: Chrome real, CSS, fuentes Unicode, imágenes, tablas complejas, encabezado y pie con número de página nativo.                                                                      | Según la librería: `html2canvas` genera imágenes (texto no seleccionable); `jsPDF` necesita un layout como A.  |
| Costo externo               | Ninguno (`pdf-lib` ya es dependencia).                                                                                                                  | Requiere Workers Paid. Incluye 10 horas de navegador por mes; después USD 0,09 por hora. En Free: 10 minutos por día y 1 pedido cada 10 s, inservible para lotes.                        | Ninguno.                                                                                                       |
| CPU y límites               | Corre en la CPU del Worker. En Free (10 ms) probablemente no alcanza; en Paid hay hasta 30 s por defecto. **La PoC de T0 lo mide.**                     | El render consume tiempo de navegador, no CPU del Worker. Latencia de 1 a 3 s por PDF (verificar).                                                                                       | Corre en el dispositivo del usuario.                                                                           |
| Datos personales            | No salen del Worker.                                                                                                                                    | Viajan al servicio de navegador de Cloudflare (mismo proveedor; verificar que lo cubra el DPA).                                                                                          | Los valores (DNI, CUIL) bajan al navegador en lote.                                                            |
| Integridad                  | El servidor arma los bytes y calcula el SHA-256.                                                                                                        | Igual que A.                                                                                                                                                                             | El servidor recibe bytes del cliente: no puede garantizar que el PDF salió de la plantilla y los datos reales. |
| Desarrollo local y CI       | Todo local y testeable con vitest.                                                                                                                      | Necesita el binding remoto (`"remote": true`) con cuenta de Cloudflare. Los agentes con stack privado no lo pueden probar y el CI no renderiza. Binding nuevo, nunca probado en el repo. | Testeable, pero jsdom no es fiel.                                                                              |
| Superficie de ataque        | Parser propio sobre HTML ya saneado.                                                                                                                    | Chrome renderiza HTML de la empresa: hay que bloquear toda carga externa (interceptar requests), apagar JavaScript y meter el logo como data URI.                                        | Bundle pesado en el cliente; ninguna automatización posible.                                                   |
| Automatización futura (B20) | Sí (servidor).                                                                                                                                          | Sí.                                                                                                                                                                                      | No.                                                                                                            |
| Esfuerzo                    | Medio-alto: motor de unas 800 a 1.200 líneas con tests.                                                                                                 | Bajo-medio: HTML y CSS de impresión, más el binding y su PoC.                                                                                                                            | Medio.                                                                                                         |

**Recomendación: A.** Es costo cero (como decidiste en B6), los datos no salen del Worker, todo
se prueba local y en el CI, y el subconjunto del editor es chico. El motor queda detrás de una
interfaz `PdfRenderer` (decisión 24), para sumar B más adelante como renderer opcional si un
cliente necesita imágenes, escrituras no latinas o tablas complejas. Eso queda como **decisión
tuya** y solo con Workers Paid. C se descarta por integridad y privacidad.

**Costo de la recomendación:** la generación casi seguro necesita **Workers Paid** (USD 5/mes,
verificar), por la CPU de 10 ms del plan gratis: no solo el lote, probablemente también **un
solo documento** de varias páginas (cargar las métricas de las cuatro variantes de una fuente
estándar de `pdf-lib` ya consume CPU antes de dibujar; verificar en la PoC). La PoC de T0 da
una estimación local, y si para entonces está la medición pendiente de la constancia de B6 en
staging (`PENDIENTES-USUARIO.md`, B6), es el mejor dato previo: es el mismo `pdf-lib` en el
mismo Worker. El smoke test de T13 en staging lo confirma.
Sin Paid se puede construir y probar todo en local, pero en staging la generación fallaría con
`exceededCpu`.

## Decisiones (vinculantes para el contrato)

### A. Plantillas y versiones

1. **Tablas propias, no `email_templates`.** Un documento no tiene asunto (`subject` es
   obligatorio en mail), un contrato puede superar los 20.000 caracteres, y las FKs de
   `leader_alert_settings` y `email_outbox` permitirían elegir un documento como plantilla de
   mail. Además, las versiones funcionan distinto: un documento generado apunta a una versión
   fija, mientras que el mail se edita en el lugar. Tablas nuevas: `document_templates`,
   `document_template_versions`, `document_template_contents` y `template_blocks` (esta última
   compartida con el mail, decisión 33).
2. **Módulos de permisos existentes, sin módulo nuevo:**
   - Ver plantillas: `templates:view`.
   - Crear, editar, publicar y archivar: `templates:edit`.
   - Generar: `documents:edit` **y** `records:view`, más `records:edit` si la versión usa
     variables sensibles (decisión 11).
   - En el servidor, "A **y** B" se chequea con `requireModule` sobre A más `meets` sobre B
     (`requireModule` solo es OR, ver "Estado actual"); en la base, con un
     `private.require_access` por módulo.
   - Además, según el modo (decisión 31):
     - **guardar en el legajo** exige `records:edit` o `payroll:edit`, lo mismo que hoy pide
       `create_employee_file` para subir un archivo al legajo. Así B16 no amplía quién escribe
       en el legajo (ver "Decisiones tuyas");
     - **enviar para conformidad** no suma nada, porque al firmar es B6 quien escribe en el
       legajo, como hoy.
   - Los usuarios con `documents:edit` también pueden leer las versiones **publicadas** (para el
     diálogo de generación), aunque no tengan `templates:view`. Nunca ven el borrador: la RLS
     de versiones y contenidos lo filtra (modelo de datos).
3. **Borrador y versiones publicadas.** Cada plantilla tiene como mucho **un borrador**
   editable y N versiones **publicadas e inmutables** (`version_no` 1, 2, 3…). Publicar
   congela el borrador como versión N+1 y la deja como **vigente** (`current_version_id`).
   Generar solo usa la versión vigente publicada (salvo los items de un job ya creado, que
   siguen con la versión del job, decisión 28). Cada documento generado guarda la versión
   exacta.
4. **Historial:** la lista de versiones muestra número, fecha, quién publicó y la vista previa.
   "Restaurar como borrador" copia una versión vieja al borrador (lo crea o lo reemplaza, con
   confirmación). Nunca se borran versiones.
5. **Concurrencia:** el borrador tiene `revision` (entero). Guardar y publicar exigen la
   `revision` esperada; si no coincide → `stale_revision` ("Otra persona cambió el borrador:
   recargá"). El patrón es el de `save_employee_checklist`.
6. **Multi-idioma:** cada versión tiene un contenido por idioma (`es` y/o `en`), con título y
   cuerpo. La plantilla tiene `default_locale`, y para publicar ese idioma tiene que tener
   cuerpo. Al generar se elige el idioma (por defecto `default_locale`), uno por lote en v1.
7. **Título del documento** con variables (por ejemplo,
   `Constancia de trabajo – {{nombre}} {{apellido}}`): da el nombre del archivo
   (`sanitizeFileName`, hasta 120 caracteres más `.pdf`) y el `documents.name` de B6 (hasta
   200).
   - **El título solo admite variables `basic`.** El título completo queda en texto plano en
     `generated_documents.title`, `documents.name`, `employee_files.name`,
     `stored_files.original_name`, el mail de firma de B6 (`documentName`) y la constancia: un
     `{{cuil}}` o un `{{campo_remuneracion}}` ahí dejaría un dato cifrado (B10) o un valor que
     nunca se guarda (decisión 13) en columnas legibles. Lo valida **la base** al guardar el
     borrador y al publicar (`restricted_variables_in_title`, `22023`), no solo el cliente.
8. **Catálogo de modelos HUMA** en código (`src/server/doc-templates/catalog.ts`, es/en),
   adoptado al primer uso como en `copy_email_template`:
   - constancia de trabajo;
   - acuerdo de teletrabajo (Ley 27.555);
   - acuerdo de confidencialidad;
   - constancia de entrega de equipamiento;
   - notificación de política interna;
   - certificado de capacitación;
   - contrato por tiempo indeterminado (modelo).

   Los textos legales son **BORRADOR**, con el comentario
   `// DRAFT_LEGAL: pendiente de revisión legal (B16)` y un aviso visible en la pantalla
   ("Modelo orientativo: revisalo con tu abogado").

9. **Archivar en vez de borrar**, como en mail. Una plantilla archivada no se puede generar,
   pero sus documentos generados siguen vigentes.

### B. Variables y datos sensibles

10. **Catálogo cerrado de variables**, con nombres en `[a-z_]` (mismo regex que el editor y el
    render), agrupadas por clase. La lista vive en `src/lib/doc-templates/variables.ts` y su
    gemela en SQL es `private.doc_template_variable_class(text)`:

    | Clase                                      | Variables                                                                                                                                                                                                                                                | Para generar                      |
    | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
    | `basic`                                    | `nombre`, `apellido`, `nombre_completo`, `legajo`, `puesto`, `area`, `ubicacion`, `modalidad`, `tipo_contrato`, `jornada`, `fecha_ingreso`, `fecha_egreso`, `antiguedad`, `jefe`, `mail_laboral`, `empresa`, `razon_social`, `cuit_empresa`, `fecha_hoy` | `documents:edit` + `records:view` |
    | `personal`                                 | `fecha_nacimiento`, `nacionalidad`, `mail_personal`, `telefono`                                                                                                                                                                                          | ídem                              |
    | `sensitive`                                | `tipo_documento`, `numero_documento`, `cuil`                                                                                                                                                                                                             | ídem **+ `records:edit`**         |
    | `custom` (campos a completar, decisión 13) | `campo_<clave>`                                                                                                                                                                                                                                          | ídem                              |

    Las variables desconocidas no se pueden guardar ni publicar (`unknown_variables`): la gemela
    SQL tiene el catálogo **completo** y devuelve `unknown` para un nombre que no está (no
    `basic`), así la validación vive en la base y no solo en el servidor. Como defensa extra, el
    motor solo completa las claves del mapa de valores que arma `data.ts` (decisión 17): una
    variable fuera del mapa sale vacía.

    `sensitive` es una categoría de HUMA (identificadores cifrados por B10), **no** los "datos
    sensibles" del art. 2 de la Ley 25.326 (salud, origen, opiniones, vida sexual, etc.): esos
    nunca entran en una plantilla (decisión 12).

11. **Datos sensibles:**
    - `uses_sensitive` lo calcula **la base** en cada guardado del borrador y al publicar,
      buscando las variables `sensitive` en el título y el cuerpo de todos los idiomas. Nunca lo
      manda el cliente. Así también la vista previa del borrador con datos reales exige
      `records:edit` cuando corresponde.
    - Toda RPC de generación lee `uses_sensitive` de la versión guardada y, si es `true`, exige
      `records:edit`.
    - El servidor carga y descifra `employee_sensitive` **solo** si la versión lo usa. La fila se
      lee siempre con el token del usuario (la RLS ya exige `records:edit`) y, solo si volvió,
      se carga el keyring con la clave secreta, como `getEmployeeDetail`.
    - Sin `DATA_MASTER_KEY` → `encryption_unavailable` (falla cerrado). Un valor que no se
      puede descifrar (`opened.errors`) → `decrypt_failed` para ese empleado: nunca se genera
      con el valor vacío en silencio, aunque se haya elegido `allowBlank`.
    - La **revisión previa no descifra**: para DNI y CUIL alcanza con saber si la columna es
      nula (son ASCII por formato, así que no pueden tener caracteres fuera de WinAnsi). Así
      revisar 200 empleados no abre 200 valores cifrados.
    - Cada descifrado queda auditado por el evento de la acción (`document.generated` o
      `document_template.previewed`, con `usesSensitive: true`), en lugar de
      `employee_sensitive.viewed`.
    - **Ley 25.326:** el PDF generado lleva DNI y CUIL **en claro** dentro de Storage (bucket
      privado, cifrado en reposo por el proveedor, descarga solo con URL firmada de 60 s), igual
      que hoy un DNI escaneado en el legajo. Eso cumple la finalidad (relación laboral) y la
      seguridad del art. 9 en la medida en que lo hace el legajo de B3; si se quiere más,
      excluir los identificadores de los modelos HUMA (ver "Decisiones tuyas").
12. **Nunca en plantillas:** CUIT/CUIL fiscal del empleado (`tax_id`), banco, CBU, alias,
    contactos de emergencia, género, hijos, motivo o notas de egreso, ausencias y cualquier
    dato de salud. Las consultas del servidor usan listas de columnas explícitas que no los
    incluyen, y un test lo verifica.
13. **Campos a completar** (`custom_fields` de la versión, hasta 20):
    - Cada campo tiene `key` (`^campo_[a-z_]{1,34}$`), `label`, `type` (`text` hasta 200
      caracteres, `long_text` hasta 2.000, `date`, `number`, `money` con `currency`), y
      `required`.
    - Resuelven lo que no está en la base (remuneración, convenio, fecha de fin, equipo
      entregado).
    - Los valores se cargan al generar (a mano, o por CSV en lote) y **nunca se guardan en la
      base**: solo quedan en el PDF. Tampoco van a `audit_log`, a `email_outbox`, a los params,
      a los logs ni al título (decisión 7). Un error de zod sobre un valor contesta `invalid`
      con la clave del campo, sin repetir el valor.
    - `money` exige `currency` ISO 4217 (`^[A-Z]{3}$`); `number` y `money` aceptan coma o punto
      decimal y se guardan en el pedido como número.
14. **Valores faltantes:** si a un empleado le falta una variable usada (por ejemplo, el CUIL),
    la revisión previa lo marca (`missing_values` con las claves, nunca los valores) y no se
    genera, salvo que quien genera elija "Generar igual con espacios en blanco"
    (`allowBlank`). En ese caso la variable sale como una línea `__________` para completar a
    mano.
15. **Formato:**
    - Fechas largas en el idioma del documento ("5 de diciembre de 2026").
    - `fecha_hoy` en la zona horaria de la empresa.
    - CUIL con guiones.
    - `modalidad`, `tipo_contrato` y `jornada` con etiquetas i18n (sección `values` de
      `docTemplates`).
    - `antiguedad` en años, o en meses si es menos de un año.
    - `money` con `Intl.NumberFormat` y la moneda del campo.
    - El "monto en letras" queda opcional (T4) y, si no entra, pasa a pendientes.
16. **Caracteres:** las fuentes estándar de PDF solo codifican WinAnsi (español, portugués y la
    mayoría del Europeo occidental entran).
    - La revisión previa marca `unsupported_characters` (claves de las variables) y ese empleado
      no se genera. No se reemplaza por `?` en silencio: en un contrato, un nombre mal escrito es
      peor que no generarlo.
    - El texto fijo de la plantilla se valida al publicar (`unsupported_characters_in_template`,
      en el servidor; la base no conoce WinAnsi). El motor vuelve a chequear al dibujar, así que
      una RPC llamada directo no produce un PDF con caracteres rotos.
    - Antes de validar, el texto (plantilla y valores) se normaliza a NFC y se le sacan los
      caracteres invisibles de formato que suelen venir de copiar y pegar desde Word o la web
      (U+200B a U+200F, U+2060, U+FEFF). Sin esto, un espacio de ancho cero invisible bloquea la
      publicación sin que el usuario entienda por qué. El error muestra el carácter con su código
      (por ejemplo "U+0142 ł"), nunca el valor completo del empleado.
    - Si la PoC aprueba la fuente Unicode embebida (T0), esta regla se relaja.

### C. Motor y diseño de página

17. **Pipeline:**
    1. Expandir los bloques de empresa (decisión 33).
    2. Sanear (`sanitizeTemplateHtml`).
    3. Parsear a un árbol propio (`DocBlock[]`).
    4. Completar las variables **sobre el árbol**, en los nodos de texto: un valor nunca se
       interpreta como HTML. El reemplazo es de una sola pasada (un `{{x}}` dentro de un valor
       queda literal) y solo usa las claves del mapa de valores que arma `data.ts` según las
       clases que habilita la versión (sin `uses_sensitive`, el mapa no tiene DNI ni CUIL).
       Una variable solo se reconoce si está escrita literalmente como `{{clave}}` en el HTML
       guardado: llaves codificadas como entidades (`&#123;&#123;cuil&#125;&#125;`) salen como
       texto, para que el motor coincida con lo que la base vio al calcular `uses_sensitive`.
    5. Hacer el layout.
    6. Dibujar con `pdf-lib`.

    Todo es puro salvo el import dinámico de `pdf-lib`, y vive en `src/server/pdf/`.

18. **Soporte v1:**
    - Párrafos y h1 a h3 con alineación izquierda, centro, derecha o justificada.
    - Negrita, cursiva, subrayado y tachado.
    - Links como texto azul subrayado, sin anotación.
    - Listas con y sin número, anidadas hasta 5 niveles.
    - Cita con sangría y barra.
    - Línea divisoria y **salto de página** (nodo nuevo, decisión 35).
    - Tablas de ancho completo con columnas iguales, `colspan` y la fila de encabezado repetida
      en cada página. `rowspan` se trata como 1, y una fila más alta que una página da
      `layout_row_too_tall`.
    - Un título no queda solo al pie de una página.
19. **Diseño de página** (`settings` de la versión, validado con zod y en SQL):

    ```text
    {
      "pageSize": "A4" | "LETTER" | "LEGAL",
      "margins": "normal" | "narrow" | "wide",
      "font": "sans" | "serif",
      "fontSize": 10 | 11 | 12,
      "header": { "logo": true, "blockKey": null, "firstPageOnly": false },
      "footer": { "blockKey": null, "pageNumbers": "right", "reference": true },
      "acknowledgementNotice": true
    }
    ```

    Valores:
    - `sans`: familia Helvetica; `serif`: Times. Cada una con regular, negrita, cursiva y
      negrita-cursiva.
    - Márgenes en puntos: `normal` 72 arriba y abajo y 71 a los costados (2,5 cm); `narrow`
      36 en todos los lados; `wide` 72 arriba y abajo y 85 a los costados (3 cm).
    - Títulos: h1 = 1,8 × el tamaño base, h2 = 1,5 × y h3 = 1,25 ×. Interlineado: 1,35.

20. **Membrete y pie:**
    - **Encabezado:** el logo de B9 (alto máximo 36 pt, ancho máximo 160 pt, proporción
      respetada) más un bloque `header` opcional (por ejemplo: razón social, CUIT y domicilio
      escritos en el bloque).
    - **Pie:** un bloque `legal_footer` opcional, la numeración "Página n de N" (dos pasadas: se
      dibuja al final) y una referencia chica con los primeros 8 caracteres del id del documento
      generado, el nombre de la plantilla y la versión (por ejemplo, "Ref. 3f9a1c2e ·
      Constancia de trabajo v3").
    - Los textos fijos del PDF ("Página n de N", "Ref.", el aviso de conformidad, las fechas)
      van en el **idioma del documento**, no en el de la pantalla de quien genera.
    - **Logo:** solo PNG o JPEG (`pdf-lib` no embebe WebP). Con un logo WebP, el membrete sale
      sin logo y la pantalla y la revisión previa avisan (`logo_unsupported_format`): "Subí el
      logo en PNG o JPG en Administración para usarlo en los PDF". No se convierte en el
      servidor.
    - **Aviso de conformidad** (`acknowledgementNotice`, solo en modo firma): una línea final
      fija de i18n, BORRADOR legal: "Documento enviado para conformidad electrónica mediante
      HUMA; la constancia queda en el legajo".
21. **Límites (contra abusos y errores):**
    - 30 páginas por documento (`too_many_pages`).
    - Cuerpo de hasta 50.000 caracteres por idioma y título de hasta 200.
    - Anidamiento de 8 niveles; tablas de hasta 20 columnas y 300 filas.
    - PDF de hasta 10 MB (límite del bucket; un PDF de texto pesa KB).
22. **Metadatos del PDF:** `Title` = título, `Producer`/`Creator` = HUMA, `Subject` = nombre
    de la plantilla y versión, idioma del documento, `CreationDate` = la hora de generación.
    Sin JavaScript, formularios ni adjuntos, y con `useObjectStreams: false` (como la
    constancia de B6). No es PDF/A (fuera de alcance).
23. **Vista previa en dos niveles** (la CSP no deja embeber PDF):
    - **HTML en la app:** una "hoja" con las proporciones de la página, los márgenes, el
      membrete y el pie, **solo con datos de muestra** (los del catálogo de variables y las
      etiquetas de los campos). Lleva el aviso "Vista aproximada: la paginación exacta se ve en
      el PDF". No hay vista HTML con datos reales: mandar los valores de un empleado al navegador
      para armarla sería un camino de datos sin auditoría.
    - **"Descargar PDF de muestra":** el motor real genera el PDF, sin guardarlo en Storage, y
      lo devuelve en base64 (hasta 2 MB). El navegador lo baja como adjunto con un link
      `download` (blob); no se abre en un iframe.
      - **Con datos de muestra:** puede usar el contenido **sin guardar** del editor (el
        servidor lo vuelve a sanear y aplica los límites de la decisión 21). Permiso:
        `templates:view`, o los de generar si es una versión publicada (el diálogo de
        generación de la decisión 26).
      - **Con datos de un empleado:** solo sobre un borrador o una versión **guardados** (así
        `uses_sensitive` sale de la base), con los permisos de generar. Pasa antes por la RPC
        `log_document_preview`, que verifica el permiso y deja `audit_log` (sin valores, con
        `usesSensitive`).
    - Rate limit de 60 por hora por usuario para las dos.
24. **Costura de renderer:** `src/server/pdf/renderer.ts` exporta el tipo `PdfRenderer` (un
    objeto con `render(input: RenderInput): Promise<RenderedPdf>`) con una sola implementación,
    `pdfLibRenderer`. Si algún día se suma Browser Run, entra como otra implementación con su
    PoC y su revisión de seguridad. No se crea nada más ahora.

### D. Generación individual y en lote

25. **En sesión, nunca desde el cron.** La generación corre en server functions con la sesión
    del usuario:
    - `send_document_for_signature` exige `auth.uid()` (y sesión con MFA para owner/admin
      cuando la empresa lo exige, por `private.can_access`), así que un cron con service role
      no la puede llamar sin reimplementar B6.
    - En Free el cron tiene la misma CPU de 10 ms, así que no gana nada.
    - Los valores de los campos a completar llegan con cada pedido y no hace falta guardarlos.
26. **Individual** (desde el legajo): elegir plantilla, idioma, modo (guardar o enviar para
    conformidad), completar los campos, ver la revisión previa, descargar el PDF de muestra y
    confirmar. Va en un solo pedido y sin job.
    - **Sin duplicados por doble clic o reintento:** el diálogo genera un `requestId` (uuid) al
      abrirse y lo manda con el pedido; el servidor lo usa como `generated_documents.id` (la
      referencia impresa). Un segundo pedido con el mismo id choca con la PK: la RPC contesta
      `already_done`, no crea otro documento, link ni mail, y `storeThenCommit` borra el objeto
      subido de más. El botón además queda deshabilitado mientras corre.
    - Rate limit en el servidor: `docgen-one`, 60 por hora por usuario (`consumeRateLimit`), para
      que el modo guardar no sirva para llenar Storage.
27. **En lote** (desde Documentos o desde la plantilla), hasta **200 empleados** por lote
    (mismo tope que B6):
    1. Filtros por área, sede y estado, más selección múltiple.
    2. Valores de los campos: el mismo para todos, o un CSV con `legajo` y las claves de los
       campos (separador `;` o `,`, con BOM tolerado).
    3. **Revisión previa** por empleado (faltantes, caracteres, mail, `exited`) sin mostrar
       valores. `exited` solo bloquea el modo firma: una constancia para un ex empleado en modo
       guardar es un caso normal.
    4. Se crea el job (`create_generation_job`), con un item por empleado `pending`.
    5. El **navegador** procesa los items de a **trozos** (`runGenerationChunkFn`, 5 items por
       pedido por defecto; la PoC calibra el número contra la CPU y las 50 subrequests de Free).
       El navegador manda los ids de los items del trozo con los valores de sus campos; el
       servidor lee los datos de los empleados del trozo **en una consulta por tabla** (no una
       por empleado), baja el logo una vez y **no** usa `sendSoon` en el lote: los mails de
       firma salen con el drenaje del cron (hasta un minuto de demora), porque cada `sendSoon`
       suma unos 4 o 5 subrequests a la misma invocación.
    6. Hay barra de progreso, informe final y "Reintentar fallidos".
    7. El CSV tiene un tope de 1 MB y 200 filas, y se parsea en el navegador; el servidor
       vuelve a validar cada valor con zod en cada trozo.
28. **La pestaña tiene que quedar abierta** mientras corre el lote (unos 2 minutos para 200 a
    0,5 s cada uno; verificar en la PoC). Si se cierra, el job queda con items `pending` y se
    retoma con "Continuar" (los valores del CSV se vuelven a cargar). Un drenaje por cron
    (fire-and-forget) queda como **v2**: necesita un camino con service role que duplique
    partes de B6 y guardar cifrados los valores de los campos (ver "Decisiones tuyas").
    - **Vencimiento del job:** un job abierto con más de 7 días ya no procesa items
      (`job_expired`, lo chequea la RPC con `created_at`, sin cron): la pantalla lo muestra
      vencido y ofrece crear uno nuevo con los pendientes. Si la fecha límite (`dueDate`) del
      modo firma ya pasó al "Continuar", el item falla con `due_date_past` en lugar del `22023`
      genérico de B6.
    - **Versión fija:** los items de un job usan siempre la versión del job, aunque mientras
      tanto se publique otra (la nueva es para jobs nuevos). Si la plantilla se archiva, los
      pendientes fallan con `template_archived`.
29. **Sin duplicados:**
    - Constraint `unique (job_id, employee_id)` en los items.
    - `generated_documents.job_item_id` es `unique`, y el item pasa de `pending` a
      `generated`/`sent` **en la misma transacción** que la RPC que registra el documento. La
      RPC **bloquea el item (`select ... for update`) antes de cualquier otra escritura** (y
      antes de llamar a B6): una segunda llamada concurrente espera y después ve que ya no está
      `pending`.
    - Un reintento o una segunda pestaña no pueden crear otro documento, link ni mail: la
      segunda llamada da `already_done` y el servidor borra el objeto subido de más.
30. **Fallos:**
    - Las RPCs de registro **lanzan** error (rollback completo). El servidor usa
      `storeThenCommit`, que borra el objeto subido si la RPC falla, y después marca el item
      con `mark_generation_item_failed` (llamada aparte, con el código).
    - Para que casi no haya fallos en el envío: antes de renderizar se corren la revisión previa
      y `signature_send_preview`, y en modo firma se excluyen los `exited`.

### E. Firma y legajo

31. **Dos modos de salida:**
    - **Guardar en el legajo (`save`):** el PDF va a `stored_files` en el área `employees`
      (`uploaded_via = 'app'`, `scan_status = 'skipped'` porque lo genera HUMA) y a
      `employee_files` con `source` nuevo **`generated`** en la carpeta de la categoría de la
      plantilla. Se ve en el legajo con la etiqueta "Generado desde plantilla" y se descarga
      con `records:view`, como cualquier archivo del legajo. Exige además `records:edit` o
      `payroll:edit` (decisión 2).
    - **Enviar para conformidad (`sign`):** el PDF va al área `documents`, y la RPC nueva
      `send_generated_document_for_signature` llama a
      **`public.send_document_for_signature` sin cambios**, con un solo destinatario. Así se
      reusa todo B6 (link, mail, OTP, constancia, legajo al firmar) **sin tocar sus funciones**.
      Antes de firmarse, el documento se ve en Documentos (B6) y en "Generados" de la
      plantilla; al firmarse, B6 suma las filas `signature` y `signature_evidence` al legajo,
      como hoy.

    No se cambian `private.register_stored_file`, el check de `uploaded_via` ni el check de
    `document_recipient_id` en `employee_files`. Solo se agrega el valor de enum `generated`.

32. **Un documento B6 por empleado.** Cada PDF es distinto y cada documento apunta a su propio
    `stored_files` (en la base `documents.file_id` **no** es único: solo tiene el índice
    `documents_org_file_idx`; B16 nunca reusa un archivo entre documentos): un lote de firma
    crea N filas de `documents` con un destinatario cada una. Documentos las
    lista como hoy, y en B16 se agrupan por `generated_documents.job_id` en la pantalla
    "Generados". **El agrupamiento de envíos en la pantalla de Documentos es un modelo de lote
    compartido con B15** (ver dependencias): B16 no crea su propio modelo de lote en
    `documents`.
    - **Tope de mails:** B6 encola sin cuota porque un envío tiene como mucho 200 destinatarios.
      Con N llamadas de un destinatario ese tope no aplica, así que la RPC envoltorio suma su
      propio límite por empresa: `docgen:sign:<org>`, **300 por día** con
      `private.rate_limit_hit` (un lote completo más margen). No puede ser más alto que
      `private.email_daily_cap` (500): cada `signature_request`, aunque se encole sin cuota,
      suma al contador diario de la empresa, y pasarlo deja sin mails de invitación,
      recordatorio y plantilla al resto del día (ver "Estado actual").
    - **Proveedor:** el plan gratis de Resend tiene un tope de **100 mails por día para toda la
      cuenta** (`fuentes-externas.md`, verificar). Un lote de firma de más de unas 80 personas
      necesita el plan pago de Resend o repartirse en días: los mails que el proveedor rechace
      se reintentan con el backoff de B4 (hasta unas 15 horas) y después quedan `failed`, con
      el link de firma sin mandar (se puede reenviar desde Documentos). La pantalla del lote lo
      avisa cuando el lote de firma supera 80.
    - Además, el job tiene hasta 200 items y se pueden crear hasta 10 jobs por hora por empresa.

### F. Mejoras del módulo de plantillas (mail)

33. **Bloques reutilizables de empresa** (`template_blocks`), compartidos entre mail y
    documentos:
    - Tipos: `signature` (firma), `legal_footer` (pie legal), `header` (membrete) y `custom`.
      Cada uno con clave (`^[a-z][a-z_]{1,39}$`), nombre y cuerpo HTML saneado.
    - En el editor se insertan como un nodo de bloque atómico `<div data-block="clave"></div>`
      (cambio del sanitizador, decisión 35). Se expanden al renderizar el mail y al generar el
      PDF.
    - Un bloque no puede contener otro bloque, y **solo admite las variables de empresa**
      `empresa`, `razon_social` y `cuit_empresa` (allowlist, no lista negra): lo valida la RPC
      con `private.template_block_variables()`. Dos motivos: editar un bloque nunca mete datos
      de personas en plantillas ya publicadas (ni cambia su `uses_sensitive`), y es el único
      conjunto que completan **los dos** caminos (la cola de mail no conoce `legajo`,
      `antiguedad` ni `fecha_hoy`, y el motor de PDF no conoce `fecha`, `hora` ni los
      `enlace_*` de mail: en el otro camino saldrían vacías).
    - Los bloques son **vivos**: un cambio aplica a los mails y documentos que se generen
      después. El documento ya generado es el registro.
    - Un bloque archivado se renderiza vacío, y el editor avisa.
    - En los mails, para que los pies legales tengan datos, se completan además `razon_social`
      y `cuit_empresa` (datos de empresa, no sensibles). Los bloques y esas dos variables llegan
      al render por la RPC aparte de la decisión 34, no por `email_render_context`.
34. **Columna `body_format`** en `email_templates` (`'text' | 'html'`, no nula) y en
    `document_template_contents` (solo `'html'` en v1).
    - Las filas existentes se completan con el `BLOCK_START` de **hoy** (sin `div`, que todavía
      no existía en ningún cuerpo guardado). El backfill reproduce la detección de hoy: un texto
      viejo que empieza con `<p>` queda como `html`, igual que hoy (sin regresión); la
      ambigüedad se resuelve **de acá en adelante**.
    - Las RPCs aceptan la clave `bodyFormat`, el servidor la fija según el editor, y el render usa
      la columna en vez de adivinar. Si un pedido no trae `bodyFormat` (el Worker viejo durante
      el deploy, que corre después de la migración, o una llamada directa), la RPC la **deriva
      del contenido** con la misma regex del backfill, nunca usa el default `'text'` a ciegas.
      `isHtmlBody` queda como respaldo en el render solo si `email_template_render_extras` no
      trae `bodyFormat` (por ejemplo, si falla).
    - **`email_render_context` no se redefine.** B14 la redefine (prefijo `20270101`) y otros
      bloques en paralelo podrían hacerlo también: dos `create or replace` del mismo cuerpo se
      pisan. B16 usa el patrón de B13 parte C (`leader_alert_render_vars`), que B20 también
      sigue: una RPC aparte, `public.email_template_render_extras(p_id)` (solo `service_role`),
      que `src/server/email/queue.ts` mezcla en `renderContext`.
    - Esa RPC devuelve `bodyFormat`, `blocks` (clave → cuerpo de los bloques usados no
      archivados) y `variables` (`razon_social` y `cuit_empresa`) para los outbox de plantilla
      (`template`, `automation`). Para `template_test` suma `template` (asunto, cuerpo y
      formato), porque `email_render_context` solo carga la plantilla para `template` y
      `automation`. Para cualquier otro kind devuelve `{}`.
35. **Sanitizador y editor** (un solo dueño, esfuerzo alto):
    - `div` solo con `data-block` válido y sin contenido; un `div` sin `data-block` se
      desenvuelve.
    - `hr` con `data-page-break`.
    - En modo mail, los saltos de página y los bloques sin expandir se descartan.
    - Helpers puros `usedBlocks` y `expandBlocks`.
    - En el editor: props opcionales `blocks`, `pageBreaks` y `variableGroups` (variables
      agrupadas, con candado en las sensibles), compatibles con los usos actuales.
    - **Nunca `img` con `src` libre:** el único gráfico es el logo de B9, que pone el motor.
36. **Historial de versiones de mail** (`email_template_versions`): cada alta y cada edición
    guardan una copia (nombre, asunto, cuerpo y formato) en la misma transacción. Se guardan las
    últimas 50 por plantilla y las anteriores se podan (el hecho queda en `audit_log`). Las
    plantillas existentes arrancan con la versión 1. En la pantalla: "Historial" en el editor,
    con vista previa y "Restaurar" (que hace un update y crea una versión nueva).
37. **"Enviarme una prueba":**
    - Manda la plantilla **guardada** solo a la dirección del usuario que la pide, resuelta en
      la RPC desde `auth.uid()`. Nunca a una dirección que mande el cliente.
    - Kind nuevo `template_test`, asunto con "[Prueba] ".
    - Las variables que el servidor puede completar para un miembro salen completas; el resto
      aparece como `[nombre_variable]`.
    - Requiere `templates:edit`, con rate limit `tpl_test:<usuario>` de 10 por hora; cuenta para
      la cuota normal de mails de usuario.
    - En documentos, el equivalente es "Descargar PDF de muestra" (la cola de mails no manda
      adjuntos).
38. **Plantillas de mail en varios idiomas: v2.** Los empleados no tienen idioma preferido
    guardado (`native_language` no es el idioma de comunicación) y cada automatización
    necesitaría una regla de respaldo. En B16 el multi-idioma es solo para documentos.

## Modelo de datos (borrador para la T0)

Migraciones (prefijo asignado `20270103000000`–`20270103099999`):

- `supabase/migrations/20270103000000_doc_templates_enums.sql`: valores de enum, que no se
  pueden usar en la misma transacción en que se agregan.
- `supabase/migrations/20270103000100_doc_templates.sql`: partes A a E y `template_blocks`.
- `supabase/migrations/20270103000200_email_templates_v2.sql`: parte F.

Todas las tablas llevan `organization_id` (FK con `on delete cascade`), FKs compuestas con la
organización, `enable` + `force row level security`, solo políticas de `select`, triggers de
`updated_at` y de "no cambiar de organización" como en B2. Cada RPC lleva
`revoke execute ... from public, anon` (y también `authenticated` en las de solo
`service_role`).

**Privilegios de tablas** (patrón de B13, buddy): `revoke all on <las 8 tablas nuevas> from
public, anon, authenticated, service_role;` y `grant select on <las 8> to authenticated,
service_role;`. El `select` de `service_role` es para `admin:export-org`; incluye
`email_template_versions`, así se exporta como tabla común (sin `viaRpc`) y no hay que
redefinir `public.org_export_email_rows`. Ningún rol de la API tiene insert, update ni delete
(check 3 del lint).

**FKs a `auth.users` en tablas inmutables:** `published_by`, `created_by` y `updated_by` no
llevan `on delete set null` en `document_template_versions` ni en `generated_documents`: ese
`set null` es un `update` que el trigger inmutable rechazaría y haría fallar el borrado de un
usuario de Auth. Opciones (T0 elige y lo deja en el contrato): guardar el uuid **sin FK** (como
dato histórico), o que el trigger deje pasar solo ese `update` de las columnas de usuario a
`null`, como hace `private.signature_evidence_immutable` con `link_id` y `actor` en B6.

```text
-- 20270103000000_doc_templates_enums.sql
alter type public.employee_file_source add value if not exists 'generated';
alter type public.email_kind add value if not exists 'template_test';
create type public.template_block_kind as enum ('signature', 'legal_footer', 'header', 'custom');
create type public.doc_generation_mode as enum ('save', 'sign');
create type public.doc_generation_job_status as enum ('open', 'done', 'cancelled');
create type public.doc_generation_item_status as enum ('pending', 'generated', 'sent', 'failed', 'skipped');

-- 20270103000100_doc_templates.sql
template_blocks        id, organization_id, key text check (key ~ '^[a-z][a-z_]{1,39}$'),
                       kind template_block_kind, name (1..80, sin saltos), body text (1..10000),
                       body_format text not null default 'html' check (body_format = 'html'),
                       archived_at, created_by, updated_by, created_at, updated_at
                       unique (organization_id, id), unique (organization_id, key)
                       select: templates:view o documents:edit

document_templates     id, organization_id, source_key (^[a-z0-9_.-]{1,64}$, null si propia),
                       name (1..120, sin saltos), description (<= 500), category (mismo check de
                       slugs que documents.category), default_locale ('es'|'en'),
                       current_version_id uuid null, archived_at, created_by, created_at,
                       updated_at; unique (organization_id, id)
                       FK compuesta (organization_id, current_version_id) a
                       document_template_versions, agregada después de crear las dos tablas
                       select: templates:view o documents:edit

document_template_versions
                       id, organization_id, template_id (FK compuesta, on delete cascade),
                       version_no integer null (null = borrador), revision integer not null
                       default 1, settings jsonb not null, custom_fields jsonb not null default
                       '[]', uses_sensitive boolean not null default false, published_at,
                       published_by, created_by, created_at, updated_at
                       check ((version_no is null) = (published_at is null))
                       check (private.doc_template_settings_valid(settings))
                       check (private.doc_template_fields_valid(custom_fields))
                       unique (template_id, version_no)
                       unique parcial (template_id) where published_at is null  -- un borrador
                       unique (organization_id, id)
                       trigger document_template_versions_immutable: update o delete de una
                         fila con published_at no nulo → 42501, salvo delete cuando la empresa
                         ya no existe (ver "Inmutables y borrado de empresa"); truncate → 42501
                       select: templates:view, o documents:edit solo si published_at no es nulo

document_template_contents
                       organization_id, version_id (FK compuesta, cascade), locale ('es'|'en'),
                       title (1..200, sin saltos), body text (0..50000),
                       body_format text not null default 'html' check (body_format = 'html'),
                       pk (version_id, locale)
                       trigger: insert/update/delete → 42501 si la versión está publicada,
                         con la misma excepción de empresa borrada; truncate → 42501
                       select: templates:view, o documents:edit solo si la versión está
                         publicada (exists sobre document_template_versions)

generated_documents    id uuid pk (se conoce antes de dibujar, para imprimir la referencia: en
                       el lote lo genera el servidor; en la generación individual es el
                       requestId del diálogo, decisión 26),
                       organization_id, template_id, version_id, locale, employee_id,
                       mode doc_generation_mode, title (1..200), file_id (FK compuesta a
                       stored_files), employee_file_id null (FK compuesta a employee_files),
                       document_id null (FK compuesta a documents), recipient_id null (FK
                       compuesta a document_recipients), job_id null, job_item_id null unique,
                       uses_sensitive boolean, variables text[] (solo claves, <= 60),
                       created_by, created_at
                       template_id sale de la versión (no lo manda el cliente); employee_id,
                         job_id y job_item_id con FK compuesta a la organización
                       check ((mode = 'save') = (employee_file_id is not null))
                       check ((mode = 'sign') = (document_id is not null and recipient_id is not null))
                       trigger inmutable: update o delete → 42501, salvo delete cuando la
                         empresa ya no existe; truncate → 42501
                       índices (organization_id, template_id, created_at desc),
                         (organization_id, employee_id, created_at desc)
                       select: mode 'save' → records:view (el archivo vive en el legajo);
                         mode 'sign' → documents:view o records:view

document_generation_jobs
                       id, organization_id, template_id, version_id, locale, mode,
                       status doc_generation_job_status default 'open', total smallint
                       (1..200), sign_options jsonb ({expiresInDays, dueDate, message}, check
                       de tamaño <= 4096: message admite 2.000 caracteres, como
                       documents.message), created_by, created_at, finished_at, cancelled_at
                       unique (organization_id, id); FK compuesta a la versión
                       select: documents:view

document_generation_items
                       id, organization_id, job_id (FK compuesta, cascade), employee_id (FK
                       compuesta a employees), status doc_generation_item_status default
                       'pending', error_code text check (error_code ~ '^[a-z_]{1,40}$'),
                       attempts smallint default 0 check (between 0 and 5), updated_at
                       unique (job_id, employee_id), unique (organization_id, id)
                       select: documents:view

-- 20270103000200_email_templates_v2.sql
email_templates        + body_format text not null default 'text'
                         check (body_format in ('text', 'html'))
                       backfill: 'html' where body ~* '^\s*<(p|h[1-3]|ul|ol|table|blockquote|hr)[\s>/]'
                         (el BLOCK_START de hoy, sin div: ningún cuerpo guardado tiene bloques)
email_template_versions
                       id, organization_id, template_id (FK compuesta, cascade), version
                       integer, name, subject, body, body_format, created_by, created_at
                       unique (template_id, version); backfill versión 1 de cada plantilla
                       select: templates:view
```

**Inmutables y borrado de empresa.** `public.delete_organization` (B10,
`20261216000000_org_deletion.sql`) borra la empresa y todo lo que cuelga por cascada, en una
sola transacción. Los triggers inmutables de B16 siguen el mismo criterio que
`private.signature_evidence_immutable` (B6) y `private.audit_log_immutable` (B10):

- la excepción depende **solo del estado de la base**: un delete pasa si la fila pertenece a
  una empresa que ya no existe (`not exists` sobre `public.organizations`);
- nunca depende de algo que el que llama pueda fijar (ni GUCs ni parámetros);
- truncate queda siempre bloqueado.

Las FKs entre tablas de la empresa (`generated_documents` → `stored_files`, `employee_files`,
`documents`, `document_recipients`) quedan con la acción por defecto (`no action`, que se
verifica al final de la sentencia), como en B6, para que la cascada no falle por el orden.
`private.org_row_counts` las cuenta sin cambios, porque lee el catálogo.

**Helpers privados** (`20270103000100`):

- `private.doc_template_variable_class(p_key text) returns text`: devuelve `basic`,
  `personal`, `sensitive`, `custom` (prefijo `campo_` con una clave válida) o `unknown` (todo
  nombre fuera del catálogo de la decisión 10).
- `private.doc_template_sensitive_variables()` y `private.template_block_variables()`
  (`empresa`, `razon_social`, `cuit_empresa`, decisión 33). Son listas fijas; T4 escribe la
  gemela en TypeScript, y un test vitest y uno pgTAP comparan cada lado contra la misma lista
  literal de este plan.
- `private.doc_template_check_text(p_title text, p_body text, p_fields jsonb)`: lanza `22023`
  con `unknown_variables`, `restricted_variables_in_title` (variable no `basic` en el título)
  o `undeclared_field` (un `{{campo_x}}` que no está en `custom_fields`). La usan guardar el
  borrador y publicar.
- `private.doc_template_settings_valid(jsonb)` y `private.doc_template_fields_valid(jsonb)`:
  claves permitidas, tipos y valores de las decisiones 13 y 19.
- `private.doc_template_uses(p_text text, p_keys text[]) returns boolean`: busca
  `\{\{\s*(clave)\s*\}\}`.
- `private.require_doc_generation(p_org, p_version, p_mode, p_job_version)` (el último,
  `boolean default false`), que devuelve la fila de `public.document_template_versions` con
  `for share`:
  1. `require_access(documents, edit)`.
  2. `require_access(records, view)`.
  3. En modo `save`, `require_access(array[records, payroll], edit)`, como
     `create_employee_file`.
  4. Que la versión sea de la empresa, esté publicada y sea la vigente de una plantilla no
     archivada. Excepción: con `p_job_version = true` (la RPC ya verificó que `p_version` es la
     del job del item), alcanza con que esté publicada y la plantilla no esté archivada
     (decisión 28, versión fija).
  5. Si `uses_sensitive`, `require_access(records, edit)`.

  `create_generation_job` la llama con su `p_mode`, así nadie crea un lote de guardar que no
  puede terminar. `log_document_preview` sobre el **borrador** no usa este helper (exige
  versión publicada y vigente): hace su propio chequeo con los pasos 1, 2 y 5, más
  `templates:edit` y que el borrador sea de una plantilla de la empresa.

  **Check 6 del lint:** el helper no cuenta como chequeo de permiso porque el lint busca el
  texto literal en cada función pública. Toda RPC pública de B16 empieza con un
  `perform private.require_access(p_org, array['<módulo>']::public.app_module[], '<nivel>')`
  **directo** (en las de generación, `documents` / `edit`) y recién después llama al helper.
  Así también el check 7 (todos los argumentos nulos, otra empresa) da `42501` en la primera
  línea, antes de validar nada.

**RPCs para `authenticated`** (`security definer`, `set search_path = ''`; permiso primero →
fila dentro de la empresa → escritura → `audit_log` en la misma transacción; pasan el check 7
del lint):

```text
-- Plantillas (templates:edit)
create_document_template(p_org, p_fields, p_ip) returns uuid
    -- p_fields = {name, description?, category, defaultLocale}; crea el borrador vacío
    -- (settings por defecto, contenido del idioma por defecto con title = name)
copy_document_template(p_org, p_source_key, p_payload, p_ip) returns uuid
    -- contenido del catálogo de código (el servidor lo manda saneado), como copy_email_template
update_document_template(p_org, p_template, p_fields, p_ip)
    -- metadatos: name, description, category, defaultLocale (no versionados)
save_document_template_draft(p_org, p_template, p_draft, p_expected_revision, p_ip) returns integer
    -- p_draft = {settings, customFields, contents: [{locale, title, body}]}; crea el borrador
    -- desde la versión vigente si no existe (o vacío si nunca se publicó); reemplaza los
    -- contenidos; private.doc_template_check_text por idioma; recalcula uses_sensitive;
    -- revision + 1
publish_document_template(p_org, p_template, p_expected_revision, p_ip) returns integer
    -- exige el contenido del idioma por defecto con cuerpo; vuelve a correr
    -- doc_template_check_text; calcula uses_sensitive; version_no = max + 1;
    -- published_at/by; current_version_id
discard_document_template_draft(p_org, p_template, p_ip)
    -- si la plantilla nunca se publicó, deja un borrador vacío (nunca 0 versiones)
restore_document_template_version(p_org, p_template, p_version, p_expected_revision, p_ip) returns integer
    -- p_expected_revision = la del borrador actual (null si no hay borrador): no pisa en
    -- silencio un borrador que otra persona cambió (stale_revision)
archive_document_template(p_org, p_template, p_archived, p_ip)
upsert_template_block(p_org, p_id, p_payload, p_ip) returns uuid
    -- p_payload = {key, kind, name, body}; la clave no cambia después de crear; rechaza
    -- data-block en el cuerpo y toda variable fuera de private.template_block_variables()
archive_template_block(p_org, p_id, p_archived, p_ip)

-- Las de generación (hasta "Mail v2") empiezan con private.require_access(p_org, documents,
-- edit) directo (check 6) y después usan private.require_doc_generation donde hay una
-- versión. Las de plantillas de arriba y las de mail v2 empiezan con su propio
-- require_access(p_org, templates, edit) directo.

-- Generación (private.require_doc_generation)
log_document_preview(p_org, p_version, p_employee, p_ip)
    -- permiso (p_mode null: no escribe en el legajo) + empleado de la empresa + audit
    -- 'document_template.previewed' {versionId, employeeId, usesSensitive}; sin valores.
    -- Para previsualizar el borrador con datos reales: p_version = el borrador, con
    -- templates:edit además de los permisos de generar; records:edit si el borrador tiene
    -- uses_sensitive (que save_document_template_draft recalcula en cada guardado)
create_generation_job(p_org, p_version, p_locale, p_mode, p_employees uuid[], p_sign_options, p_ip) returns uuid
    -- 1 a 200 empleados de la empresa, sin repetidos; en 'sign', ninguno exited;
    -- rate limit 'docgen:jobs:<org>' 10/h; un item 'pending' por empleado;
    -- audit con cantidades
cancel_generation_job(p_org, p_job, p_ip)                       -- pending → skipped; status 'cancelled'
retry_generation_items(p_org, p_job, p_ip) returns integer      -- failed → pending (attempts < 5)
mark_generation_item_failed(p_org, p_item, p_code, p_ip)        -- solo desde pending; attempts + 1
    -- Las tres: documents:edit + records:view directos, job/item de la empresa, job 'open' y
    -- no vencido (7 días, si no → job_expired); no hace falta la versión ni records:edit
    -- porque no generan nada. p_code con el mismo check que error_code.
register_generated_document(p_org, p_id, p_version, p_locale, p_employee, p_title, p_variables,
                            p_file, p_job_item, p_ip) returns uuid
    -- si p_job_item: bloquea el item (for update) primero; mismo job, versión, modo y
    -- empleado, job abierto y no vencido, item 'pending' (si no → P0001 already_done /
    -- invalid / job_expired); require_doc_generation(.., 'save', p_job_item is not null);
    -- p_id ya usado → already_done (la PK; decisión 26); register_stored_file(área
    -- employees, 'app', solo PDF); employee_files (source 'generated', categoría de la
    -- plantilla, name = título); generated_documents (template_id desde la versión);
    -- item → 'generated'; job → 'done' si no quedan pending;
    -- audit 'document.generated' {templateId, versionNo, employeeId, fileId, sha256, mode,
    -- usesSensitive}
send_generated_document_for_signature(p_org, p_id, p_version, p_locale, p_employee, p_title,
                            p_variables, p_file, p_link, p_sign, p_job_item, p_ip) returns jsonb
    -- mismas reglas de item (bloqueo primero); require_doc_generation(.., 'sign', ..);
    -- empleado exited → P0001 employee_exited (antes de llamar a B6, que daría not_found);
    -- con p_job_item, las opciones de firma salen de sign_options del job y p_sign tiene que
    -- ser null (el cliente no las cambia por item); dueDate vencida → due_date_past;
    -- rate limit 'docgen:sign:<org>' 300/día;
    -- v_res := public.send_document_for_signature(p_org, {name: título, category, message,
    -- dueDate}, p_file, [{employeeId, tokenNonce, tokenHash}], expiresAt, p_ip) (se guarda el
    -- resultado, no perform; expiresAt = now() + expiresInDays días calculado acá, con
    -- expiresInDays entre 2 y 90: margen contra el chequeo "al menos 1 día" de B6, que en
    -- B6 calcula el Worker y la base compara después; inferido de leer el código, verificar
    -- en T1); recipient = el único de v_res.documentId; generated_documents
    -- (sign); item → 'sent'; audit 'document.generated' (con usesSensitive).
    -- Devuelve {documentId, recipientId, outboxIds}

-- Mail v2 (20270103000200)
create_email_template / update_email_template / copy_email_template
    -- create or replace con el cuerpo vigente (20261211000000_email.sql) + clave 'bodyFormat'
    -- en la allowlist ('text' | 'html'; si no viene y viene body, se deriva del contenido con
    -- la regex del backfill) + fila en email_template_versions + poda a 50
send_email_template_test(p_org, p_template, p_ip) returns uuid          templates:edit
    -- destinatario: el miembro que llama (desde auth.uid()); kind 'template_test';
    -- rate limit 'tpl_test:<uid>' 10/h; cuota normal de mails de usuario
email_template_render_extras(p_id) returns jsonb                       solo service_role
    -- función nueva (NO se redefine email_render_context); la mezcla queue.ts en renderContext,
    -- como leader_alert_render_vars (B13 C). Kinds 'template' / 'automation':
    -- {bodyFormat, blocks {clave: cuerpo} de los bloques usados no archivados, variables
    -- {razon_social, cuit_empresa}}; 'template_test': lo mismo + template {subject, body,
    -- bodyFormat}; otro kind: {}. Con template_id nulo (alerta al líder con el mensaje
    -- sugerido de B13 C, kind 'automation'): solo variables. Sin datos de empleado (ya los da
    -- email_render_context)
```

**Rollback y datos existentes:**

- Las migraciones son solo hacia adelante (como todo el repo): los valores de enum agregados
  (`generated`, `template_test`) no se pueden sacar. Revertir B16 es un PR que deja de usar las
  tablas y RPCs nuevas, no un `down`.
- No hay datos que migrar salvo `email_templates.body_format` (backfill con la detección de
  hoy) y la versión 1 de cada plantilla de mail. Ninguna fila existente cambia de contenido.
- El Worker anterior sigue andando contra la base nueva durante el deploy (la migración corre
  antes que `wrangler deploy`): las RPCs de mail aceptan pedidos sin `bodyFormat` y lo derivan
  (decisión 34), y el render viejo ignora la columna.

**Objetos compartidos que B16 reemplaza** (para que el coordinador ordene los bloques: si otro
bloque los redefine antes, T0 y T9 copian el cuerpo más nuevo). Al 2026-12-05 ningún otro plan
redefine las tres RPCs de mail. Ojo con el orden de prefijos: si un bloque con prefijo
**mayor** que `20270103` redefine una de estas funciones y se mergea antes, en un `db reset` su
versión corre después que la de B16 y la pisa; en ese caso la redefinición de B16 tiene que
moverse a una migración nueva con prefijo mayor (lo decide el coordinador).

| Objeto                                                                         | Cuerpo vigente hoy                  | Lo toca |
| ------------------------------------------------------------------------------ | ----------------------------------- | ------- |
| `public.create_email_template`, `update_email_template`, `copy_email_template` | `20261211000000_email.sql`          | T9      |
| `src/server/email/queue.ts` (`renderContext`: se suma una mezcla, como B13 C)  | B13 parte C (también lo toca B20)   | T10     |
| `src/server/email/render.ts` (`template_test` usa `templateParts`)             | PR #59 y B13 parte C                | T10     |
| `public.employee_file_source` (solo se agrega `generated`)                     | `20261221100000_absences_enums.sql` | T1      |
| `public.email_kind` (solo se agrega `template_test`)                           | `20261222000000_buddy_enums.sql`    | T1      |
| `src/lib/email-templates/rich-text.ts` (sanitizador)                           | PR #59                              | T3      |
| `src/components/templates/rich-template-editor.tsx`                            | PR #59                              | T3      |

**No se tocan:** `public.email_render_context` (decisión 34), `send_document_for_signature` y
el resto de B6, `private.register_stored_file`, el check de `stored_files.uploaded_via` y el
check de `employee_files.document_recipient_id`.

## Servidor y pantallas (borrador)

Patrón B2/B6: `src/lib/<dominio>.functions.ts` + `src/server/<dominio>/` +
`src/lib/<dominio>/`.

- **Motor:** `src/server/pdf/`, con `ast.ts`, `parse-html.ts`, `fill-ast.ts`, `winansi.ts`,
  `layout.ts`, `render.ts`, `renderer.ts` e `index.ts` (`renderTemplatePdf`).
- **Puros compartidos:** `src/lib/doc-templates/`, con `types.ts`, `schemas.ts`,
  `variables.ts`, `fill.ts` y `csv-import.ts`, más `queries.ts` y `hooks.ts`.
- **Servidor:** `src/server/doc-templates/`, con `service.ts` (plantillas y bloques), `data.ts`
  (carga de datos con columnas explícitas y descifrado), `generate.ts` (`generateOne`,
  `runChunk`, preview), `catalog.ts` y `errors.ts`.
- **Server functions** (`src/lib/doc-templates.functions.ts`):

  | Función                                                                                                                                                                                                 | Método | Permiso                                                                                               |
  | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------- |
  | `listDocTemplatesFn`, `getDocTemplateFn`, `getDocTemplateVersionFn`, `listTemplateBlocksFn`                                                                                                             | GET    | `templates:view` o `documents:edit`                                                                   |
  | `createDocTemplateFn`, `copyDocTemplateFn`, `updateDocTemplateFn`, `saveDocTemplateDraftFn`, `publishDocTemplateFn`, `discardDocTemplateDraftFn`, `restoreDocTemplateVersionFn`, `archiveDocTemplateFn` | POST   | `templates:edit`                                                                                      |
  | `saveTemplateBlockFn`, `archiveTemplateBlockFn`                                                                                                                                                         | POST   | `templates:edit`                                                                                      |
  | `previewDocPdfFn` (muestra o empleado; devuelve `{fileName, base64, pages, warnings}`; decisión 23)                                                                                                     | POST   | muestra: `templates:view`, o los de generar si es una versión publicada; datos reales: los de generar |
  | `precheckGenerationFn` (por empleado: `missing`, `unsupported`, `noEmail`, `exited`; sin valores ni descifrado; rate limit `docgen-precheck` 60/h por usuario)                                          | POST   | los de generar                                                                                        |
  | `generateDocumentFn` (uno, sin job; `requestId` obligatorio, rate limit `docgen-one` 60/h)                                                                                                              | POST   | los de generar                                                                                        |
  | `createGenerationJobFn`, `runGenerationChunkFn`, `cancelGenerationJobFn`, `retryGenerationItemsFn`                                                                                                      | POST   | los de generar                                                                                        |
  | `getGenerationJobFn`, `listGeneratedDocumentsFn`                                                                                                                                                        | GET    | `documents:view` (la lista del legajo: `records:view`; la RLS filtra por modo, ver el modelo)         |

- **Mail v2:** `listEmailTemplateVersionsFn` y `getEmailTemplateVersionFn` (GET,
  `templates:view`) y `sendEmailTemplateTestFn` (POST, `templates:edit`) en
  `src/lib/email-templates.functions.ts`.
- **Pantallas:**
  - Pestañas nuevas **"Documentos"** y **"Bloques"** en `dashboard.templates.tsx`.
  - Ruta nueva **`/dashboard/document-templates/$templateId`**: editor con idiomas, ajustes de
    página, campos, vista previa, versiones y documentos generados.
  - Diálogo **"Generar documento"** en el detalle del legajo.
  - **"Generar desde plantilla"** (lote) en `dashboard.documents.tsx`.
  - En el editor de mail: "Historial" y "Enviarme una prueba".
- **i18n:** namespaces nuevos `docTemplates` (motor, errores, variables, valores y pantallas) y
  `docGeneration` (diálogos de generación y lote), más claves nuevas en `templates` (editor y
  mail v2) y `email` (`templateTest.*`). Se descubren solos (`src/locales/index.ts`); las claves
  solo se agregan.

## Tareas

### T0. Contrato con prueba de concepto — esfuerzo alto

1. **PoC del motor** (código descartable en el scratchpad, sin archivos de producto):
   - **Dato previo:** si el usuario ya midió la CPU de la constancia de B6 en staging
     (`PENDIENTES-USUARIO.md`, B6), anotarlo primero: es `pdf-lib` real en el Worker real y
     sirve de referencia para leer los números locales.
   - Un render mínimo con `pdf-lib`: párrafos con ajuste de línea, justificado, paginación y
     las **cuatro** variantes de una fuente estándar (regular, negrita, cursiva y
     negrita-cursiva), de tres fixtures (constancia de 1 página, contrato de 3 páginas con
     listas y tabla, y documento de 10 páginas). El contenido de los fixtures queda descrito en
     `docs/B16-DESIGN.md` para que T2 los vuelva a crear en `src/server/pdf/__fixtures__/` (el
     código de la PoC se tira).
   - Medir dentro de `wrangler dev` (workerd) el tiempo de render de cada fixture y de un trozo
     de 5, y si el segundo documento del trozo cuesta menos que el primero (caché de las
     métricas de fuentes a nivel módulo; verificar). Ese número es **solo una aproximación**:
     workerd local no aplica el límite de CPU. La prueba que vale es en staging, con el código
     real, y la hace T13 (la PoC es código descartable y no se despliega).
   - Repetir con `@pdf-lib/fontkit` + Noto Sans en subset: tiempo y aumento del bundle. El
     bundle se mide en una **copia del repo en el scratchpad** (sin tocar el `package.json` del
     repo), comparando el tamaño comprimido de `.output/server` con y sin la fuente, contra el
     límite de tamaño del Worker (3 MB comprimido en Free y 10 MB en Paid, verificar).
   - Confirmar que se embeben un PNG y un JPEG, y que no hay `embedWebp`.
   - **Resultado sí/no**, con números:
     1. ¿3 páginas en ≤ 8 ms en workerd local? Respuesta **provisoria**. Sí → trozo de 1 item
        en Free, a confirmar en T13. No → **B16 requiere Workers Paid** (decisión tuya; se
        construye igual).
     2. ¿Fuente Unicode embebida en ≤ 2× el tiempo y ≤ 1 MB de bundle? Sí → recomendarla como
        opción (decisión tuya). No → WinAnsi con la decisión 16.
     3. El tamaño de trozo (`GENERATION_CHUNK`) contra las 50 subrequests de Free, contando
        todo lo que pasa en la invocación: permisos (`module_permissions`), datos de los
        empleados (una consulta por tabla para todo el trozo), keyring (si hay sensibles), logo,
        y por item la subida a Storage, la RPC y `mark_generation_item_failed` si falla. Sin
        `sendSoon` en el lote (decisión 27); en la generación individual, sumar los 4 o 5 del
        `sendSoon` del mail de firma.
2. Escribir `docs/B16-DESIGN.md`, contra el código del momento:
   - nombres de migraciones, columnas y constraints exactos, y firmas de RPCs y server
     functions;
   - el cuerpo vigente de las RPCs de mail que se reemplazan (`create_email_template`,
     `update_email_template`, `copy_email_template`), y que `src/server/email/queue.ts` sigue
     con el patrón de mezcla de B13 C (B14 y B20 también tocan ese camino);
   - confirmar que `send_document_for_signature` sigue igual (si B15 la cambió o agregó un envío
     por lote con archivo por destinatario, decidir si B16 lo reusa);
   - la forma exacta del árbol `DocBlock` y de `RenderInput`;
   - la lista de **archivos exclusivos por tarea** (la de abajo es el borrador);
   - el punto exacto del legajo donde va el botón (si B22 ya unificó Legajos y Nómina, va en la
     pantalla nueva);
   - cómo se resuelven las FKs a `auth.users` en las tablas inmutables (modelo de datos);
   - la lista literal del catálogo de variables por clase (la usan los tests de paridad de T1 y
     T4).

   Sin código de producto.

**Hecho cuando:** `docs/B16-DESIGN.md` tiene la sección "Resultados de la PoC" con números y
las tres respuestas sí/no, y las decisiones 1 a 38 están confirmadas o desviadas con motivo.

### Parte A. Base, motor, editor y variables (T1 a T4 en paralelo después de T0)

**T1. Migraciones y pgTAP de documentos — esfuerzo alto (no bajar)**

- **Archivos:** `supabase/migrations/20270103000000_doc_templates_enums.sql`,
  `supabase/migrations/20270103000100_doc_templates.sql`,
  `supabase/tests/database/b16_doc_templates.test.sql`,
  `supabase/tests/database/b16_doc_generation.test.sql` y `scripts/org-lifecycle.ts`
  (`EXPORT_TABLES` con scope `org` para las 7 tablas nuevas, sin `viaRpc`; si hace falta, su
  test).
- **Triggers inmutables:** con la excepción por estado de "Inmutables y borrado de empresa"
  (copiar el criterio de `private.signature_evidence_immutable`, no inventar otro mecanismo).
- **Tests de `b16_doc_templates`:**
  1. Aislamiento entre empresas en las 7 tablas.
  2. `select` con `templates:view` ve todo, borrador incluido; con solo `documents:edit` ve las
     plantillas y las versiones **publicadas** con sus contenidos, pero el borrador y su
     contenido dan 0 filas; sin nada, 0 filas.
  3. Todas las escrituras con `view` dan `42501`.
  4. Revisión vieja → `stale_revision`.
  5. Publicar incrementa `version_no` y fija `current_version_id`.
  6. Editar una versión publicada o su contenido → `42501`.
  7. Publicar sin cuerpo en el idioma por defecto → error.
  8. `uses_sensitive` en `true` con `{{cuil}}` en el **cuerpo** del idioma `en` (no el por
     defecto), y en `false` sin variables sensibles; no se puede mandar desde el payload.
     `{{cuil}}`, `{{fecha_nacimiento}}` o `{{campo_x}}` en el **título** →
     `restricted_variables_in_title`; `{{no_existe}}` → `unknown_variables`; `{{campo_x}}` en
     el cuerpo sin declararlo en `custom_fields` → `undeclared_field`; llaves como entidades
     (`&#123;&#123;cuil&#125;&#125;`) no cuentan como variable (no marcan `uses_sensitive`).
  9. `settings` y `custom_fields` inválidos (clave desconocida, dígitos en la clave, más de 20
     campos) → `22023`; cuerpo de más de 50.000 caracteres → `22023`.
  10. Bloques: regex de clave, unicidad, `data-block` adentro → `22023`; `{{cuil}}`,
      `{{nombre}}` o `{{legajo}}` adentro → `22023` (solo `empresa`, `razon_social` y
      `cuit_empresa` pasan); archivar.
  11. Paridad de `private.doc_template_variable_class()` (cada clave del catálogo, más un
      nombre desconocido → `unknown`) y de `private.template_block_variables()` con la lista
      literal de `docs/B16-DESIGN.md`.
  12. `audit_log` en cada escritura, sin el texto del cuerpo.
  13. Privilegios: `authenticated` y `service_role` solo tienen `select` en las 7 tablas; los
      checks 3, 5, 6 y 7 de `00_security_lint` pasan sin agregar excepciones.
  14. RLS de `generated_documents` por modo: con `documents:view` solo, se ven las filas
      `sign` y no las `save`; con `records:view`, las dos.
  15. Si T0 eligió FKs a `auth.users` con `set null`: borrar un usuario de Auth que publicó
      una versión y generó documentos funciona y deja esas columnas en `null`; cualquier otro
      `update` sigue dando `42501`.
  16. Borrado de empresa: `public.delete_organization` sobre una empresa con versiones
      publicadas, contenidos y documentos generados termina sin error y deja 0 filas en las 7
      tablas; un `delete` directo (como dueño de la tabla) de una versión publicada o de un
      `generated_documents` de una empresa que sigue existiendo → `42501`; `truncate` →
      `42501`.
- **Tests de `b16_doc_generation`:**
  1. `register_generated_document` (modo guardar) con solo `documents:edit` → `42501`; con
     `documents:edit` + `records:view` → `42501`; con eso más `records:edit` (o más
     `payroll:edit`) funciona. `send_generated_document_for_signature` con `documents:edit` +
     `records:view` funciona.
  2. Versión sensible sin `records:edit` → `42501`.
  3. Versión de otra empresa, borrador o plantilla archivada → error; empleado de otra
     empresa → error.
  4. Objeto inexistente → `object_mismatch` (con el mismo fixture de Storage que
     `13_files_rpcs`).
  5. Crea `employee_files` con `source = 'generated'`; `generated_documents` es inmutable.
  6. `send_generated_document_for_signature` crea `documents` (`signature_required`), el
     destinatario, el link y el outbox `signature_request`.
  7. `exited` en modo firma → `employee_exited` (en modo guardar funciona); sin mail →
     `recipient_without_email`; item de otro job o empleado → error; segunda llamada con el
     mismo item → `already_done`, sin segundo outbox; segunda llamada individual con el mismo
     `p_id` → `already_done`.
  8. Jobs: más de 200 empleados → `22023`; `cancel` pasa `pending` a `skipped`; `failed` solo
     desde `pending`; `retry` pasa `failed` a `pending`; el job queda `done` al terminar; un
     job con `created_at` de hace 8 días → `job_expired`; con un item de job, `p_sign` no nulo
     → `22023` y las opciones salen de `sign_options`.
  9. Versión fija: con un job abierto sobre la v1, publicar la v2 no frena los items del job
     (siguen con la v1); un pedido individual con la v1 ya no vigente → error.
  10. Rate limit por empresa: el bucket se incrementa (si forzar el límite sale caro, alcanza
      con verificar el contador).
  11. `audit_log` de `document.generated` y `document_template.previewed` con
      `usesSensitive`, sin valores ni título.
  12. Los tests 00 a 37 y los `b13_*` pasan sin cambios.

**T2. Motor de PDF — esfuerzo alto** (procesa HTML de la empresa y define cómo se ve un
documento legal)

- **Archivos:** `src/server/pdf/**` (decisiones 17 a 24) con tests:
  - `parse-html.test.ts`: cada etiqueta de la allowlist, anidamiento, entidades, `data-align`,
    saltos de página y basura (etiquetas sin cerrar, texto suelto, tabla sin filas).
  - `layout.test.ts`: con métricas falsas (ancho = caracteres × tamaño × 0,5) prueba el ajuste
    de línea, la palabra más larga que la línea, el justificado (la última línea no se
    justifica), la paginación, el título que no queda solo, la tabla con encabezado repetido,
    `colspan`, la fila demasiado alta, el límite de 30 páginas y el anidamiento máximo.
  - `render.test.ts`: `PDFDocument.load` del resultado para verificar la cantidad de páginas,
    `Title`, `Producer` y "Página n de N" en cada página (por la cantidad de operaciones de
    texto o un mock de `drawText`), el logo PNG y el JPEG, y que un WebP se omite con
    advertencia.
  - `winansi.test.ts`: la tabla WinAnsi (cp1252) completa, la normalización de la decisión 16
    (NFC e invisibles) y el informe de caracteres no soportados con su código.
  - `fill-ast.test.ts`: un valor con `<b>`, `{{nombre}}` o saltos de línea sale literal; una
    variable fuera del mapa sale vacía; `&#123;&#123;cuil&#125;&#125;` sale como texto aunque
    el mapa tenga `cuil`.
  - Fixtures en `src/server/pdf/__fixtures__/`: los tres que describe `docs/B16-DESIGN.md`
    (la PoC de T0 se tiró; acá se vuelven a escribir).
- **Restricciones:**
  - Sin dependencias nuevas, salvo `@pdf-lib/fontkit` si T0 lo aprobó y vos lo autorizaste.
  - `pdf-lib` con import dinámico.
  - No modifica `src/server/signatures/evidence-pdf.ts`: copia lo que necesite (por ejemplo,
    la lógica de `winAnsiSafe` y `wrapText`) en `src/server/pdf/`.
  - Recibe los textos de i18n como parámetros (`labels`), sin importar locales.
  - **Dueño único de la tabla WinAnsi:** `src/server/pdf/winansi.ts` exporta
    `normalizeDocText(text)` y `unsupportedChars(text)` (puros, sin dependencias de servidor).
    T4 no los importa (va en paralelo): sus funciones reciben el chequeo como parámetro, y T5
    y T6 los conectan.
- **Hecho cuando:** los tres fixtures generan PDFs válidos y los tests pasan.

**T3. Sanitizador, editor y estilos — esfuerzo alto (no bajar)**

- **Archivos:** `src/lib/email-templates/rich-text.ts` (+ `rich-text.test.ts`),
  `src/components/templates/rich-template-editor.tsx`, `src/styles.css` (estilos del bloque,
  del salto de página y de la hoja de vista previa `.doc-sheet`) y `src/locales/{es,en}/templates.ts`
  (claves nuevas del editor: insertar bloque, salto de página, grupos de variables).
- **Cambios** (decisión 35):
  - `TAGS` suma `div: ["data-block"]`; `hr` suma `data-page-break`.
  - `BLOCK_START` suma `div`.
  - `usedBlocks(html)` y `expandBlocks(html, blocks)`: el cuerpo de un bloque se sanea y se le
    sacan los bloques internos. Clave desconocida → vacío.
  - En modo mail se descartan el salto de página y los bloques que no se expandieron.
  - En el editor: nodo `CompanyBlock` (bloque atómico, `<div data-block>`, con caja y nombre
    visible) y nodo `PageBreak`, más las props opcionales `blocks`, `pageBreaks` y
    `variableGroups`. Los usos actuales no cambian.
- **Tests:**
  - Un bloque válido se conserva sin contenido.
  - Una clave inválida desenvuelve el `div`; `onclick` y `style` se descartan; un `data-block`
    con `<script>` adentro del valor no sale.
  - `expandBlocks` no hace recursión.
  - En modo mail no queda ningún `div` ni salto de página.
  - Un cuerpo que **solo** tiene un bloque (por ejemplo, solo la firma) no se trata como
    vacío: hoy `normalizeStoredBody` devuelve `""` cuando `htmlToText` no deja texto, y eso
    haría fallar el guardado (`body` de 1 a 20.000).
  - Los tests actuales siguen verdes.
  - El cuerpo de un mail sin bloques sale **idéntico** al de hoy (regresión).

**T4. Variables, formato y CSV (puros) — esfuerzo medio**

- **Archivos:** `src/lib/doc-templates/{types,schemas,variables,fill,csv-import}.ts` con sus
  tests.
- **Contenido:**
  - `types.ts`: tipos compartidos y `DOC_TEMPLATE_ERROR_STATUS` (códigos de error → HTTP:
    `invalid`, `forbidden`, `not_found`, `stale_revision`, `not_published`, `missing_values`,
    `unsupported_characters`, `too_many_pages`, `layout_failed`, `recipient_without_email`,
    `employee_exited`, `rate_limited`, `encryption_unavailable`, `link_secret_missing`,
    `already_done`, `job_closed`, `job_expired`, `template_archived`, `due_date_past`,
    `decrypt_failed`, `unknown_variables`, `restricted_variables_in_title`,
    `undeclared_field`, `unsupported_characters_in_template`, `layout_row_too_tall`,
    `failed`), con el mismo patrón que
    `src/lib/email-templates/types.ts`. También el tipo `DocTemplateCatalogEntry` (clave,
    categoría, `settings`, `custom_fields` y contenido por idioma), que usan T5 y T6.
  - `variables.ts`: catálogo de la decisión 10 con clase y etiqueta i18n, y
    `classifyTemplate(contents, customFields)` (sensibles, desconocidas, restringidas).
  - `schemas.ts`: zod de `settings`, `custom_fields`, borrador y valores de los campos por tipo.
  - `fill.ts`: `buildVariableValues(data, {locale, timeZone, today, labels})` con el formato de
    la decisión 15 (solo arma las claves de las clases habilitadas: sin `uses_sensitive`, ni
    DNI ni CUIL), y `findMissing` / `findUnsupported(values, unsupportedChars)` (sin devolver
    valores; el chequeo de caracteres llega como parámetro, ver T2).
  - `csv-import.ts`: `parseGenerationCsv(text, fields, roster)` con BOM, `;` o `,`, comillas,
    legajo inexistente, legajo repetido, campo requerido vacío y tipo inválido. Topes: 200
    filas y 1 MB. Los mensajes de error dicen fila y columna, nunca el valor.
  - Opcional: monto en letras (es/en).
- **Tests:** casos borde de fechas (29/2, zona horaria), antigüedad menor a un año, CUIL con y
  sin guiones, moneda, CSV de Excel en español (con `;`), y paridad del catálogo con la lista
  literal de `docs/B16-DESIGN.md` (la misma que usa el pgTAP de T1). `classifyTemplate` marca
  como restringida en el título toda variable que no sea `basic`.

### Parte B. Servidor y catálogo

**T5. Servidor de plantillas y generación — esfuerzo alto** (después de T1, T2, T3, T4 y T6)

- **Archivos:** `src/lib/doc-templates.functions.ts`,
  `src/server/doc-templates/{service,data,generate,errors}.ts` (+ tests),
  `src/lib/doc-templates/{queries,hooks}.ts` y `src/locales/{es,en}/docTemplates.ts` (crea el
  namespace con las secciones `pdf`, `errors`, `variables` y `values`).
- **Contenido:**
  - Server functions de la tabla de arriba, con zod que contesta 400 `invalid` y los permisos
    en el servidor antes de cada RPC: `requireModule` sobre el primer módulo y `meets` para
    cada módulo adicional que se exige **a la vez** (`requireModule` con dos módulos es OR).
  - `data.ts` lee con el cliente del usuario y **listas de columnas explícitas**:
    `employee_roster`, `employee_personal` (solo `nationality` y `phone`; el mail personal sale
    de `employee_roster`), `employee_sensitive` (solo `document_type`, `document_number` y
    `cuil`, y solo si `uses_sensitive`) y `organizations`. Lee todos los empleados de un trozo
    en **una consulta por tabla** (`in (...)`). Si la fila sensible volvió, recién ahí carga
    el keyring con la clave secreta (`getOrgKeyring(createAdminClient(), ...)`, como
    `getEmployeeDetail`) y descifra con `openSensitiveRow`; un campo en `opened.errors` →
    `decrypt_failed`. Baja el logo de `org-branding` una vez por pedido (sin seguir
    redirects, hasta 512 KB) y verifica los magic bytes de PNG/JPEG.
  - La revisión previa (`precheckGenerationFn`) usa `data.ts` **sin** descifrar: para DNI y
    CUIL solo mira si la columna es nula (decisión 11).
  - `generate.ts` exporta cuatro funciones:
    - `generateOne(ctx, input)`, con `input` = `requestId` (individual) o `jobItemId` (lote),
      `versionId`, `locale`, `mode`, `employeeId`, `values`, `sign` y `allowBlank`. Hace
      revisión → render → subida con `storeThenCommit` (área `employees` en `save`,
      `documents` en `sign`) → RPC. El `ValidatedUpload` se arma a mano (`id` = uuid nuevo del
      archivo, `bytes`, `mime: "application/pdf"`, `ext: "pdf"`, `originalName` =
      `sanitizeFileName(título, "pdf")`, `sizeBytes`, `sha256Hex`, `scanStatus: "skipped"`),
      como `src/server/signatures/evidence.ts`.
    - En `sign`, `generateOne` usa `newDerivedLink("signature", secret)`. En la generación
      individual hace `sendSoon` del outbox; en el lote **no** (decisión 27, lo drena el
      cron). Sin `LINK_SIGNING_SECRET` → `link_secret_missing`.
    - `runChunk` recibe los ids de los items y sus valores, procesa hasta `GENERATION_CHUNK`
      con presupuesto de tiempo, marca los fallidos con `mark_generation_item_failed` y
      devuelve el estado por item.
    - `previewPdf` aplica `consumeRateLimit` (scope `docpdf-preview`, 60 por hora por usuario)
      y, con datos reales, llama antes a `log_document_preview`. Con datos de muestra acepta el
      contenido sin guardar (lo vuelve a sanear y aplica los límites); con datos reales, solo
      un `versionId` guardado (decisión 23).
    - Antes de publicar, `service.ts` corre `normalizeDocText` + `unsupportedChars` de T2
      sobre título y cuerpo de cada idioma (`unsupported_characters_in_template`).
  - Logs solo con `doctemplates.<código>` e ids.
- **Tests:**
  - `data.test.ts`: los `select` no incluyen `bank_*`, `tax_id`, `emergency_contacts`,
    `gender`, `gender_other`, `exit_type`, `exit_reason`, `rehire_eligible`, `has_children`
    ni `children_count`; sin `uses_sensitive` no se consulta `employee_sensitive` ni el
    keyring; la revisión previa nunca llama a `openSensitiveRow`.
  - `generate.test.ts`, con dependencias falsas: faltantes bloquean salvo `allowBlank`;
    `decrypt_failed` bloquea aunque haya `allowBlank`; versión sensible sin `records:edit` →
    403 antes de leer datos; `documents:edit` sin `records:view` → 403 (el AND); `already_done`
    borra el objeto; una RPC que falla borra el objeto y marca el item; el trozo respeta el
    presupuesto y no llama a `sendSoon`; la generación individual en firma llama a `sendSoon`
    una vez.
  - `previewPdf` sin permiso → 403; con datos reales y contenido sin guardar → 400.

**T6. Catálogo de modelos HUMA — esfuerzo bajo** (después de T2, T3 y T4, en paralelo con T1;
antes de T5, porque `copyDocTemplateFn` importa `catalog.ts`)

- **Archivos:** `src/server/doc-templates/catalog.ts` (+ `catalog.test.ts`).
- **Contenido:** los 7 modelos de la decisión 8 en es/en, con `settings` y `custom_fields`, y
  texto BORRADOR marcado `DRAFT_LEGAL`.
- **Tests:** cada cuerpo sale igual después de `sanitizeTemplateHtml`, usa solo variables del
  catálogo o de sus campos, los títulos usan solo variables `basic`, los textos fijos pasan
  `unsupportedChars` de T2 (por eso va después de T2), y no hay claves repetidas.

### Parte C. Pantallas

**T7. Pantallas de plantillas de documentos y bloques — esfuerzo medio** (después de T5 y T6;
es la **única tarea que agrega rutas**)

- **Archivos:**
  - `src/routes/dashboard.templates.tsx` (solo las pestañas "Documentos" y "Bloques", que
    montan componentes);
  - `src/routes/dashboard.document-templates.$templateId.tsx` y `src/routeTree.gen.ts`;
  - `src/components/doc-templates/**`, salvo `generate/**`;
  - claves nuevas en `src/locales/{es,en}/docTemplates.ts`.
- **Pantallas:**
  - **Lista:** nombre, categoría, idiomas, versión vigente, "borrador sin publicar", cantidad
    generada y modelos HUMA sin adoptar, con el aviso legal.
  - **Editor:**
    - metadatos;
    - pestañas por idioma ("Agregar inglés");
    - título con variables;
    - editor con bloques, saltos de página y variables agrupadas (las sensibles con candado y
      el aviso "requiere permiso de edición de legajos para generar");
    - panel de diseño de página (decisión 19);
    - editor de campos a completar;
    - vista previa HTML `.doc-sheet` **solo con datos de muestra** (decisión 23);
    - "Descargar PDF de muestra" con datos de muestra (contenido sin guardar) o de un empleado
      (solo con el borrador guardado y si tiene los permisos de generar; si hay cambios sin
      guardar, el botón pide guardar primero);
    - Guardar borrador (con estado sucio y aviso al salir);
    - Publicar, con la confirmación "La versión N queda fija; lo ya generado no cambia";
    - Descartar borrador, Historial con "Restaurar como borrador", y la sección "Documentos
      generados".
  - **Bloques:** lista, alta y edición con el editor (sin bloques; solo las variables
    `empresa`, `razon_social` y `cuit_empresa`), archivar con aviso si está en uso.
  - Sin `templates:edit`, todo en solo lectura.
  - **Estados vacíos y de error:** lista sin plantillas (ofrece los modelos HUMA), plantilla sin
    versión publicada ("Publicá una versión para poder generar"), sin bloques, error de carga
    con "Reintentar", y los errores de la base (`stale_revision`,
    `restricted_variables_in_title`, `unknown_variables`,
    `unsupported_characters_in_template`) con su texto i18n junto al campo que los causa.
  - **Móvil:** la lista y la vista de solo lectura se usan en pantalla chica; el editor y el
    panel de diseño se apilan en una columna y no rompen el layout (no tiene que ser cómodo
    editar un contrato en el teléfono, pero sí revisar y descargar).
  - Textos solo por i18n en es y en (claves nuevas, paridad).
- **Prueba en el navegador** con los tres perfiles del brief, en escritorio y en el preset
  móvil.

**T8. Generación desde legajo y Documentos — esfuerzo medio** (después de T5; en paralelo con
T7)

- **Archivos:**
  - `src/components/doc-templates/generate/**` (diálogo individual y asistente de lote:
    selección, campos o CSV, revisión previa, progreso, informe, reintentar y continuar);
  - `src/locales/{es,en}/docGeneration.ts` (namespace nuevo);
  - `src/lib/files/{types,mapping}.ts` (+ test), solo para sumar `generated` a
    `EMPLOYEE_FILE_SOURCES` (si no, `mapping.ts` lo muestra como `record`);
  - **cambios mínimos** en `src/routes/dashboard.records.tsx` y
    `src/routes/dashboard.documents.tsx`: un botón y el montaje diferido del diálogo, menos de
    20 líneas por archivo, porque B19 y B22 van a reestructurar esas pantallas. En
    `dashboard.records.tsx` entra también la etiqueta "Generado desde plantilla" en el ternario
    de origen que hoy usa `records.folder.source*`; la clave nueva va en `docGeneration.ts`
    (así T8 no toca `src/locales/{es,en}/records.ts`).
- **Comportamiento:**
  - El botón aparece solo con `documents:edit` + `records:view`. Las plantillas sensibles se
    muestran deshabilitadas sin `records:edit`, con el motivo. El modo "Guardar en el legajo"
    aparece deshabilitado sin `records:edit` ni `payroll:edit`, con el motivo; queda "Enviar
    para conformidad".
  - En modo firma se pide el vencimiento (por defecto 30 días, entre **2** y 90, como margen
    contra el chequeo de mínimo 1 día de B6; ver la RPC), con el aviso de B6 "El documento no
    se puede cambiar después de enviarlo".
  - El diálogo individual genera su `requestId` al abrirse y deshabilita "Generar" mientras
    corre (decisión 26).
  - El asistente de lote avisa si un lote de firma supera 80 personas (tope diario del plan
    gratis de Resend, decisión 32), muestra un job vencido (más de 7 días) como tal y ofrece
    crear uno nuevo con los pendientes.
  - **Estados vacíos y de error:** sin plantillas publicadas ("Pedile a quien administra las
    plantillas que publique una"), filtros sin empleados, CSV con errores (fila y columna,
    sin valores), todos los empleados descartados por la revisión previa, y cada código de
    error del item con su texto i18n en el informe.
  - **Móvil:** el diálogo individual funciona en pantalla chica; el asistente de lote se
    puede usar pero avisa que la pestaña tiene que quedar abierta (en el teléfono, bloquear
    la pantalla suele cortar el proceso y queda "Continuar").
- **Prueba en el navegador** con los tres perfiles del brief, en escritorio y en el preset
  móvil.

### Parte F. Mejoras de plantillas de mail

**T9. Migración de mail v2 y pgTAP — esfuerzo alto (no bajar)** (después de T1; en paralelo
con T2 a T8)

- **Archivos:** `supabase/migrations/20270103000200_email_templates_v2.sql`,
  `supabase/tests/database/b16_email_templates_v2.test.sql` y `scripts/org-lifecycle.ts` (suma
  `email_template_versions` con scope `org` y sin `viaRpc`, porque tiene `select` para
  `service_role`; si T1 sigue abierta, coordinar el orden).
- **Tests:**
  1. Backfill de `body_format` (HTML → `html`, texto → `text`).
  2. Alta y edición con `bodyFormat`; un valor inválido → `22023`; las claves desconocidas
     siguen rechazadas; un alta o una edición del cuerpo **sin** `bodyFormat` deriva el
     formato del contenido (un cuerpo `<p>…` queda `html`, no el default `text`).
  3. Versiones: el alta da la versión 1, cada edición suma 1, 52 ediciones dejan 50; RLS por
     `templates:view` y por empresa; `authenticated` y `service_role` solo tienen `select`
     en `email_template_versions` (la exporta `admin:export-org` sin `viaRpc`).
  4. `send_email_template_test`: solo con `templates:edit`; un outbox al mail del que llama con
     kind `template_test`; el undécimo en la hora → `rate_limited`; no hay forma de mandarlo a
     otro.
  5. `email_template_render_extras`: para un outbox `template` devuelve `bodyFormat`, solo los
     bloques usados y no archivados, y `razon_social` / `cuit_empresa`; para `template_test`
     suma la plantilla; para un `automation` sin `template_id` (alerta al líder de B13 C)
     devuelve solo las variables; para un outbox `signature_request` devuelve `{}`; `authenticated` →
     `42501` (solo `service_role`). `email_render_context` no cambia (su definición sigue
     siendo la de la última migración que la redefinió).
  6. Los tests 21 a 23 y `b13_*` siguen verdes.

**T10. Servidor y pantalla de mail v2 — esfuerzo medio** (después de T3, T7 y T9)

- **Archivos:**
  - `src/lib/email-templates.functions.ts`, `src/server/email/templates/service.ts` (+ test);
  - `src/server/email/queue.ts` (`renderContext` llama a `email_template_render_extras` para
    los kinds de plantilla y mezcla el resultado, junto a la mezcla de B13 C; + test). Es un
    subrequest más por mail de plantilla en el drenaje del cron (hoy hasta 50 mails por tick,
    `src/server/cron/jobs.ts`): anotar en el reporte si conviene bajar `maxEmails` en Free;
    no se llama para los demás kinds;
  - `src/server/email/{render,context}.ts` (+ tests: bloques expandidos, `bodyFormat` manda
    sobre la detección, `template_test` usa `templateParts`, prueba con `[variable]`, asunto
    con "[Prueba]");
  - `src/lib/email-templates/{types,hooks,variables}.ts` (`SERVER_VARIABLES` y
    `TEMPLATE_VARIABLES`, la lista que ve el usuario en el editor, suman `razon_social` y
    `cuit_empresa`);
  - `src/routes/dashboard.templates.tsx` (historial, "Enviarme una prueba", bloques en el
    editor de mail);
  - claves nuevas en `src/locales/{es,en}/templates.ts` y `src/locales/{es,en}/email.ts`
    (`templateTest.*`, etiqueta del historial de envíos).
- **Prueba en el navegador** y con Mailpit.

### Cierre

**T11. Prueba de punta a punta — esfuerzo medio**

Con stack privado, Mailpit y la empresa de demo:

1. Adoptar "Constancia de trabajo", agregar inglés, poner logo PNG y pie legal, y publicar la
   v1.
2. Descargar el PDF de muestra y verificar membrete, "Página 1 de 1" y referencia.
3. Generar uno desde el legajo en modo guardar: aparece en la carpeta con "Generado desde
   plantilla" y se descarga.
4. Adoptar el contrato modelo, cargar `campo_remuneracion` y publicar con `{{cuil}}` en el
   cuerpo: un usuario sin `records:edit` lo ve deshabilitado y una llamada directa da 403.
   Poner `{{cuil}}` o `{{campo_remuneracion}}` en el título → error al guardar. Doble clic en
   "Generar" (o repetir el pedido con el mismo `requestId`) → un solo documento.
5. Lote de 12 empleados en modo firma con CSV (uno sin mail y uno con un carácter fuera de
   WinAnsi caen en la revisión previa).
6. Cerrar la pestaña a mitad del lote, volver y hacer "Continuar": no hay duplicados (contar
   `documents` y outbox).
7. Firmar uno por `/sign/<token>` y ver la constancia en el legajo.
8. Editar y publicar la v2: los ya generados siguen apuntando a la v1. Generar la versión en
   inglés: "Page 1 of 1" y la fecha en inglés aunque la pantalla esté en español.
9. Logo WebP → aviso.
10. En mail: "Enviarme una prueba", historial y restaurar, un bloque de firma en una plantilla
    de mail y en un documento, y archivar el bloque.
11. `admin:export-org` incluye las tablas nuevas.

Todo con los tres perfiles del brief. El reporte lleva evidencia.

**T12. Revisión de seguridad — dos agentes en paralelo, esfuerzo alto (no bajar)**

- **Enfoque 1, datos y permisos:**
  - Fuga de valores sensibles o de los campos a completar en `audit_log`, `email_outbox`,
    `params`, logs, errores, la respuesta de la revisión previa o la lista de generados.
  - Generar una plantilla sensible sin `records:edit` por cualquier camino: RPC directa,
    `uses_sensitive` falseado, bloque editado después de publicar, borrador con datos reales,
    llaves codificadas como entidades (`&#123;&#123;cuil&#125;&#125;`).
  - Valores restringidos en columnas legibles: el título (decisión 7) en `generated_documents`,
    `documents.name`, `employee_files.name`, `stored_files.original_name` y el mail de firma.
  - El keyring se carga solo después de que la RLS devolvió la fila sensible, y la revisión
    previa no descifra.
  - Privilegios de las tablas nuevas (solo `select`) y el check 6 del lint sin excepciones.
  - Escribir en el legajo (modo guardar) sin `records:edit` ni `payroll:edit`, y leer un
    borrador con solo `documents:edit`.
  - Los triggers inmutables: que la excepción de empresa borrada no se pueda provocar desde
    afuera.
  - Escritura cruzada entre empresas en todas las RPCs.
  - Columnas de más en `data.ts`.
  - Inmutabilidad de versiones publicadas y de `generated_documents`.
  - Descargas: archivos generados solo por la capa de B3, y la vista previa sin URL estable.
  - El PDF de muestra con datos reales siempre auditado.
- **Enfoque 2, motor, lote y firma:**
  - HTML hostil en plantillas y bloques (XSS en la vista previa HTML, `data-block`
    malformado, anidamiento profundo, tablas gigantes, 30 páginas) y valores hostiles (saltos,
    caracteres de control, `{{`) en campos y en datos del empleado.
  - El valor nunca se interpreta como HTML ni como variable.
  - DoS de CPU por documento y por trozo.
  - Duplicados por reintentos, doble clic (`requestId`) o dos pestañas (documentos, links,
    mails), incluido el bloqueo del item antes de llamar a B6.
  - El tope de mails por empresa en modo firma frente al "sin cuota" de B6 y al tope diario
    de `private.email_daily_cap`.
  - Bloques con variables fuera de la allowlist de empresa.
  - Destinatarios correctos (siempre `private.employee_mail` de B6).
  - "Enviarme una prueba" no se puede dirigir a otro.
  - Objetos huérfanos en Storage.
  - El logo bajado sin seguir redirects y con verificación de magic bytes.

**T13. Cierre — coordinador**

> **Estado 2026-12-10:** smoke en local hecho y motor medido en Node (constancia 2,2 ms,
> contrato de 3 páginas 10,9 ms, primer PDF del proceso unos 180 ms). Falta medir `exceededCpu`
> en staging ([`CIERRES-2026-12-10.md`](./CIERRES-2026-12-10.md), secciones 3 y 4).

Checks, `db reset` + `test db` + `db lint` en stack privado, `docs/DATA.md` (tablas nuevas,
política de variables, `body_format`), `docs/B16-DESIGN.md` con los desvíos, tachar B16 en
`docs/plan/README.md` (la fila de B16 ya está en la tabla de bloques), PR, merge y smoke test en staging como admin
(detrás de Access). El
smoke test incluye la **medición definitiva de CPU**: una constancia, un contrato de 3 páginas
y un trozo de lote reales, sin `exceededCpu` en el `outcome` del evento (`wrangler tail` o los
logs del Worker); el resultado confirma o corrige la respuesta provisoria de T0. Anotar
en `PENDIENTES-USUARIO.md` las decisiones abiertas de la tabla de abajo.

## Paralelismo y orden

```text
T0 (contrato + PoC)
 ├─ T1 (DB documentos) ──────┬─ T9 (DB mail v2) ──────────────────┐
 ├─ T2 (motor) ──────────────┤                                    │
 ├─ T3 (sanitizador/editor) ─┤                                    │
 └─ T4 (variables/CSV) ──────┴─ T6 (catálogo) ─ T5 (servidor) ─┬─ T7 (pantallas, rutas) ─ T10 (mail v2 UI)
                                                               └─ T8 (generación)        │
                                                                                         └─ T11 → T12 → T13
```

- T1, T2, T3 y T4 tienen archivos exclusivos y van a la vez.
- T9 arranca cuando T1 está en la rama (`template_blocks` y los enums).
- T6 necesita T2, T3 y T4 (corre mientras sigue T1). T5 necesita T1 a T4 y T6.
- T7 y T8 van a la vez: solo T7 agrega rutas, y cada una tiene su namespace (`docTemplates` /
  `docGeneration`).
- T10 va después de T7, porque las dos tocan `dashboard.templates.tsx`.

## Dependencias con otros bloques

- **B6 (hecho):** B16 reusa `send_document_for_signature`, `/sign/$token`, el OTP, la
  constancia y el legajo al firmar, sin cambiar nada. Si B6 cambia de firma, T0 lo revisa.
- **B15 Recibos con firma masiva:**
  - Comparte el problema de "un PDF distinto por empleado" y de agrupar N `documents` de un
    mismo envío en la pantalla de Documentos. Tiene que haber **un solo modelo de lote**, no
    dos, y **el dueño es B15**: su T1 crea `document_batches` (con `kind`) + `documents.batch_id`.
    B16 no crea modelo de lote en `documents`; su `job_id` es solo de generación. Con el orden
    recomendado (B16 antes que B15), los envíos de firma de B16 se listan en Documentos sin
    agrupar hasta que B15 cree `document_batches`; ahí la T1 de B15 (o una tarea chica) los
    agrupa con `kind = 'generated'` desde `generated_documents.job_id`.
  - Si B15 agrega una RPC de envío por lote con archivo por destinatario, la T0 de B16 evalúa
    usarla en lugar de la envoltura de a uno, siempre que respete el tope de mails por empresa.
    B15 propone un helper de despacho reusable (`private.payslip_issue_link` y el patrón de
    `private.payslip_dispatch`): si entra antes, B16 lo reusa; si B16 entra antes, B15 reusa la
    envoltura de B16.
  - B15 cambia RPCs de B6 y `authorize_file_download`; B16 no toca ninguna de las dos: solo
    llama a `send_document_for_signature`. Si B15 entra antes, la T0 de B16 vuelve a verificar
    su comportamiento (permisos, cuota y mails) para documentos sin lote.
  - B15 redefine `private.email_daily_cap` (500 **más** los `signature_*` del día): cuando entre,
    los mails de firma de B16 dejan de comerse el tope de 500 de la empresa. El tope propio de
    300 firmas por día de la decisión 32 queda igual (conservador); su T0 puede revisarlo.
  - La tabla de objetos compartidos de B15 anota a B16 en `private.register_stored_file`, el
    check `stored_files_object_path_layout` y `email_run_automations`: B16 **no** los redefine
    (usa `register_stored_file` tal cual, con las áreas y rutas de hoy).
- **B17 Feriados y convenios colectivos:** guarda el convenio y la categoría del empleado
  (`employee_labor_agreements.category`, decisión 25 de B17). Se suman como variables `basic`
  (`convenio`, `categoria_convenio`) leyendo `getEmployeeRegimeFn`, sin migración salvo la
  lista SQL de clases. B17 también propone la "notificación de vacaciones con 30 días de
  anticipación" (art. 154 LCT) como plantilla, con período, días, inicio y fin: entra como
  campos a completar o como variables nuevas, según quién llegue primero. Hasta entonces son
  campos a completar.
- **B19 Legajo con línea de tiempo:**
  - Muestra la fuente `document_generated` ("Documento generado: título, plantilla vN")
    leyendo `generated_documents` con `records:view` (la RLS es por modo: `save` con
    `records:view`, `sign` con `documents:view` o `records:view`; `records:view` ve los dos),
    nunca `audit_log`, y no duplica el `file_added` del `source`
    `generated`. Con el orden recomendado (B16 antes que B19) la suma la T6 de B19; si B19
    llegara antes, B16 la agrega en `src/lib/timeline/sources.ts` y `permissions.ts`. B16 no escribe `employment_lifecycle_events`. Las
    dos tareas tocan el detalle del legajo: el cambio de B16 es un botón aislado (T8).
  - B19 crea `employee_compensations` (cifrada, `payroll:edit`). Eso habilitaría una variable
    de remuneración en el futuro, con una clase nueva que exija `payroll:edit` (como
    `sensitive` exige `records:edit`). No entra en B16: hasta entonces la remuneración es un
    campo a completar (`campo_remuneracion`).
- **B20 Pulsos de onboarding y buddy automático:** podría generar sola una carta de bienvenida
  o un acuerdo al ingresar. Eso necesita el camino por cron con service role (v2 de la decisión
  28). B16 deja `generateOne` como función de servicio reusable. B20 también extiende el render
  de mails con una RPC aparte mezclada en `queue.ts`, como B16: si van juntas, T10 y la tarea
  de B20 coordinan el orden de las mezclas en `renderContext` (son independientes por kind).
- **B22 Unificación de Legajos y Nómina:** el diálogo "Generar documento" es un componente
  aparte montado con menos de 20 líneas en `dashboard.records.tsx`. B22 crea
  `/dashboard/people` y `/dashboard/people/$employeeId` (y redirige `/dashboard/records` y
  `/dashboard/payroll`), y reserva el botón de B16 en `src/components/person/person-actions.tsx`.
  Si B22 entra antes, T0 mueve el punto de montaje ahí y T8 no toca `dashboard.records.tsx`. Si
  B22 cambia los permisos `records` y `payroll`, las verificaciones de B16 (`records:view`,
  `records:edit`, y `records:edit` o `payroll:edit` para guardar) se adaptan al resultado.
- **B14 Autoservicio de ausencias:**
  - Redefine `email_render_context` (prefijo `20270101`, ramas `portal_invitations` y
    `absence_action_links`). B16 **no** la redefine (decisión 34), así que no hay conflicto de
    cuerpos, sea cual sea el orden.
  - Una "constancia de licencia" se puede armar como plantilla con campos a completar.
- **B21 Passkeys y SSO:** sin dependencia. La generación corre en sesión, así que respeta el MFA
  de owner/admin que exija B21.
- **B18 Mapa de cobertura:** sin relación.
- **B10:** cifrado (sin `DATA_MASTER_KEY`, las plantillas sensibles fallan cerradas), export de
  empresa (tablas nuevas) y textos legales.

## Decisiones tuyas

| Decisión                                                                                                                                                | Por defecto si no decidís                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Motor de PDF: `pdf-lib` propio o Browser Run                                                                                                            | `pdf-lib` propio (costo cero, datos en el Worker); Browser Run solo si un cliente necesita más fidelidad         |
| **Workers Paid** (USD 5/mes, verificar): casi seguro necesario para generar, en lote y probablemente también de a uno (CPU de 10 ms en Free); PoC y T13 | Se construye igual; en staging la generación puede fallar sin Paid                                               |
| Fuente Unicode embebida (Noto Sans + `@pdf-lib/fontkit`, dependencia nueva) si la PoC da bien                                                           | No: fuentes estándar y bloqueo de caracteres fuera de WinAnsi (decisión 16)                                      |
| Variables sensibles (DNI, CUIL) en plantillas (el PDF queda con esos datos en claro en Storage, como un DNI escaneado del legajo)                       | Permitidas solo para quien tiene `records:edit`, solo en el cuerpo (nunca en el título)                          |
| Guardar un documento generado en el legajo con solo `documents:edit` + `records:view` (amplía quién escribe en el legajo)                               | No: guardar exige `records:edit` o `payroll:edit`, como subir un archivo hoy; enviar para conformidad no         |
| La pestaña tiene que quedar abierta durante el lote; drenaje por cron como v2 (camino con service role + valores cifrados)                              | Pestaña abierta con "Continuar" (decisión 28)                                                                    |
| **Quién firma por la empresa** un contrato: B6 solo registra la conformidad del empleado                                                                | El documento sale emitido por la empresa sin firma del empleador; firmarlo por fuera queda a cargo de la empresa |
| Bloque de firma con **imagen de firma escaneada**                                                                                                       | No en v1 (una imagen no es firma; riesgo de falsificación); consultarlo con tu abogado                           |
| Textos de los modelos HUMA (contrato, teletrabajo, confidencialidad) y aviso de conformidad (con tu abogado)                                            | BORRADOR marcado `DRAFT_LEGAL`; bloquea ofrecer los modelos a clientes, no el desarrollo                         |
| Certificado de trabajo del art. 80 LCT (con remuneraciones y aportes; la Ley 27.802 permite ponerlo a disposición en ARCA)                              | Fuera de alcance: no hay sueldos en la base; solo la constancia de trabajo simple                                |
| Plantillas de mail en varios idiomas                                                                                                                    | v2 (decisión 38)                                                                                                 |
| Historial de versiones de mail: cuántas guardar                                                                                                         | Las últimas 50 por plantilla                                                                                     |
| Tope de documentos con firma por empresa y por día (no puede pasar el tope diario de mails de la empresa, 500)                                          | 300 por día; 200 por lote; 10 lotes por hora                                                                     |
| Plan pago de Resend para lotes de firma de más de unas 80 personas por día (el gratis tiene 100 mails por día por cuenta, verificar)                    | No: el lote avisa y los mails que no salen se reintentan y después se reenvían desde Documentos                  |
| Documento con DNI/CUIL enviado para conformidad: quién lo descarga desde Documentos (fix de seguridad, `20270114000000`)                                | Solo con `records:view` además de `documents:view` (alcance del legajo, como el guardado y la copia firmada)     |
| Nombre de la persona en el título guardado (`generated_documents.title` es inmutable) tras un cambio de identidad (B19, decisión 9)                     | Se mantiene (decisión 7); redactarlo queda pendiente (ver `PENDIENTES-USUARIO.md`)                               |
| Anular o reemplazar un documento generado por error (hoy B3 no permite borrar archivos del legajo y `generated_documents` es inmutable)                 | Fuera de B16: se corrige generando uno nuevo; el de error queda en el legajo (ver "Fuera de alcance")            |

## Fuera de alcance

- Importar plantillas desde Word (DOCX) o exportar a DOCX.
- Imágenes dentro del cuerpo (solo el logo de B9).
- Firma del empleador con certificado o firma digital, y estampar la firma del empleado sobre
  el PDF (B6 guarda una constancia aparte y el documento es inmutable).
- Lógica condicional o bucles en plantillas (`{{#si}}`, tablas de datos repetidos).
- PDF/A y verificación pública por QR.
- Renderer con Browser Run (solo queda la costura).
- Generación automática por eventos (B20, v2).
- Idioma por empleado dentro de un mismo lote.
- Plantillas de mail en varios idiomas (v2).
- Adjuntar el PDF a un mail.
- Certificado del art. 80 LCT.
- Anular, reemplazar o borrar un documento generado por error. Hoy no hay forma de sacar un
  archivo del legajo (B3) y `generated_documents` es inmutable; en modo firma se puede cancelar
  el pedido con lo que ya tiene B6. Para la rectificación del art. 16 de la Ley 25.326 queda
  generar uno nuevo; un "anulado" con motivo es un pendiente para un bloque futuro.
- PDF etiquetado para lectores de pantalla (`pdf-lib` no genera PDF con etiquetas de
  accesibilidad).
- Vista previa HTML con datos reales (decisión 23).

## Fuentes

Las fuentes nuevas de este bloque (no están en `fuentes-externas.md`, salvo donde se aclara):

- **Cloudflare Browser Run** (nombre nuevo de Browser Rendering; verificar el nombre y los
  links, porque la documentación aparece bajo las dos rutas, `browser-rendering` y
  `browser-run`):
  - Precios: en Free, 10 minutos de navegador por día y 3 navegadores concurrentes; en Paid,
    10 horas por mes incluidas, después USD 0,09 por hora y USD 2 por navegador concurrente
    extra. Las Quick Actions (como `/pdf`) se cobran solo por horas de navegador. Fuente:
    [Pricing](https://developers.cloudflare.com/browser-rendering/pricing/).
  - Límites: Free, 1 pedido de Quick Actions cada 10 s; Paid, 30 por segundo y 200
    navegadores concurrentes. Fuente:
    [Limits](https://developers.cloudflare.com/browser-rendering/limits/).
  - Endpoint `/pdf`: acepta `html` o `url`, `pdfOptions` (`format`, `margin`), `headerTemplate`
    y `footerTemplate` con `pageNumber`/`totalPages`, y se puede llamar desde un Worker con
    binding sin token (verificar la API exacta). Fuente:
    [PDF endpoint](https://developers.cloudflare.com/browser-rendering/rest-api/pdf-endpoint/).
  - Para desarrollo local con navegador real hace falta `"remote": true` en el binding.
    Fuente:
    [PDF generation](https://developers.cloudflare.com/browser-run/how-to/pdf-generation/).
- **Límites de Workers** (la CPU de Free ya figura en `fuentes-externas.md`, sección
  Cloudflare): CPU de 10 ms en Free y hasta 5 min en Paid (30 s por defecto); 50 subrequests
  por invocación en Free y 10.000 en Paid (**verificar**: el tope de Paid cambió en el último
  año); 128 MB de memoria; `waitUntil` hasta 30 s, y lo que corre en `waitUntil` cuenta para la
  misma invocación; tamaño del Worker de 3 MB comprimido en Free y 10 MB en Paid
  (**verificar**). Fuente: [Limits](https://developers.cloudflare.com/workers/platform/limits/).
- **Resend, plan gratis:** 3.000 mails por mes con tope de 100 por día (ya en
  `fuentes-externas.md`, sección Mail). Importa para los lotes de firma (decisión 32).
- **pdf-lib:** las fuentes estándar solo cubren WinAnsi; para Unicode hay que embeber una
  fuente con `@pdf-lib/fontkit`; las imágenes se embeben con `embedPng` y `embedJpg` (no hay
  WebP; verificar en la versión instalada, 1.17.1). Fuentes:
  [README](https://github.com/Hopding/pdf-lib) y [sitio](https://pdf-lib.js.org/).
- **Ley 27.802 de Modernización Laboral** (BO 06/03/2026; `fuentes-externas.md` ya la cita para
  recibos, arts. 38 y 40; acá se suma lo del certificado de trabajo):
  - Según el resumen de EY, permite recibos digitales con firma digital o electrónica como
    constancia de entrega, y da por cumplido el certificado de trabajo con su puesta a
    disposición física o digital (incluso en la web de ARCA).
  - **Verificar** los artículos en el texto oficial antes de usarlos en textos de producto.
  - Fuentes:
    [EY](https://www.ey.com/es_ar/technical/tax/tax-alerts-argentina/promulgacion-ley-27802-modernizacion-laboral) ·
    [Boletín Oficial](https://www.boletinoficial.gob.ar/detalleAviso/primera/339128/20260306).
- **Ley 27.555 (teletrabajo):** base del modelo "Acuerdo de teletrabajo". Verificar el texto
  vigente y su reglamentación con tu abogado.
  [InfoLEG / Argentina.gob.ar](https://www.argentina.gob.ar/normativa/nacional/ley-27555-341093)
  (verificar el link).
- **Ley 25.506 (firma electrónica y digital):** ya citada en `B6-firma.md`; B16 no cambia el
  encuadre de B6.
- **Ley 25.326 (protección de datos personales):** art. 2 (definición de "datos sensibles",
  que no son DNI ni CUIL), art. 9 (seguridad), art. 10 (confidencialidad) y art. 16
  (rectificación y supresión). Orientativo: verificar el texto vigente y el alcance con tu
  abogado.
  [InfoLEG](https://servicios.infoleg.gob.ar/infolegInternet/anexos/60000-64999/64790/texact.htm)
  (verificar el link).
