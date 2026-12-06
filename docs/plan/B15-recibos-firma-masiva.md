# B15. Recibos de sueldo con firma masiva

**Objetivo:** que RRHH suba **un PDF grande con todos los recibos del período** (o un ZIP con un
PDF por empleado), que HUMA **separe y asigne cada recibo a su empleado por el CUIL** que trae
impreso, que RRHH **revise la asignación** (asignados, sin asignar y ambiguos) antes de mandar
nada, y que cada recibo salga por el **flujo de conformidad de B6** (link personal, código por
mail, constancia en PDF) en forma masiva. Además: un **panel de cumplimiento por período**
(firmados, pendientes, rechazados, firmados en papel), **recordatorios escalonados**, reenvío y
**escalamiento al líder** de quien no firmó.

Los recibos ya vienen **firmados digitalmente por el sistema de liquidación del cliente**. HUMA
no firma el recibo: solo registra la **conformidad (o el rechazo) del empleado** con firma
electrónica propia (decisión de B6, sin certificador licenciado).

**Depende de:** B3 (capa de archivos), B4 (cola de mails, links derivados y cron), B6 (firma
electrónica propia: `signature_links`, código, constancia; ya está en `develop`), B9 (pantalla
de permisos por módulo), B10 parte B (índice ciego y cifrado de datos sensibles) y parte C
(antivirus y copia de Storage a R2).
**Rama:** `feat/b15-payslips` (una sola).
**Migraciones:** prefijos `20270102000000` a `20270102099999` (asignados a este bloque).

Como B5 a B8 y B13, este bloque arranca con una **prueba de concepto** (P0) y una tarea de
**contrato** (T0) que fija archivos, nombres y firmas exactas contra el código del momento. Las
decisiones y el modelo de datos de abajo son los que la T0 tiene que respetar.

## Estado actual (relevado el 2026-12-05 sobre `develop`, commit `64da1d7`)

- **B6 está hecho** (`20261219000000_signatures_enums.sql`, `20261219000100_signatures.sql`,
  `20261219000200_signatures_hardening.sql`; contrato en `docs/B6-DESIGN.md`).
  - `send_document_for_signature` crea **un** `documents` con **un** archivo y hasta 200
    `document_recipients`: todos reciben **el mismo PDF**. Para recibos hace falta un archivo
    distinto por persona.
  - Rechaza empleados `exited` (`e.stage <> 'exited'`), y la liquidación final va justamente a
    egresados.
  - `src/server/signatures/service.ts` (`sendDocumentForSignature`) deriva un link por
    destinatario con `newDerivedLink("signature", secret)` y manda en el momento los primeros 20
    mails (`SEND_NOW_MAX`); el resto sale con el cron.
  - `signature_sign` inserta una `org_notifications` `document_signed` (módulo `documents`) y
    encola un `signature_receipt` **por cada firma**. `signature_resolve` no dice qué tipo de
    documento es.
  - El texto de consentimiento (`src/lib/signatures/consent.ts`, versión
    `CONSENT_VERSION = "2026-12-v1"`) habla de conformidad con la "recepción y contenido" del
    documento.
- **Permisos de documentos:** `documents_select` y `document_recipients_select` piden
  `documents:view`. `authorize_file_download` (versión vigente en
  `20261219000200_signatures_hardening.sql`) deja bajar el PDF de **cualquier** destinatario con
  `documents:view` (`p_kind = 'document_recipient'`); la constancia y el escaneo en papel piden
  `documents:edit`, y `signature_events_select` también pide `documents:edit` (endurecimiento).
  `private.sig_link_info` (el resumen del link que usa `document_rows`) tiene `documents:view`
  **fijo** en su `where`. No existe ninguna columna de salario, pero **sí hay archivos con
  sueldos**: `employee_files_select` pide solo `records:view` sin mirar la categoría, así que los
  recibos subidos a mano al legajo (categoría `payslips` o `compensation`) ya los ve cualquiera
  con `records:view`. Con recibos masivos, cualquiera con `documents:view` vería además los
  sueldos de toda la empresa.
- **Nombre de descarga:** `authorize_file_download`, `signature_view_document` y `document_rows`
  devuelven `stored_files.original_name`, que es inmutable (`stored_files_guard`) y hoy sale del
  nombre que manda el navegador (`sanitizeFileName` en `validateUpload`).
- **Firma (texto de consentimiento):** `signature_sign` y el check de
  `signature_consents.consent_version` exigen `^[0-9]{4}-[0-9]{2}-v[0-9]+$`, y el texto tiene que
  incluir los primeros 16 caracteres del SHA-256 del documento. `document_recipients_terminal`
  impide cualquier cambio a un destinatario `signed`, `declined`, `signed_offline` o `cancelled`
  (solo se puede adjuntar la constancia una vez). `cancel_document` solo acepta `pending`.
- **Notificaciones:** `org_notifications_select` filtra por `module`. El popover
  (`src/components/notifications-popover.tsx`) solo sabe mostrar `preboarding_submitted`:
  `ORG_NOTIFICATION_KINDS` (`src/lib/files/types.ts`) no incluye `document_signed` ni
  `document_declined`, y `toOrgNotificationRow` (`src/lib/files/mapping.ts`) descarta las filas
  de otros tipos. Hoy los avisos de B6 se guardan pero no se ven.
- **Categoría de recibos:** ya existe `payslips` en `documents.category`, en
  `employee_files.category` y en `src/lib/doc-categories.ts` ("Recibos de Sueldo"). No hay nada
  más de recibos.
- **Lista de Documentos:** `listDocuments` (`src/server/documents/service.ts`) lee
  `document_rows` con tope `DOCUMENTS_CAP = 5000`. 500 recibos por mes lo llenan en 10 meses.
- **Archivos (B3):**
  - El límite de **10 MiB por archivo** está en cuatro lugares: `MAX_FILE_BYTES`
    (`src/lib/files/limits.ts`), el bucket `org-files` (`file_size_limit`),
    `stored_files.size_bytes` y el guard de request (`src/upload-guard.ts`,
    `MAX_UPLOAD_REQUEST_BYTES` = 10 MiB + 256 KiB).
  - `validateUpload` (`src/server/files/upload.ts`) chequea tamaño, magic bytes y SHA-256 y
    llama al antivirus. `storeThenCommit` (`src/server/files/service.ts`) sube y, si la RPC
    falla, borra el objeto.
  - Áreas de `file_area`: `employees`, `documents` y `org_resources` (B13). La versión vigente
    de `private.register_stored_file` y del check `stored_files_object_path_layout` está en
    `20261222000100_buddy.sql`. No hay políticas de Storage para usuarios: solo la service role
    escribe. La descarga es una URL firmada de 60 s (`signDownload`), como adjunto.
  - **No existe ningún job que borre objetos huérfanos ni borradores**: el cron
    (`src/server/cron/jobs.ts`) no tiene esa entrada, aunque comentarios de B3 y B6 lo nombran.
    `removeObject` es "mejor esfuerzo": si falla, solo deja un log y el objeto queda para siempre.
  - `stored_files_select` cubre solo las áreas `employees` (`records:view`) y `documents`
    (`documents:view` o `records:view`); los archivos `org_resources` no se leen por REST.
  - `stored_files` se puede borrar desde una RPC (patrón `remove_buddy_kit_file` de B13), pero
    `employee_files` no tiene ningún camino de borrado.
- **Antivirus (B10 C3):** `src/server/files/scanner.ts` (no-op sin `AV_SCANNER_URL`),
  `record_file_scan`, el re-escaneo `files.scan_pending`. Un archivo `pending` no se descarga
  (`file_pending_scan`), y `signature_view_document` devuelve `file_unavailable`.
- **Cifrado (B10 parte B):**
  - `employee_sensitive.cuil` está cifrado (sobre `v1.`) y **no tiene índice ciego**
    (`docs/B10-ENCRYPTION.md` §3: "El CUIL no lleva índice en esta versión").
  - El documento sí: `document_hmac` = HMAC con la clave de índice de la empresa
    (`src/server/crypto/blind-index.ts`). `src/server/people/document-search.ts` ya busca por
    documento (`documentHashes`, `findEmployeesByDocument`, con `records:edit`). `documentHashes`
    calcula un HMAC por tipo (`""`, `dni`, `passport`, `other`): 4 por número.
  - El CUIL se guarda normalizado sin guiones, pero el check de la base todavía acepta texto plano
    `^\d{2}-?\d{7,8}-?\d$` (fase 1 de B10). Para descifrar: `openSensitiveRow` + `keyLookup`
    (`src/server/crypto/sensitive.ts`), que dejan pasar el texto plano heredado.
  - Ya existe `isValidCuil` (módulo 11) en `src/lib/people/schemas.ts`, y otro validador de CUIT
    en `src/lib/admin/schemas.ts`. `organizations.tax_id` guarda el CUIT de la empresa con 11
    dígitos y **puede ser null**.
  - `employees.external_ref` existe pero es la clave del seed de demo (`E-1042`,
    `scripts/seed-guard.ts`): no sirve como legajo del sistema de liquidación.
- **Legajo:** `employees.file_number` lo asigna HUMA con una secuencia por empresa
  (`private.assign_file_number`) y no se puede cambiar (`forbid_file_number_change`). Puede no
  coincidir con el legajo del sistema de liquidación del cliente.
- **Personas:** `employees.stage` (`upcoming_hire | onboarding | active | offboarding | exited`),
  `exit_date`, `manager_id` y `contract_type` (`employee`, `contractor`, `fixed_term`,
  `internship`, `other`). `private.employee_mail(org, id, personal_first)` elige el mail laboral o
  el personal.
  `private.can_view_people` (versión vigente en `20261221100100_absences.sql`) lista los módulos
  que dejan leer `employees`.
- **Matriz de permisos:** un módulo nuevo tiene que sumarse también a `private.matrix_modules()` y
  `private.valid_permission_matrix()` (vigentes en `20261221100100_absences.sql`; la segunda la
  usan el check `invitations_module_permissions_valid` y las RPCs de invitación y permisos). Sin
  eso, guardar `payslips` en una invitación da `22023`. Los presets (`src/lib/admin/permission-presets.ts`)
  llenan la matriz con `MATRIX_MODULES`: `read_only` pone `view` en todo, incluido `records`.
- **Mail (B4):**
  - El drain manda **50 mails por tick para todas las empresas juntas**
    (`drainOutbox(..., { maxEmails: 50 })`). `email_claim_batch` es FIFO por `next_attempt_at`:
    1.000 mails encolados juntos demoran unos 20 minutos todo lo que venga después, de cualquier
    empresa. Las invitaciones, el código de firma (OTP) y el pedido de B6 usan `sendSoon` (envío
    inmediato con `waitUntil`) y no esperan al drain; las plantillas y los recordatorios sí.
  - `sendSoon` suma unos 4 subrequests por mail (claim, contexto, Resend, marcar enviado): 20
    envíos inmediatos en un request ya pasan los 50 subrequests de Workers Free (verificar;
    afecta también a B6).
  - `private.email_daily_cap` devuelve 500. `email_enqueue` cuenta **todos** los mails del día
    UTC de la empresa, aunque se hayan encolado sin cuota.
  - La automatización `document_reminder` (versión vigente de `email_run_automations` en
    `20261222000100_buddy.sql`) recuerda a **todo** destinatario pendiente, con cuota.
  - B13 parte C dejó un patrón para no redefinir `email_render_context`: una RPC propia de
    variables (`leader_alert_render_vars`) que `src/server/email/queue.ts` mezcla al renderizar.
- **CSP** (`src/security-headers.ts`, todavía en Report-Only): no hay `worker-src`, y
  `script-src` usa `'strict-dynamic'`.
- **Dependencias:** `pdf-lib` ya está (B6). No hay `pdfjs-dist` ni librería de ZIP.
- **Export de empresa** (`scripts/org-lifecycle.ts`): `org-lifecycle.test.ts` exige que toda
  tabla pública esté en `EXPORT_TABLES` o en `EXCLUDED_TABLES`. El ZIP **no tiene zip64**
  (`ZIP_MAX_BYTES` = 4 GiB, `ZIP_MAX_ENTRIES` = 65.535): con recibos, una empresa de 500 personas
  pasa ese tope en 2 o 3 años (unos 12.000 archivos y 2 GB por año, entre recibos y constancias).
  `scripts/delete-org.ts` borra Storage por prefijo `{org}/`, así que cubre el área nueva.
- **Workers** (página de límites consultada el 2026-12-05):
  - Free tiene 10 ms de CPU por request y 50 subrequests; Paid, 30 s por defecto y 10.000.
  - Memoria: 128 MB por isolate. Cuerpo de request: 100 MB en Free y Pro. Hasta 6 conexiones
    salientes simultáneas por request.
  - Script: 64 MiB sin comprimir. Las rutas se renderizan en SSR, así que un `import()` dinámico
    dentro de un componente de ruta puede terminar igual en el bundle del Worker (Vite SSR lo
    empaqueta como chunk aunque nunca se ejecute): hay que medirlo.
  - Workers Paid sigue pendiente (`PENDIENTES-USUARIO.md`). **B15 asume Paid**: la asignación
    (HMAC y descifrado) y el despacho pasan los 10 ms y los 50 subrequests de Free.
- **Supabase:** el plan Pro incluye 100 GB de Storage (`fuentes-externas.md`). Recibos y
  constancias suman unos 2 GB por año cada 500 personas.

## Marco legal (notas para tu abogado; el diseño no depende de su respuesta)

- **Res. 346/2019 (MTEySS):**
  - Permite recibos digitales y exige que el empleador los firme **digitalmente** y que también
    los firme el trabajador ("tanto por él como por el trabajador"), con la opción de **firmar
    en disconformidad**.
  - El sistema tiene que permitirle al trabajador **guardar y conservar una copia**.
  - Habla de firma **digital**, no de firma electrónica simple. HUMA usa firma electrónica
    para el trabajador. **Verificar con tu abogado.**
- **Ley 27.802** (BO 06/03/2026):
  - **Art. 38** (nuevo art. 139 LCT): la entrega puede hacerse por "el sistema que permita su
    firma de manera digital o electrónica como constancia de entrega".
  - **Art. 39** (nuevo art. 140 LCT): el recibo tiene que llevar el **CUIT del empleador**
    (inc. a) y el **CUIL del trabajador** (inc. b). Esto es lo que hace confiable la asignación
    automática por CUIL de este bloque.
  - **Art. 40** (nuevo art. 143 LCT): se conservan **2 años** (obligaciones laborales) y **10
    años** (previsionales); los digitalizados valen igual que el papel.
- **Cómo conviven la Res. 346/2019 y la Ley 27.802 no está confirmado** (ya figura en
  `fuentes-externas.md`). Tampoco se leyó el anexo del **Decreto 407/2026** (modelo de recibo).
  Hasta que tu abogado responda, HUMA no tiene que decir que su conformidad **reemplaza** la
  firma del recibo: es una **constancia de entrega y conformidad** (texto en BORRADOR).
- **Dividir un PDF firmado digitalmente invalida esa firma.** Si el sistema de liquidación firma
  el archivo grande entero, cada recibo separado pierde la firma del empleador. El camino que la
  conserva es el ZIP con un PDF firmado por empleado, que HUMA guarda **byte a byte** (decisión
  10).
- Los recibos tienen datos de remuneración: tratamiento con finalidad acotada (Ley 25.326). Los
  mails a líderes llevan solo nombres (decisión 42).

## Decisiones (vinculantes para el contrato)

> **Nota de coordinación (vinculante):** el modelo de lote es fijo y lo crea la T1 de este
> bloque: tabla genérica `document_batches` (`kind` = `payslip` o `generated`) con
> `documents.batch_id`, y `payslip_batches` como extensión 1:1. Donde este plan dice
> `payslip_batch_id` (en `documents`, `document_recipients`, `document_rows`, triggers o filtros),
> leé `batch_id`, y donde la FK apunta a `payslip_batches`, apunta a `document_batches`. Ver
> "Dependencias con otros bloques", B16.

### A. Lote y período

1. **La unidad es el lote** (`payslip_batches`). Cada lote tiene:
   - período: mes, guardado como el primer día;
   - tipo: `monthly`, `sac`, `vacation`, `final`, `bonus` u `other`;
   - etiqueta ("Noviembre 2026");
   - nombre visible para el empleado ("Recibo de sueldo – Noviembre 2026", editable);
   - mensaje y fecha límite, opcionales.

   Puede haber varios lotes por período (complementarios, correcciones).

2. **Un documento de B6 por empleado.** Cada recibo es un `documents` con **su propio
   archivo**, `category = 'payslips'` (siempre; la decisión 34 depende de eso) y **un solo**
   `document_recipients`, marcado con `documents.payslip_batch_id`. No se cambia el modelo de B6
   (un documento = un archivo). Se reusa entero lo que ya funciona: el link, el código, la
   constancia, los estados, los eventos y el legajo.
3. **Estados:**
   - Lote: `draft` → `sending` → `sent`, más `cancelled`.
   - Ítem: `ready`, `dispatched`, `failed` (con `error_code`) y `replaced`.
   - Recibo: el `document_recipients.status` de B6, que sigue siendo **la única fuente de
     verdad** (`pending | signed | declined | cancelled | signed_offline`, más los derivados
     `expired` y `evidence_pending`).
4. **Sumar y reemplazar después de enviar:**
   - A un lote enviado se le pueden sumar recibos (ingresos tardíos): vuelve a `sending`.
   - Un recibo **pendiente o rechazado** se puede reemplazar y se crea un ítem nuevo con
     `replaces_item_id`:
     - **pendiente:** se cancela el destinatario anterior (`status = 'cancelled'`, link
       revocado, evento `cancelled`), como `cancel_document`;
     - **rechazado:** el destinatario **queda `declined`** (`document_recipients_terminal` no
       deja cambiarlo); solo se revoca el link (evento `link_revoked`) y el ítem pasa a
       `replaced`.
   - Un recibo **firmado** no se reemplaza: la corrección va en un lote nuevo de tipo `other`.
     Si lo firmó **la persona equivocada**, se anula (decisión 55).
5. **Egresados y contratistas:**
   - **Elegible** = de la empresa, `hire_date` ≤ último día del período y (`stage <> 'exited'`
     o `exit_date` ≥ último día del período − 120 días). Una sola función,
     `private.payslip_eligible(p_org, p_employee, p_period)`, la usan todas las RPCs.
   - Se aceptan empleados `exited` cuya `exit_date` cae dentro de los **120 días** anteriores
     al fin del período (liquidación final, SAC proporcional). Para ellos el mail va primero al
     personal: `employee_mail(org, id, true)`, también al reemitir el link (B6 usa el laboral
     primero: ver T2).
   - `contract_type = 'contractor'` muestra un aviso en la revisión (no suelen tener recibo),
     pero no se bloquea.

### B. Lectura y división en el navegador

6. **Todo el análisis del archivo grande ocurre en el navegador de RRHH: el archivo grande nunca
   llega al servidor.**
   - Por qué no en el servidor: el límite de 10 MiB está en cuatro lugares, y un Worker (128
     MB, 10 ms de CPU en Free, 50 subrequests) no puede abrir un PDF de 100 MB.
   - Al servidor solo viajan (a) los **identificadores** de cada ítem, para asignarlo, y (b)
     **cada recibo ya separado** (≤ 10 MiB), por la capa de B3, un request por recibo.
7. **Tres entradas:**
   - (a) un PDF único con todos los recibos, que se **divide**;
   - (b) un ZIP con un PDF por empleado;
   - (c) varios PDFs elegidos a la vez.

   En (b) y (c) cada PDF se sube **tal cual**, sin volver a guardarlo, y así conserva la firma
   digital del sistema de liquidación y su SHA-256.

8. **Librerías:** dependencias nuevas, **solo del cliente**, con import dinámico desde la
   pantalla del asistente.
   - `pdfjs-dist` (Apache-2.0, versión ≥ 4.2.67) para extraer texto y renderizar miniaturas.
   - `pdf-lib` (ya está) para dividir.
   - `fflate` (MIT, verificar) para el ZIP.

   Nada de esto tiene que entrar al bundle del Worker: el import va detrás de un guard de
   cliente (`if (import.meta.env.SSR) return` o equivalente que Vite elimine en el build del
   servidor), y T5 compara el tamaño de la salida del servidor de `bun run build` antes y
   después. Las versiones 5.x de pdf.js piden navegadores recientes (verificar el mínimo en la
   versión elegida): la T0 lo anota y el asistente muestra un aviso si falta una API.
   **Descartado en v1:** extraer en el Worker con
   `unpdf` (PDF.js serverless, unos 1,4 MB y CPU por encima de los 10 ms de Free). Queda como
   verificación futura del lado del servidor (decisión 20).

9. **Configuración obligatoria de pdf.js:**
   - Opciones: `isEvalSupported: false` (mitiga CVE-2024-4367, que ejecutaba JS desde un PDF
     con fuentes armadas), `enableXfa: false` y `disableFontFace: true`.
   - El worker de pdf.js (`pdf.worker.min.mjs`) se sirve desde el mismo origen, con
     `new URL(..., import.meta.url)`; nunca desde un CDN. Lo mismo para los CMaps, las fuentes
     estándar y cualquier `.wasm` que pida la versión elegida (`cMapUrl`,
     `standardFontDataUrl`): copiados al build y servidos desde `'self'`, o desactivados si P0
     muestra que no hacen falta para extraer texto (verificar en P0).
   - La división con `pdf-lib` corre en un **Web Worker propio**, para no congelar la pantalla.
   - CSP: sumar `worker-src 'self'`. Hoy no está y la directiva cae en `script-src`, que usa
     `'strict-dynamic'`; si eso habilita o no un worker del mismo origen es lo que **verifica
     P0** con el CSP en modo enforce.
10. **Un PDF único con firma digital no se divide.**
    - Detección: anotaciones con `fieldType === "Sig"` en pdf.js y, de respaldo, `/ByteRange` en
      los bytes.
    - La pantalla lo explica: "Este PDF tiene firma digital y dividirlo la invalida. Pedile al
      sistema de liquidación un ZIP con un PDF firmado por empleado".
    - El ZIP no tiene esta restricción. El lote guarda `source_signed`, con un check que impide
      `source_signed and source_kind = 'split_pdf'`. Permitirlo con aviso es decisión tuya.
11. **PDF sin texto (escaneado):**
    - Se detecta porque las páginas no traen texto, y se avisa: "parece escaneado".
    - Los ítems quedan "sin asignar" y se pueden asignar **a mano**, página por página.
    - OCR: fuera de alcance (futuro). Lo mismo pasa con fuentes sin mapa `ToUnicode`, que dan
      texto ilegible. P0 mide cuántas veces pasa con PDFs reales.
12. **PDF protegido:**
    - Con contraseña de apertura: no soportado; la pantalla lo dice.
    - Con contraseña solo de permisos: se lee igual. Si `pdf-lib` no puede dividirlo, la
      pantalla dice "subilo como ZIP".
13. **Límites** (constantes en `src/lib/payslips/limits.ts`; P0 los confirma **midiendo en el
    límite**, no por debajo: si 3.000 páginas o 150 MB no entran en memoria o en tiempo, el
    límite baja a lo medido). Cada PDF separado o extraído se guarda en memoria como `Blob`, no
    como `Uint8Array` retenido (el navegador puede llevar los `Blob` a disco), y el análisis
    **nunca** se guarda en `localStorage` ni IndexedDB:

    | Qué              | Límite                                                                                                                                                           |
    | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
    | PDF único        | 150 MB y 3.000 páginas                                                                                                                                           |
    | ZIP              | 300 MB y 2.000 entradas; 600 MB descomprimido en total y 10 MiB por entrada. Se controla **mientras** se descomprime: el tamaño declarado puede faltar o mentir. |
    | Ítem             | 10 páginas y 10 MiB (`MAX_FILE_BYTES`)                                                                                                                           |
    | Lote             | 2.000 ítems                                                                                                                                                      |
    | Entradas del ZIP | Se ignoran (y se listan) las que no son PDF, los ZIP anidados, `__MACOSX/` y los archivos ocultos.                                                               |

### C. Asignación al empleado

14. **El identificador principal es el CUIL.**
    - La Ley 27.802, art. 39, lo exige en el recibo.
    - Regex tolerante a guiones, puntos y espacios; solo prefijos de persona (20, 23, 24, 25,
      26, 27); dígito verificador módulo 11 obligatorio, con el `isValidCuil` que ya existe en
      `src/lib/people/schemas.ts` (no se reimplementa).
    - Se descartan el CUIT de la empresa (`organizations.tax_id`) y los prefijos 30, 33 y 34.
    - **Empleador persona física** (CUIT 20 o 27, por ejemplo un monotributista con empleados):
      su CUIT parece un CUIL. Por eso, si `organizations.tax_id` es null, el asistente pide
      cargar el CUIT de la empresa (Ajustes, B9) antes de analizar; sin eso no avanza.
    - El texto de cada página se arma dos veces (fragmentos unidos con espacio y sin espacio),
      porque pdf.js puede partir el número en varios pedazos.
15. **Cómo se busca sin índice de CUIL:**
    - **Búsqueda:**
      - El servidor deriva el DNI del CUIL (los 8 dígitos del medio, con y sin el cero
        inicial).
      - Calcula `document_hmac` con la clave de índice de la empresa para los tipos `""` y `dni`
        (un CUIL siempre sale de un DNI; 2 variantes × 2 tipos = 4 HMAC por CUIL, la mitad que
        `documentHashes` completo) y busca en `employee_sensitive.document_hmac`. No se descifra
        nada.
    - **Confirmación:** el servidor descifra el CUIL **solo de los candidatos** (cliente admin;
      el valor nunca sale del Worker).
      - Si coincide → `cuil_confirmed`.
      - Si el empleado no tiene CUIL cargado → `cuil_dni` (con aviso).
      - Si es distinto → ambiguo `cuil_mismatch`.
    - **Respaldo:** solo para los CUIL que no encontraron candidato, se descifran y comparan
      los CUIL de los empleados elegibles con CUIL cargado y sin `document_hmac`, o con
      documento de tipo `passport` u `other`. **No está probado que sea un conjunto chico** (una
      empresa que cargó solo CUIL lo tiene entero): P0 mide la CPU de descifrar 2.000 CUIL, y
      si pasa el presupuesto, el respaldo se corta en un tope fijo (`MATCH_FALLBACK_MAX`, por
      defecto 3.000) y lo que quede va a "sin asignar" con aviso. El descifrado usa
      `openSensitiveRow` / `keyLookup` y compara normalizado (sin guiones), porque puede haber
      CUIL heredados en texto plano.
    - **Descartado:** un índice ciego nuevo de CUIL. Toca `hire_employee`,
      `update_employee_sensitive`, `apply_sensitive_patch`, `preboarding_submit`,
      `src/server/crypto/sensitive.ts` y los scripts de cifrado y rotación, y obliga a un
      backfill. B15 no toca escrituras de datos sensibles.
16. **El legajo es un segundo identificador, apagado por defecto.**
    - `employees.file_number` lo asigna HUMA y puede no coincidir con el del sistema de
      liquidación. Se prende por empresa con `payslip_settings.match_by_file_number`.
    - Las etiquetas son configurables (por defecto "Legajo", "Leg.", "Nro. Legajo", "N° Legajo").
    - Si el CUIL y el legajo apuntan a personas distintas → ambiguo `conflict`.
17. **Nombre de archivo (ZIP o varios PDFs):** primero se busca un CUIL en el nombre (11 dígitos
    con o sin guiones) y después en el texto. Si el nombre y el texto no coinciden → ambiguo
    `conflict`. Como el nombre suele traer el CUIL (y a veces el nombre de la persona), lo que se
    guarda en `source_entry` y `source_name` pasa por `maskDigitRuns`: toda secuencia de 7 o más
    dígitos (con o sin guiones o puntos) se reemplaza por `•` salvo los últimos 3. Nunca queda
    un CUIL ni un DNI en claro en la base.
18. **Agrupar páginas del PDF único** (función pura `groupPages`, con tests):
    - Las páginas consecutivas con el mismo CUIL forman un recibo.
    - Una página sin CUIL se une a la anterior (hoja de continuación), salvo que sea la primera.
    - Una página con dos o más CUIL de persona → ítem ambiguo `multiple_identifiers` (por
      ejemplo, una hoja de resumen).
    - El mismo CUIL en tramos no consecutivos (original y duplicado, reimpresiones) → ítems
      separados marcados `repeated_identifier`. La revisión permite unirlos o excluir uno.
    - Más de 10 páginas → ambiguo `too_many_pages`.
19. **La asignación la hace el servidor y queda auditada.**
    - `matchPayslipItemsFn` recibe solo los identificadores de cada ítem, en tandas de hasta 200.
    - Devuelve por ítem: id del empleado, nombre, legajo, área, si tiene mail, si es elegible y
      el método. **Nunca devuelve CUIL ni mails.**
    - Es un oráculo (CUIL → persona), así que pide `payslips:edit`, tiene rate limit
      `payslip:match:<user>` contado **por identificador**, no por llamada (6.000 identificadores
      por hora: alcanza para un lote de 2.000 analizado tres veces) y audita cada tanda
      (`payslip.match_run {items, matched}`). Los logs no llevan CUIL.
    - `payslip_match_candidates` solo devuelve, por candidato, el HMAC **de entrada** que
      coincidió (eco de lo que mandó el servidor), nunca el `document_hmac` de otros empleados.
      Llamarla por REST no sirve de nada sin la clave de índice, que solo tiene el Worker.
20. **Control del servidor al subir cada recibo:**
    - El cliente manda el identificador que usó. El servidor **verifica 1 a 1** que ese
      identificador sea del empleado elegido (no vuelve a buscar en toda la empresa, así que no
      gasta el límite del oráculo): calcula los HMAC del DNI derivado, `add_payslip_item` exige
      que el `document_hmac` de **ese** empleado esté entre ellos (o que coincida el legajo), y
      el servidor descifra solo el CUIL de ese empleado para confirmarlo. Si no coincide →
      `match_mismatch` (409).
    - Esa verificación tiene su propio límite, `payslip:verify:<user>`: 3.000 por hora, y
      además 20 `match_mismatch` por hora cortan la subida (`rate_limited`) y quedan auditados
      (`payslip.match_mismatch`), porque muchos rechazos seguidos indican un cliente roto o un
      intento de adivinar.
    - La asignación manual (`manual`) no lleva identificador y queda auditada como manual.
    - **Autocontrol del navegador:** antes de subir cada recibo separado, el cliente vuelve a
      extraer el texto **de los bytes ya divididos** y exige encontrar el mismo CUIL (salvo
      `manual`). Así se ataja un corte corrido en una página, que el servidor no puede ver.
    - **El servidor no relee el texto del PDF en v1.** Es un riesgo aceptado, mitigado por la
      revisión obligatoria (decisión 21) y revisado por el enfoque 1 de seguridad. P0 mide si
      `unpdf` entra en CPU y tamaño en el Worker, para sumarlo después.

### D. Revisión antes de enviar

21. **La revisión es obligatoria.**
    - Pestañas: Asignados, Sin asignar, Ambiguos y Excluidos, más un panel "Empleados sin recibo
      en este período".
    - Cada ítem muestra:
      - las páginas, con miniatura a pedido renderizada con pdf.js **desde el archivo local**,
        nunca desde un archivo subido;
      - el identificador detectado, enmascarado (`20-****5678-9`);
      - el empleado y el método;
      - avisos: sin mail, egresado, contratista, CUIL sin confirmar, ya tiene recibo en otro
        lote del mismo período y tipo.
22. **Acciones de la revisión:**
    - asignar a mano (selector con búsqueda), cambiar el empleado o excluir el ítem;
    - unir con el ítem anterior o el siguiente (solo en el PDF único).

    No se puede seguir con ambiguos sin resolver. Los empleados sin mail quedan excluidos, con
    un link a su legajo.

23. **Confirmación final:** muestra los conteos (recibos, mails, sin mail, excluidos) y pide la
    casilla "Revisé las asignaciones". El lote guarda quién confirmó (`send_started_by`).
24. **Retomar un borrador:**
    - El análisis del archivo vive en memoria. Si se cierra la pestaña, el lote queda `draft`
      con lo que ya se subió.
    - Al volver hay que elegir otra vez el archivo, y se saltean los empleados que ya tienen
      ítem en el lote.
    - El navegador calcula el SHA-256 del archivo elegido y lo compara con
      `payslip_batches.source_sha256` (o, en ZIP y varios PDFs, el de cada entrada con el
      `sha256` de los ítems ya subidos). Si es **otro archivo**, avisa y obliga a elegir:
      descartar lo subido o volver a elegir el archivo original. Nunca mezcla recibos de dos
      archivos distintos sin confirmación.
    - Los borradores sin enviar se purgan a los 14 días (decisión 48).

### E. Envío con el flujo de B6

25. **Subida:**
    - Un request por recibo (FormData), por la capa de B3: `validateUpload` (tamaño, magic
      bytes, SHA-256, antivirus) más el control de contenido activo (decisión 46).
    - El navegador sube de a 3 en paralelo, con reintento.
26. **Despacho progresivo:**
    - "Enviar" pasa el lote a `sending` y despacha los primeros **40** ítems en el mismo request.
      El resto lo despacha el cron `payslips.dispatch` (cada minuto, antes de `email.drain`), de a
      40 por tick **en total, sumando todas las empresas** (el drain es uno solo para todas).
    - **Reparto entre empresas:** `payslip_dispatch_queue` toma los 40 en ronda por lote, de a
      `ceil(40 / lotes en sending)` por lote, empezando por el lote que despachó hace más tiempo.
      Un lote de 2.000 no frena por 50 minutos al lote de 100 de otra empresa.
    - **Sin envío inmediato** (`sendSoon`) de los pedidos de recibo: los manda el drain en menos
      de un minuto. Así el request de "Enviar" no pasa los subrequests de Free ni las 6
      conexiones simultáneas de Workers, y el OTP (que sí usa `sendSoon`) no compite.
    - Antes de despachar por cron, el servidor confirma que `send_started_by` **sigue** con
      membresía activa y `payslips:edit` (u owner/admin). Si no, el lote queda en `sending` sin
      despachar, con aviso en el panel ("el envío lo inició alguien que ya no tiene permiso:
      volvé a confirmar") y una RPC `resume_payslip_batch_send` que cambia `send_started_by` al
      usuario actual.
    - Despachar un ítem es, en una transacción:
      1. `documents`, con `payslip_batch_id`;
      2. `document_recipients`;
      3. `signature_links`, con nonce y hash derivados en el Worker
         (`newDerivedLink("signature")`);
      4. los eventos `link_issued` y `request_sent`;
      5. el mail `signature_request`, con `params.payslip = true`.
    - 40 por minuto deja lugar en el drain (50 por tick, FIFO, global) para el resto de los
      mails de todas las empresas: 1.000 recibos salen en unos 25 minutos. Si el resto del
      tráfico pasa de 10 mails por minuto, la cola crece: la verificación del bloque lo mide.
    - Despacho y cancelación se serializan: `private.payslip_dispatch` toma el lote con
      `for update` y vuelve a chequear `status = 'sending'` antes de crear nada;
      `cancel_payslip_batch` toma el mismo lock.
27. **Qué ítems se despachan:**
    - Solo los que tienen el archivo `clean`, `not_scanned` o `skipped`. Los `pending` esperan
      al re-escaneo; el panel muestra "esperando antivirus (N)". Si siguen `pending` 24 horas
      después de confirmar el envío → `failed` (`scan_timeout`), para que el lote no quede en
      `sending` para siempre.
    - Archivo `infected` → `failed` (`file_infected`).
    - Sin mail al despachar → `failed` (`no_email`).
    - Empleado que dejó de ser elegible → `failed` (`employee_not_eligible`).
    - **Reintento:** `retry_payslip_items` vuelve a `ready` los `failed` con `no_email`,
      `employee_not_eligible`, `scan_timeout` o `dispatch_failed` (después de cargar el mail,
      por ejemplo) y pasa el lote a `sending`. `file_infected` no se reintenta: se quita el ítem
      y se sube otro archivo.
28. **Vencimiento del link:** `link_days` del lote (1 a 90, por defecto 30), acotado al fin del
    día de la fecha límite en la zona horaria de la empresa, como en B6.
    - **Ojo con `display_status`:** `document_rows` marca `expired` cuando pasó la fecha límite
      aunque el link esté vivo. Para recibos eso rompe la reemisión (un recibo reemitido después
      de la fecha límite seguiría "vencido"). En `payslip_item_rows`, `expired` sale **solo** del
      link vencido; pasar la fecha límite es una marca aparte, `overdue`, que se muestra como
      "fuera de término". Las reemisiones (`reissue_payslip_links`) no se acotan a la fecha
      límite.
29. **Página pública:** la de B6 (`/sign/$token`), con el mismo flujo. Cambios chicos:
    - `signature_resolve` y `signature_evidence_context` devuelven
      `document.kind = 'payslip' | 'document'`;
    - la página muestra "Recibo de sueldo";
    - el texto de consentimiento es propio de recibos, con versión
      `CONSENT_VERSION_PAYSLIP = "2027-01-p1"`, redactado como **constancia de recepción**
      (BORRADOR legal), en una clave i18n **nueva** (`signaturePublic.consent.payslipText`; la de
      documentos no se edita) que también incluye `{sha}` (los 16 primeros caracteres del
      SHA-256, que `signature_sign` exige);
    - **la versión `p1` hoy no pasa**: `signature_sign` y el check
      `signature_consents_consent_version_check` exigen `-v[0-9]+`. T2 cambia los dos a
      `^[0-9]{4}-[0-9]{2}-[vp][0-9]+$` y `signature_sign` además exige que la letra coincida con
      el tipo (`p` solo para documentos con lote de recibos, `v` para el resto → si no,
      `consent_mismatch`). Las filas existentes cumplen el check nuevo;
    - la constancia en PDF dice que es un recibo de haberes.
30. **Rechazo:** queda el de B6 (motivo obligatorio). En recibos el botón dice "Hay un error en
    este recibo" (por ejemplo, no es el mío). La **firma en disconformidad** de la Res. 346/2019
    es la parte D (T11): opcional, y espera a tu abogado.
31. **Notificaciones:**
    - Firmar un recibo **no** crea `document_signed`: serían cientos por período.
    - Un rechazo crea `document_declined` con módulo `payslips`.
    - Al terminar el despacho de un lote se crea `payslip_batch_sent` (módulo `payslips`), con
      los conteos.
    - Hoy el popover no muestra ningún tipo salvo `preboarding_submitted` (ver "Estado actual"):
      T7 suma `payslip_batch_sent` y `document_declined` a `ORG_NOTIFICATION_KINDS`, a
      `toOrgNotificationRow` (params `documentName`, `recipientId`, conteos) y al popover, con
      la ruta al detalle del lote cuando el módulo es `payslips`. Como efecto lateral, los
      rechazos de documentos comunes (B6) empiezan a verse: está bien, pero se anota en el
      reporte.

### F. Permisos

32. **Módulo nuevo `payslips`** (los recibos traen sueldos):
    - `view`: ve los lotes y los estados, y descarga los recibos.
    - `edit`: crea lotes, sube, envía, recuerda, reemite links, reemplaza, cancela y configura.
    - Firma en papel: `payslips:edit` **y** `records:edit`.
    - Constancia y escaneo de un recibo (traen IP y navegador): `payslips:edit`, como en el
      endurecimiento de B6.
33. **`documents:*` deja de alcanzar para los recibos.** Lo resuelve un helper,
    `private.document_module(p_org, p_document)`, que devuelve `payslips` si el documento tiene
    lote y `documents` si no. Se aplica en:
    - las políticas `documents_select`, `document_recipients_select` y `signature_events_select`
      (y por eso `document_rows`, que hace join con `documents`). Cada una conserva su nivel:
      `view` en las dos primeras y **`edit`** en `signature_events_select` (endurecimiento de B6:
      IP y navegador). En `documents_select` alcanza con la columna
      (`case when payslip_batch_id is null then … documents … else … payslips … end`); en las
      otras dos va el helper;
    - `private.sig_link_info` (hoy con `documents:view` fijo): sin este cambio,
      `payslip_item_rows` devuelve vencimiento y "visto" vacíos a quien solo tiene `payslips`;
    - `authorize_file_download` (kinds `document_recipient`, `signature_evidence` y
      `signature_offline`) y `list_signature_events`;
    - `remind_document`, `cancel_document`, `issue_signature_link` y
      `mark_document_signed_offline`.

    `stored_files_select` suma el área `payslips` (decisión 44). Rendimiento: las políticas con
    el helper hacen un join por fila; T2 mide con `explain analyze` sobre 24.000 destinatarios
    (500 personas × 12 meses × 4 años) y, si pasa de 200 ms la página del panel, la T0 cambia a
    una columna inmutable `document_recipients.payslip_batch_id` copiada al insertar.

34. **Legajo:** el recibo firmado entra al legajo como cualquier documento de B6 (`employee_files`
    con `source = 'signature'`, carpeta `payslips`), igual que su constancia y su escaneo en
    papel (las tres filas copian `category = 'payslips'` del documento).
    - **Problema:** si eso se ve con `records:view` solo, la decisión 33 queda a medias. El
      preset `read_only` tiene `records:view` y vería los sueldos de toda la empresa en el
      legajo, aunque la decisión 36 le ponga `payslips: none`. Pasa lo mismo hoy con los
      recibos subidos a mano.
    - **Por defecto (decisión tuya, ver la tabla):** la carpeta **Recibos de sueldo** del legajo
      pide `records:view` **y** `payslips:view`, con la categoría que ya existe y sin join:
      - `employee_files_select`: `records:view and (category <> 'payslips' or payslips:view)`;
      - `authorize_file_download`, kind `employee_file`: la misma condición sobre la fila leída;
      - `stored_files_select`, área `payslips`: solo `payslips:view`.

      Alcanza también a los recibos subidos a mano (cambio de comportamiento: hoy no hay
      clientes, todo está detrás de Access). La pantalla del legajo oculta la categoría "Recibos
      de sueldo" al subir si falta `payslips:edit`; que `upload_employee_file` lo exija en la
      base lo decide la T0 (es una función de B3).

    - **Alternativa:** dejarlo con `records:view` solo, como hoy. Entonces la decisión 36 tiene
      que decir que `read_only` y cualquiera con `records:view` ven los sueldos, y la tabla de
      seguridad lo anota como riesgo aceptado.

35. **Lista de Documentos:** `listDocuments` excluye los recibos (`payslip_batch_id is null`).
    Viven en su propia pantalla, y así no se llega al tope de 5.000 filas.
36. **Otros cambios de permisos:**
    - `can_view_people` suma `payslips`, para poder leer los nombres.
    - `private.matrix_modules()` y `private.valid_permission_matrix()` suman `payslips` (sin eso
      no se puede guardar el permiso ni invitar con él).
    - Presets de invitación: `hr` con `payslips: edit`; `read_only` y `leader` con
      `payslips: none`. Hoy `read_only` pone `view` en todo, y eso mostraría sueldos (y con la
      alternativa de la decisión 34, los vería igual por `records:view`).
    - **Miembros existentes:** no se hace backfill. Nadie que no sea owner o admin recibe
      `payslips` hasta que se lo den. Los que hoy tienen el preset `hr` pasan a verse como
      `custom` en Administración (`detectPreset` compara la matriz completa): la pantalla no
      cambia nada sola, y el texto de ayuda lo explica.

### G. Panel de cumplimiento, recordatorios y escalamiento

37. **Pantalla `/dashboard/payslips`:**
    - Muestra los últimos 12 períodos con sus lotes y una barra de cumplimiento.
    - Indicadores: enviados, pendientes, vencidos, firmados (incluye constancia pendiente),
      rechazados, firmados en papel, cancelados y fallidos.
    - Cumplimiento = (firmados + firmados en papel) / (total − cancelados − reemplazados).
    - Se calcula en la base (`payslip_batch_stats`), sin cargar miles de filas en el cliente.
38. **Detalle `/dashboard/payslips/$batchId`:**
    - Tabla paginada (`payslip_item_rows`) con filtros por estado, área, sede y líder, y
      búsqueda.
    - Acciones por fila: recordar, reenviar link, cancelar, reemplazar, firma en papel, línea de
      tiempo y descargas.
    - Acciones masivas sobre la selección o el filtro: recordar, reenviar link a los vencidos y
      cancelar.
    - Panel "Empleados sin recibo" y export CSV con las celdas neutralizadas.
39. **Recordatorios escalonados por lote:**
    - `reminder_days`: hasta 5 pasos, de 1 a 60 días desde el envío. Por defecto 3, 7 y 14,
      tomados de `payslip_settings`.
    - El cron `payslips.reminders` (cada 10 minutos) manda en la hora local configurada
      (`send_hour_local`, por defecto 10), solo a pendientes con link vigente.
    - Uno por paso, con clave `payslip_remind:<recipient>:<paso>`. Si se saltearon pasos (cron
      caído), manda solo el último que corresponde.
    - Tope de 500 por corrida.
40. **Los recibos salen del recordatorio genérico** `document_reminder` de B4/B6. Si no, llegan
    dos recordatorios, y el genérico consume cuota.
41. **Recordatorio y reenvío manual:**
    - Individuales: las RPCs de B6 (1 por hora y 3 por día por destinatario; reemisión, 5 por
      día). Hoy `remind_document`, si el link venció, manda el recordatorio genérico
      `document_reminder` (sin link y con cuota). Para recibos eso no sirve: con lote y sin link
      vivo responde `link_expired` y la pantalla ofrece reemitir.
    - Masivos: `remind_payslip_recipients` (hasta 500 por llamada) y `reissue_payslip_links`
      (hasta 200), con los mismos límites por destinatario.
42. **Escalamiento al líder** (opcional por lote, apagado por defecto):
    - Se configura con `escalate_after_days` (1 a 60).
    - Ese día, a la hora local, sale un mail por líder (`employees.manager_id`, no egresado, con
      mail laboral) con los nombres de sus **reportes directos** que siguen pendientes.
    - Una vez por lote y líder (`payslip_escalation:<batch>:<manager>`).
    - Solo nombres: nada de montos ni motivos de rechazo.
    - Los nombres se leen al renderizar, con la RPC `payslip_escalation_render_vars` (patrón de
      B13 parte C). Si ya no queda nadie pendiente, el mail no sale.
43. **A quién no se le recuerda:** a los vencidos (hay que reemitir el link) y a nadie de un lote
    cancelado.

### H. Archivos: tamaño, antivirus, cifrado y conservación

44. **Área nueva `payslips`** en el bucket `org-files` (`{org}/payslips/{fileId}`), para separar
    permisos, conservación y purga. El nombre de descarga lo arma el servidor:
    `recibo-<AAAA-MM>-<tipo>-<legajo>.pdf` (sin nombres de personas ni CUIL; en inglés,
    `payslip-…`, si el `default_locale` de la empresa es `en`). Como `original_name` es
    inmutable y es lo que devuelven `authorize_file_download`, `signature_view_document` y
    `document_rows`, `uploadPayslipItemFn` **pisa** el `originalName` de `validateUpload` con ese
    nombre antes de llamar a `add_payslip_item`; el nombre que trajo el navegador nunca llega a
    la base.
45. **Tamaño:** 10 MiB por recibo, el mismo límite de B3 (un recibo pesa entre 50 y 300 KB). El
    archivo grande no se sube (decisión 6). Con un request por recibo quedamos lejos de los 128
    MB de memoria y de los 100 MB de cuerpo de request de Workers.
46. **Contenido activo:**
    - Además del antivirus de B10 C3, el servidor rechaza PDFs con `/JavaScript`, `/JS`,
      `/Launch`, `/EmbeddedFile`, `/RichMedia` o `/XFA` visibles en los bytes
      (`pdf_active_content`).
    - Se buscan **solo fuera de los streams** (se saltean los bytes entre `stream` y
      `endstream`) y como nombre completo (seguido de espacio, `/`, `(`, `<`, `[` o fin de
      línea). Buscar `/JS` en bytes comprimidos daría falsos positivos en alrededor del 1 % de
      los recibos de 300 KB (3 bytes al azar), y un recibo legítimo rechazado traba el lote.
    - Es una defensa parcial: los object streams comprimidos pueden esconder esas marcas.
    - La defensa principal sigue siendo servir el archivo **siempre como adjunto, desde el
      dominio de Supabase**.
47. **Cifrado:** no hay cifrado de archivos a nivel aplicación en v1.
    - Supabase cifra todo en reposo con AES-256. Además: bucket privado sin políticas para
      usuarios, URL firmada de 60 s y auditoría de cada descarga.
    - Cifrar con las claves de B10 obligaría a descargar a través del Worker, lo que rompe la
      regla de no servir archivos desde el origen de la app. También cambiaría el SHA-256 que ve
      el empleado.
    - Queda como decisión futura.
48. **Conservación y purga:**
    - Lo **enviado** no se borra: Ley 27.802, art. 40 (2 años laborales y 10 previsionales). No
      hay borrado automático, igual que en B6.
    - Lo **no enviado**, sí:
      - quitar un ítem de un borrador borra su fila de `stored_files` y el objeto;
      - cancelar un borrador hace lo mismo con todos sus ítems;
      - el job diario `payslips.purge_drafts` purga los borradores de más de 14 días.
    - **Borrado confiable de objetos:** hoy `removeObject` es "mejor esfuerzo" y no hay job de
      huérfanos. Por eso toda RPC que borra una fila de `stored_files` del área `payslips`
      inserta, **en la misma transacción**, el path en `private.payslip_object_trash`
      (`organization_id`, `object_path`, `created_at`, `attempts`). El servidor intenta borrar
      el objeto en el momento y, si puede, saca la fila (`payslip_trash_done`, solo service
      role). El job `payslips.purge_drafts` reintenta lo que quedó (hasta 200 por corrida). Un
      borrado que falla nunca deja un recibo huérfano para siempre.
    - La copia a R2 (B10 C4) guarda esos objetos hasta 30 días: tiene que figurar en el texto
      legal.
49. **Export de B10:** `payslip_batches`, `payslip_batch_items` y `payslip_settings` van a
    `EXPORT_TABLES`. Los PDFs ya salen como `stored_files` (T4 suma la carpeta
    `files/payslips/` en `storedFileEntry`). **Riesgo:** el ZIP del export no tiene zip64 (4 GiB
    y 65.535 entradas) y con recibos se pasa en empresas medianas. B15 no lo arregla: queda
    como pendiente de B10 (zip64 o export partido por año) y figura en "Dependencias".
50. **Inmutabilidad:** como en B6. `stored_files` es inmutable y un documento enviado no
    cambia. `payslip_batch_id` se suma al trigger `documents_file_immutable`.

### I. Mails y volumen

51. **Textos:**
    - Textos propios de recibos en `signature_request` y `signature_reminder` cuando
      `params.payslip = true` (claves nuevas `email.payslipRequest.*` y
      `email.payslipReminder.*`).
    - El código y el comprobante usan los textos de B6.
    - Kind nuevo `payslip_escalation`.
52. **Cuota:**
    - Los mails de firma (`signature_*`) dejan de consumir el tope diario de 500 por empresa:
      `private.email_daily_cap` devuelve 500 más los `signature_*` del día de esa empresa.
    - Sin este cambio, un lote de 600 recibos deja a la empresa sin invitaciones ni plantillas
      ese día.
    - Los mails de firma siguen con sus límites propios (por envío, código por link y
      recordatorio por destinatario) y con el tope de 20 por día por destinatario de
      `email_enqueue`. El día es UTC, como hoy.
    - `email_daily_cap` es `stable` sin `security definer`: solo funciona porque la llama
      `email_enqueue` (definer). Se mantiene privada y sin grants. B7 planea hacer el tope por
      plan: el que mergea después copia el cuerpo vigente (tabla de funciones compartidas).
53. **Volumen:**
    - Por empleado y período salen de 3 a 6 mails (pedido, código, comprobante y
      recordatorios). 300 empleados son unos 900 a 1.800 mails por mes, y más de 300 en un
      solo día.
    - Resend Free (100 por día, 3.000 por mes) no alcanza: hace falta **Resend Pro** (USD 20 por
      mes, sin tope diario) antes de ofrecer recibos.
    - El rate limit de Resend es de 10 requests por segundo por equipo (confirmado en su
      documentación el 2026-12-05); el drain va a 1 por segundo, más o menos.
    - **Storage:** unos 2 GB por año cada 500 personas (recibo de 50 a 300 KB más constancia),
      más la copia a R2. Entra en los 100 GB de Supabase Pro; en Free (verificar el tope actual)
      no.

### J. Agregados de la revisión (casos borde)

54. **Recibo pendiente enviado a la persona equivocada.** Se cancela (decisión 4) y el link
    queda revocado al instante. Si el link ya se abrió (`viewed_at`), el diálogo de cancelar lo
    advierte ("la persona ya vio el recibo: avisá al titular y registrá el incidente"), pide un
    motivo (3 a 500 caracteres) y audita `payslip.misdelivered {itemId, viewed}`. Ley 25.326 no
    obliga a notificar incidentes, pero el registro queda para tu política de seguridad (B10 C5).
55. **Recibo firmado por la persona equivocada.** `document_recipients_terminal` impide tocar el
    destinatario, así que se **anula el ítem** con
    `void_payslip_item(p_org, p_item, p_reason, p_ip)`, que pide `payslips:edit` **y**
    `records:edit` y un motivo obligatorio (3 a 500).
    - Borra del legajo equivocado las filas de `employee_files` de ese destinatario (`source`
      `signature`, `signature_evidence` y `signature_offline`). Es el único camino de borrado de
      `employee_files`, y queda acotado a esas filas.
    - Revoca el link (evento `link_revoked`), pasa el ítem a `voided` y deja crear un ítem nuevo
      para el empleado correcto.
    - El documento, el destinatario, la constancia y los eventos **no se borran** (son la
      evidencia de lo que pasó). Audita `payslip.item_voided {employeeId, reason}`.
    - En el panel cuenta aparte ("anulados") y sale del cálculo de cumplimiento.
56. **Interruptor por entorno.** Mientras tu abogado no responda (primera fila de "Decisiones
    tuyas"), un owner de producción no tiene que poder mandar recibos. La T0 define un
    interruptor `PAYSLIPS_ENABLED` (variable de entorno del Worker): apagado, el menú no
    muestra Recibos y las server functions de escritura responden `feature_disabled` (403).
    Por defecto: prendido en local y staging, apagado en producción.
57. **Pantallas: estados, idiomas y celulares.**
    - Estados vacíos: panel sin lotes (botón "Cargar recibos"), lote sin ítems, filtros sin
      resultados, empleado sin recibos (panel del legajo).
    - Estados de error con texto propio para cada código de `src/server/payslips/errors.ts`, en
      especial `encryption_unavailable` (solo asignación manual), `link_secret_missing`,
      `feature_disabled`, "esperando antivirus" y `rate_limited`.
    - Todo texto en `es` y `en` (paridad del test de catálogos), incluidos los motivos de
      ambigüedad, los nombres de los tipos de lote y los mails.
    - El **asistente de carga es solo de escritorio**: en pantallas angostas (menos de 1024 px)
      muestra un aviso y no abre archivos. El panel y el detalle funcionan en el celular (la
      tabla pasa a tarjetas). La página pública de firma ya es responsive (B6).
58. **Datos existentes y vuelta atrás.**
    - Los documentos con `category = 'payslips'` mandados por Documentos antes de B15 no tienen
      lote: siguen en Documentos con el módulo `documents`. No se migran.
    - Con la decisión 34 por defecto, los archivos `payslips` del legajo subidos a mano dejan de
      verse con `records:view` solo. El reporte de T14 lo anota para avisar a los pilotos.
    - Las migraciones no se revierten. Para apagar la función alcanza con el interruptor de la
      decisión 56. Si hubiera que deshacer los cambios de permisos de B6, una migración nueva
      vuelve a crear las funciones con el cuerpo anterior (el que la T0 anotó).

## Modelo de datos (borrador para la T0)

> **Nota de coordinación (vinculante):** el modelo de lote es fijo y lo crea la T1 de este
> bloque: tabla genérica `document_batches` (`kind` = `payslip` o `generated`) con
> `documents.batch_id`, y `payslip_batches` como extensión 1:1. Donde este plan dice
> `payslip_batch_id` (en `documents`, `document_recipients`, `document_rows`, triggers o filtros),
> leé `batch_id`, y donde la FK apunta a `payslip_batches`, apunta a `document_batches`. Ver
> "Dependencias con otros bloques", B16.

Migraciones (T0 confirma los nombres):

| Archivo                                 | Tarea          |
| --------------------------------------- | -------------- |
| `20270102000000_payslips_enums.sql`     | T1             |
| `20270102000100_payslips.sql`           | T1             |
| `20270102000200_payslips_b6.sql`        | T2             |
| `20270102000300_payslips_reminders.sql` | T3             |
| `20270102000400_payslips_objection.sql` | T11 (opcional) |

Todas las tablas llevan:

- `organization_id`, con FK y `on delete cascade`;
- FKs compuestas con la organización;
- `enable` + `force row level security` y solo políticas de `select`;
- triggers de `updated_at` y de "no cambiar de organización" (`private.forbid_org_change`), como
  en B2.

```text
-- enums (migración aparte: un valor nuevo no se puede usar en la misma transacción)
alter type public.app_module add value if not exists 'payslips';
alter type public.file_area add value if not exists 'payslips';
alter type public.email_kind add value if not exists 'payslip_escalation';
alter type public.org_notification_kind add value if not exists 'payslip_batch_sent';
create type public.payslip_batch_kind as enum ('monthly', 'sac', 'vacation', 'final', 'bonus', 'other');
create type public.payslip_batch_status as enum ('draft', 'sending', 'sent', 'cancelled');
create type public.payslip_source_kind as enum ('split_pdf', 'zip', 'files');
create type public.payslip_item_status as enum ('ready', 'dispatched', 'failed', 'replaced', 'voided');
create type public.payslip_match_method as enum ('cuil_confirmed', 'cuil_dni', 'file_number', 'manual');

payslip_settings      organization_id (pk), link_days smallint not null default 30 (1..90),
                      reminder_days smallint[] not null default '{3,7,14}'
                        (private.valid_reminder_days: 0..5 valores, 1..60, estrictamente crecientes),
                      escalate_after_days smallint null (1..60),
                      send_hour_local smallint not null default 10 (0..23),
                      match_by_file_number boolean not null default false,
                      file_number_labels text[] not null default '{Legajo,Leg.,Nro. Legajo,N° Legajo}'
                        (<= 10, cada una 1..30 sin saltos de línea),
                      updated_by, updated_at
                      sin fila = valores por defecto
                      select: payslips:view

payslip_batches       id, organization_id, period date (check extract(day from period) = 1),
                      kind payslip_batch_kind, label text (1..80), document_name text (1..200),
                      message text (<= 2000), due_date date null,
                      link_days smallint (1..90), reminder_days smallint[] (misma validación),
                      escalate_after_days smallint null (1..60),
                      source_kind payslip_source_kind, source_name text (<= 150, saneado),
                      source_sha256 text null (hex 64; lo declara el cliente, informativo),
                      source_pages integer null (1..3000), source_signed boolean not null default false,
                      status payslip_batch_status not null default 'draft',
                      created_by, created_at, updated_at,
                      send_started_at, send_started_by, sent_at, cancelled_at, cancelled_by
                      check (not (source_signed and source_kind = 'split_pdf'))
                      check ((status = 'cancelled') = (cancelled_at is not null))
                      check (status = 'draft' or status = 'cancelled' or send_started_at is not null)
                      unique (organization_id, id); index (organization_id, period desc, created_at desc)
                      select: payslips:view

payslip_batch_items   id, organization_id, batch_id (FK compuesta, on delete cascade),
                      employee_id (FK compuesta), file_id (FK compuesta a stored_files, not null),
                      status payslip_item_status not null default 'ready',
                      match_method payslip_match_method not null,
                      match_source text null check (in ('text', 'file_name')),
                      page_from smallint null, page_to smallint null
                        (los dos o ninguno; 1..3000; page_to >= page_from; page_to - page_from < 10),
                      source_entry text null (<= 150, nombre de la entrada del ZIP, saneado),
                      replaces_item_id uuid null (FK compuesta a payslip_batch_items),
                      document_id uuid null (FK compuesta a documents),
                      recipient_id uuid null (FK compuesta a document_recipients),
                      error_code text null check (in ('no_email', 'file_infected',
                        'employee_not_eligible', 'dispatch_failed', 'scan_timeout')),
                      void_reason text null (3..500), voided_at, voided_by,
                      created_by, created_at, dispatched_at
                      check ((status in ('dispatched', 'replaced', 'voided')) = (recipient_id is not null))
                      check ((status = 'failed') = (error_code is not null))
                      check ((status = 'voided') = (voided_at is not null and void_reason is not null))
                      unique parcial (batch_id, employee_id) where status in ('ready', 'dispatched', 'failed')
                      unique parcial (organization_id, recipient_id) where recipient_id is not null
                      unique (organization_id, file_id)          -- un archivo, un ítem
                      index (organization_id, batch_id, status); index (organization_id, employee_id)
                      select: payslips:view

documents             + payslip_batch_id uuid null, FK compuesta (organization_id, payslip_batch_id)
                        a payslip_batches; index parcial (organization_id, payslip_batch_id)
                        where payslip_batch_id is not null
                        (nombre provisorio: la T0 puede pasarlo a documents.batch_id sobre
                        document_batches, modelo compartido con B16; ver T0 y dependencias)
document_rows         create or replace (T1): mismas columnas primero; al final payslip_batch_id
stored_files          check stored_files_object_path_layout:
                        when 'payslips' then organization_id::text || '/payslips/' || id::text
                      policy stored_files_select (drop + create copiando la vigente):
                        + (area = 'payslips' and payslips:view)
                        (alternativa de la decisión 34: payslips:view or records:view)
employee_files        policy employee_files_select (drop + create, decisión 34 por defecto):
                        records:view and (category <> 'payslips' or payslips:view)

private.payslip_object_trash
                      id, organization_id (FK, on delete cascade), object_path text
                        (check '^<org>/payslips/<uuid>$'), created_at, attempts smallint default 0
                      enable + force RLS, sin políticas, sin grants (solo RPCs definer)

payslip_item_rows     vista security_invoker: ítem + empleado (full_name, file_number, department_id,
                      nombre del área, location_id, manager_id) + destinatario (status,
                      display_status: como document_rows pero 'expired' SOLO por link vencido,
                      más overdue boolean = due_date < org_today (decisión 28), sent_on, signed_at,
                      declined_at, decline_reason, reminded_at, evidence_file_id is not null as
                      has_evidence, offline_file_id is not null as has_offline) + link vigente
                      (expires_at, viewed_at vía private.sig_link_info). Nunca mails ni CUIL.
```

### RPCs

Todas son `security definer`, con `set search_path = ''`, y tienen
`revoke execute ... from public, anon` (las de service role, además, `from authenticated`). El
orden es siempre: permiso → fila dentro de la empresa → escritura → `audit_log` en la misma
transacción. Todas las que reciben `p_org` pasan el probe del check 7 del lint (otro owner →
`42501`).

```text
-- T1: lotes, ítems, asignación
save_payslip_settings(p_org, p_patch jsonb, p_ip) returns void                    payslips:edit
create_payslip_batch(p_org, p_payload jsonb, p_ip) returns uuid                   payslips:edit
    -- payload {period, kind, label, documentName, message?, dueDate?, linkDays, reminderDays,
    -- escalateAfterDays?, sourceKind, sourceName, sourceSha256?, sourcePages?, sourceSigned};
    -- valores por defecto desde payslip_settings; dueDate no en el pasado (org_today).
update_payslip_batch(p_org, p_batch, p_patch jsonb, p_ip) returns void            payslips:edit
    -- draft: todo; sending/sent: solo reminderDays y escalateAfterDays; cancelled: nada.
payslip_match_candidates(p_org, p_doc_hmacs text[], p_file_numbers integer[], p_period date)
                                                                                  payslips:edit
    returns table (employee_id, matched_hmac, file_number, full_name, department_name, stage,
                   exit_date, contract_type, has_email, eligible, has_cuil, needs_fallback)
    -- permiso ANTES de validar argumentos (probe del check 7); <= 1000 hmacs (200 CUIL x 4) y
    -- <= 1000 legajos; rate limit 'payslip:match:<uid>' por identificador (suma
    -- cardinality(p_doc_hmacs)/4 + cardinality(p_file_numbers), tope 6000 por 3600 s);
    -- matched_hmac = el valor de p_doc_hmacs que coincidió (eco), nunca el de otros;
    -- nunca devuelve CUIL ni direcciones; audita 'payslip.match_run'.
payslip_fallback_candidates(p_org, p_period date, p_limit int default 3000)       payslips:edit
    returns table (employee_id)
    -- elegibles con CUIL y sin document_hmac o con document_type <> 'dni' (respaldo de la
    -- decisión 15); el servidor lee su CUIL con el cliente admin y lo descifra en el Worker.
payslip_eligible_employees(p_org, p_period date) returns table (...)              payslips:edit
    -- selector de asignación manual: id, nombre, legajo, área, stage, has_email, eligible.
payslip_missing_employees(p_org, p_batch) returns table (...)                     payslips:view
    -- elegibles del período sin ítem activo en lotes no cancelados del mismo período y tipo.
    -- activo = 'ready', 'dispatched' o 'failed': con solo ítems 'voided' o 'replaced' falta.
add_payslip_item(p_org, p_batch, p_employee, p_file jsonb, p_match jsonb, p_ip) returns uuid
                                                                                  payslips:edit
    -- lote draft/sending/sent (lock for update); empleado de la empresa y elegible
    -- (private.payslip_eligible); sin ítem activo del mismo empleado ('duplicate_item');
    -- <= 2000 ítems; p_match = {method, docHmacs?: text[] (<= 4), fileNumber?: int,
    -- source?: 'text'|'file_name', pageFrom?, pageTo?, sourceEntry?}: si method <> 'manual',
    -- exige que el document_hmac de ESE empleado esté en docHmacs (o que file_number coincida
    -- con match_by_file_number prendido); si no → 'match_mismatch' (P0001) + rate limit
    -- 'payslip:verify:<uid>' y 'payslip:mismatch:<uid>' (decisión 20);
    -- register_stored_file(org, 'payslips', null, p_file, 'app', array['application/pdf'])
    -- con el originalName que armó el servidor (decisión 44); si el lote estaba 'sent' →
    -- 'sending'; audita 'payslip.item_added' {batchId, employeeId, fileId, sha256, method}.
remove_payslip_item(p_org, p_item, p_ip) returns text                            payslips:edit
    -- solo ready/failed; borra el ítem y su stored_files, inserta el path en
    -- private.payslip_object_trash y lo devuelve para que el servidor borre el objeto;
    -- audita 'payslip.item_removed' {employeeId, sha256}.
payslip_trash_done(p_paths text[]) returns integer                               solo service role
payslip_trash_pending(p_limit int default 200) returns table (id, object_path)   solo service role
    -- reintentos del borrado de objetos (decisión 48); suma attempts.
payslip_batch_stats(p_org, p_batch_ids uuid[], p_from date, p_to date)            payslips:view
    returns table (batch_id, total, ready, waiting_scan, failed, pending, expired, overdue,
                   viewed, signed, evidence_pending, declined, cancelled, signed_offline,
                   replaced, voided)
payslip_purge_drafts(p_older_than interval default '14 days', p_limit int default 200)
    returns table (object_path text)                                              solo service role
    -- borra ítems y stored_files de borradores viejos (los paths van a payslip_object_trash)
    -- y pasa el lote a 'cancelled' (cancelled_by null); audita 'payslip.draft_purged'.
private.payslip_eligible(p_org, p_employee, p_period) returns boolean            (decisión 5)
private.matrix_modules(), private.valid_permission_matrix(p)                     + 'payslips'
    -- create or replace copiando 20261221100100_absences.sql

-- T2: integración con B6 y despacho
private.document_module(p_org, p_document) returns public.app_module
private.recipient_module(p_org, p_recipient) returns public.app_module   -- 'documents' si no existe
private.payslip_issue_link(p_org, p_recipient, p_nonce, p_hash, p_email, p_sha256, p_expires_at,
    p_actor, p_ip) returns uuid       -- como sig_issue_link, con params {documentId, recipientId,
                                      -- payslip: true} y created_by = p_actor
private.payslip_dispatch(p_org, p_batch, p_links jsonb, p_actor, p_ip) returns jsonb
    -- p_links = [{itemId, tokenNonce, tokenHash}] (1..40, sin repetidos); por ítem: lock
    -- 'for update skip locked', reglas de las decisiones 26 a 28; si no quedan 'ready' →
    -- lote 'sent', sent_at, org_notifications 'payslip_batch_sent'. Devuelve
    -- {dispatched, failed, skipped, outboxIds}. Audita 'payslip.items_dispatched' por llamada.
start_payslip_batch_send(p_org, p_batch, p_ip) returns void                       payslips:edit
    -- draft → sending; exige >= 1 ítem 'ready'; audita 'payslip.batch_send_started'.
dispatch_payslip_items(p_org, p_batch, p_links jsonb, p_ip) returns jsonb         payslips:edit
payslip_dispatch_queue(p_limit int default 40) returns table (organization_id, batch_id, item_id)
                                                                                  solo service role
payslip_dispatch_items_service(p_batch uuid, p_links jsonb) returns jsonb         solo service role
    -- actor = send_started_by del lote; si ese usuario ya no tiene membresía activa con
    -- payslips:edit (u owner/admin), no despacha y devuelve {paused: true} (decisión 26)
    -- payslip_dispatch_queue reparte en ronda por lote (decisión 26) y marca 'scan_timeout'
    -- los ready con archivo pending 24 h después de send_started_at (decisión 27)
replace_payslip_item(p_org, p_item, p_file jsonb, p_match jsonb, p_ip) returns uuid
                                                                                  payslips:edit
    -- ítem 'dispatched' con destinatario pending o declined. pending: status 'cancelled',
    -- revoca link, evento 'cancelled'. declined: el destinatario NO cambia (trigger terminal),
    -- solo revoca el link (evento 'link_revoked'). En los dos: ítem → 'replaced', ítem nuevo
    -- 'ready' con replaces_item_id (mismo empleado, misma verificación que add_payslip_item),
    -- lote → 'sending'. Firmado → 'already_signed' (P0001).
retry_payslip_items(p_org, p_batch, p_items uuid[], p_ip) returns integer         payslips:edit
    -- failed (no_email, employee_not_eligible, scan_timeout, dispatch_failed) → ready; lote →
    -- 'sending'; audita 'payslip.items_retried' (decisión 27).
void_payslip_item(p_org, p_item, p_reason text, p_ip) returns void      payslips:edit + records:edit
    -- decisión 55: destinatario signed o signed_offline; borra sus employee_files (signature,
    -- signature_evidence, signature_offline), revoca link, ítem → 'voided'; audita.
resume_payslip_batch_send(p_org, p_batch, p_ip) returns void                      payslips:edit
    -- decisión 26: send_started_by = auth.uid() en un lote 'sending'; audita.
cancel_payslip_batch(p_org, p_batch, p_ip) returns jsonb                          payslips:edit
    -- lock for update del lote; draft: borra ítems y stored_files, devuelve {objectPaths}
    -- (también en payslip_object_trash); sending/sent: cancela los pendientes (revoca links),
    -- borra los 'ready' y 'failed' (paths), lote 'cancelled'; firmados y rechazados intactos.
    -- Si algún pendiente ya tenía viewed_at, lo devuelve en {viewedCount} (decisión 54).
remind_payslip_recipients(p_org, p_batch, p_recipients uuid[], p_ip) returns jsonb payslips:edit
    -- <= 500; mismos límites que remind_document por destinatario; {reminded, rateLimited, skipped}.
reissue_payslip_links(p_org, p_batch, p_links jsonb, p_ip) returns jsonb          payslips:edit
    -- [{recipientId, tokenNonce, tokenHash}] <= 200; como issue_signature_link (pending, 5/día),
    -- vence a now() + link_days del lote; {issued, rateLimited, skipped}.
-- B6 que cambian (create or replace copiando el cuerpo vigente; ver "Funciones compartidas"):
remind_document, cancel_document, issue_signature_link     -> require_access(org,
    array[private.recipient_module(org, recipient)], 'edit'); en recibos:
    - issue_signature_link llama a private.payslip_issue_link (no a sig_issue_link, que arma
      params sin payslip) con employee_mail(org, id, stage = 'exited') y sin acotar a due_date;
    - remind_document: params payslip:true; sin link vivo → 'link_expired' (P0001), nunca el
      document_reminder genérico (decisión 41)
mark_document_signed_offline                               -> recipient_module:edit + records:edit
list_signature_events                                      -> recipient_module:view (IP/UA con edit)
private.sig_link_info(p_org, p_recipient)                  -> can_access(org, recipient_module, 'view')
authorize_file_download                                    -> kinds de destinatario por recipient_module
                                                              (document_recipient: view; evidencia y
                                                              papel: edit, como hoy); employee_file:
                                                              records:view y, si category = 'payslips',
                                                              también payslips:view (decisión 34)
signature_sign                                             -> sin document_signed en recibos; versión
                                                              de consentimiento '[vp][0-9]+' y la letra
                                                              tiene que coincidir con el tipo (decisión 29)
signature_consents (check consent_version)                 -> drop + add con '^[0-9]{4}-[0-9]{2}-[vp][0-9]+$'
signature_decline                                          -> document_declined con módulo payslips
signature_resolve / signature_evidence_context             -> + document.kind
email_run_automations                                      -> document_reminder: excluye destinatarios
                                                              cuyo documento tiene payslip_batch_id (join)
private.email_daily_cap(p_org)                             -> 500 + signature_* del día UTC de la empresa
private.can_view_people(org)                               -> + 'payslips' (T1)
private.documents_file_immutable                           -> + payslip_batch_id
políticas documents_select, document_recipients_select     -> por módulo, nivel view
política signature_events_select                           -> por módulo, nivel edit (como hoy)
política employee_files_select, stored_files_select        -> decisión 34 (T1)

-- T3: recordatorios y escalamiento
run_payslip_reminders(p_now timestamptz default now(), p_limit int default 500) returns integer
                                                                                  solo service role
    -- decisiones 39, 42 y 43; zona horaria y send_hour_local de la empresa (o de payslip_settings);
    -- recordatorio: signature_reminder con params {payslip, automatic, step}, evento 'reminded',
    -- reminded_at; escalamiento: kind 'payslip_escalation', recipient_type 'employee' (el líder),
    -- params {batchId, managerEmployeeId}.
payslip_escalation_render_vars(p_id uuid) returns jsonb                           solo service role
    -- {documentName, label, names: [<= 30], more: n}; solo pendientes actuales del lote que
    -- reportan a ese líder; sin montos.
```

### Server functions

Patrón de B2, B6 y B13: `src/lib/payslips.functions.ts` (zod) + `src/server/payslips/*` +
`src/lib/payslips/{types,schemas,queries,hooks}.ts`. El contexto se arma con
`requireModule(session, ["payslips"], level)` (403 antes que nada).

| Función                                                                                                                                    | Método          | Permiso                               | Qué hace                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------ | --------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getPayslipSettingsFn` / `savePayslipSettingsFn`                                                                                           | GET / POST      | view / edit                           | configuración por empresa                                                                                                                                                                                      |
| `listPayslipPeriodsFn`                                                                                                                     | GET             | view                                  | lotes de los últimos 12 períodos + `payslip_batch_stats`                                                                                                                                                       |
| `getPayslipBatchFn` / `listPayslipItemsFn`                                                                                                 | GET             | view                                  | lote + conteos; filas paginadas de `payslip_item_rows` con filtros                                                                                                                                             |
| `getMissingPayslipEmployeesFn`                                                                                                             | GET             | view                                  | `payslip_missing_employees`                                                                                                                                                                                    |
| `listPayslipEmployeesFn`                                                                                                                   | GET             | edit                                  | `payslip_eligible_employees` (selector)                                                                                                                                                                        |
| `createPayslipBatchFn` / `updatePayslipBatchFn`                                                                                            | POST            | edit                                  | lote en borrador                                                                                                                                                                                               |
| `matchPayslipItemsFn`                                                                                                                      | POST            | edit                                  | `src/server/payslips/match.ts`: CUIL → DNI → HMAC → `payslip_match_candidates` → confirmación de CUIL (decisión 15) → decisión pura por ítem (≤ 200 por llamada)                                               |
| `uploadPayslipItemFn`                                                                                                                      | POST (FormData) | edit                                  | `validateUpload` + `checkPdfActiveContent` + verificación 1 a 1 del identificador (decisión 20) + nombre de descarga del servidor (decisión 44) + `storeThenCommit` a `payslipObjectPath` + `add_payslip_item` |
| `removePayslipItemFn`                                                                                                                      | POST            | edit                                  | `remove_payslip_item` + `removeObject`                                                                                                                                                                         |
| `replacePayslipItemFn`                                                                                                                     | POST (FormData) | edit                                  | subida + `replace_payslip_item` + despacho del ítem nuevo                                                                                                                                                      |
| `sendPayslipBatchFn`                                                                                                                       | POST            | edit                                  | `start_payslip_batch_send` + primeros 40 links derivados + `dispatch_payslip_items`; sin `sendSoon` (decisión 26)                                                                                              |
| `cancelPayslipBatchFn`                                                                                                                     | POST            | edit                                  | `cancel_payslip_batch` + `removeObject` de los paths                                                                                                                                                           |
| `retryPayslipItemsFn` / `resumePayslipBatchSendFn`                                                                                         | POST            | edit                                  | `retry_payslip_items` (decisión 27) / `resume_payslip_batch_send` (decisión 26)                                                                                                                                |
| `voidPayslipItemFn`                                                                                                                        | POST            | edit + `records:edit`                 | `void_payslip_item` (decisión 55)                                                                                                                                                                              |
| `remindPayslipRecipientsFn` / `reissuePayslipLinksFn`                                                                                      | POST            | edit                                  | masivos (links derivados en el Worker)                                                                                                                                                                         |
| `remindPayslipFn`, `cancelPayslipFn`, `reissuePayslipLinkFn`, `markPayslipSignedOfflineFn`, `listPayslipEventsFn`, `downloadPayslipFileFn` | POST / GET      | edit (offline: + records:edit) / view | envoltorios con `["payslips"]` sobre los servicios de B6 (`src/server/signatures/service.ts`, `src/server/documents/service.ts`, `getFileDownloadUrl`): **no** se tocan las server functions de Documentos     |
| `exportPayslipBatchCsvFn`                                                                                                                  | GET             | view                                  | CSV: legajo, nombre, área, sede, estado, enviado, visto, firmado, rechazo y motivo, vencimiento; sin CUIL ni mails; celdas neutralizadas                                                                       |
| `listEmployeePayslipsFn`                                                                                                                   | GET             | view                                  | recibos de un empleado (para el panel del legajo, T10)                                                                                                                                                         |

Errores (`src/server/payslips/errors.ts`, códigos estables para i18n):

- `invalid`, `forbidden`, `not_found`;
- `duplicate_item`, `match_mismatch`, `not_eligible`;
- `pdf_active_content`, `too_large`, `unsupported_type`, `file_infected`;
- `batch_not_draft`, `nothing_to_send`, `already_signed`, `rate_limited`;
- `link_secret_missing`, `encryption_unavailable`;
- `link_expired`, `scan_pending`, `feature_disabled`, `batch_paused`, `org_tax_id_missing`.

## Tareas

Orden y paralelismo:

```text
P0 → T0 → ┬ T1 (DB) → T2 (DB + B6) ┬→ T4 (servidor) → T3 (recordatorios, cron, mails) ┐
          ├ T5 (cliente PDF/ZIP) ──┘          │                                      │
          └ T8 (módulo en TS)                 ├→ T9 (página pública y constancia)    │
                                              └→ T6 (asistente) → T7 (panel) → T10 ──┤
                                                     T11 (opcional, después de T9) ──┤
                                                                        T12 → T13 → T14
```

Tests: los `*.test.sql` son pgTAP en `supabase/tests/database/`; donde dice "(+ test)" o
"(+ tests)" es un test de vitest al lado del archivo (`<archivo>.test.ts`).

### P0. Prueba de concepto (sí/no) — esfuerzo alto

Rama descartable `poc/b15-pdf`, que no se mergea. El resultado (sí/no y números) lo vuelca la T0
en `docs/B15-DESIGN.md`.

1. **Muestras:**
   - Un script (en el scratchpad) genera con `pdf-lib` un PDF de 500 páginas y otro de 2.000.
     Cada página lleva "CUIT 30-…" del empleador, "CUIL 20-…" válido, "Legajo N°" y texto de
     relleno; algunas tienen hoja de continuación y otras, dos copias.
   - El mismo script arma un ZIP con 500 PDFs y otro **en el límite** de la decisión 13 (2.000
     entradas), y un PDF de **3.000 páginas** (el límite propuesto).
   - Un caso de empleador persona física (CUIT 20-…) y uno con el CUIL partido en varios
     fragmentos de texto.
   - Si conseguís **2 o 3 PDFs reales anonimizados** de los sistemas de liquidación de los
     pilotos, se prueban también (decisión tuya). Se guardan **fuera del repo** (scratchpad), no
     se suben a ningún lado y se borran al terminar; el reporte de P0 no copia su contenido.
2. **Navegador** (página oculta en el dev server local):
   - `pdfjs-dist` con la configuración de la decisión 9 extrae el texto.
   - `groupPages` agrupa.
   - `pdf-lib` divide en un Web Worker, guardando cada salida como `Blob`.
   - `fflate` descomprime con los controles de la decisión 13.
   - Medir tiempo y **pico de memoria** de la pestaña (Chrome, administrador de tareas) con 500,
     2.000 y 3.000 páginas, y con el ZIP de 2.000 entradas.
   - Si hacen falta CMaps o fuentes estándar para extraer el texto de los recibos reales.
   - Con `CSP_ENFORCE` en `true` **solo en local** y `worker-src 'self'`: cero violaciones en la
     consola.
3. **Firma digital:** detectar la firma de un PDF firmado (si no hay muestra, queda "verificar").
4. **Servidor** (`wrangler dev`):
   - CPU de la asignación de 200 CUILs: 800 HMACs (decisión 15) más hasta 200 descifrados
     AES-GCM, y CPU de descifrar 2.000 CUIL (el respaldo en el peor caso).
   - CPU y tamaño de bundle de `unpdf` extrayendo un recibo (para la decisión 20).
   - Tamaño de la salida del servidor de `bun run build` con y sin el import de pdf.js en una
     ruta (decisión 8).
5. **Criterio de aceptación:** el CUIL se encuentra en ≥ 99 % de las páginas sintéticas, sin
   falsos positivos con el CUIT del empleador; 500 páginas se procesan en < 60 s en una notebook
   media; el archivo en el límite entra con un pico de memoria menor a 1,5 GB (si no, el límite
   baja a lo que entró); el CSP no tiene violaciones; el bundle del Worker no crece más de
   50 KB. Si falla algo, la T0 ajusta límites o decisiones antes de construir.

### T0. Contrato — esfuerzo alto

Escribir `docs/B15-DESIGN.md` contra el código del momento:

- nombres exactos de migraciones, columnas, constraints y firmas de RPCs y server functions;
- el cuerpo vigente de cada función compartida que se redefine (ver "Funciones compartidas") y
  quién la toca;
- los resultados de P0;
- cómo se marca `params.payslip` en el render;
- cómo se suprime un escalamiento sin pendientes. Hoy el worker no tiene ese camino: `render`
  solo puede fallar (`RenderError` → `failed` permanente). Opciones: un código `nothing_pending`
  que `src/server/email/worker.ts` traduce a `markSuppressed` (la RPC `email_mark_suppressed`
  ya acepta motivos `^[a-z0-9_]{1,64}$`), o aceptar que quede `failed`. Por defecto, la primera
  (T3 toca `worker.ts`);
- las rutas exactas de TanStack;
- la versión fija de `pdfjs-dist` y `fflate`, y el navegador mínimo que pide esa versión de pdf.js;
- el interruptor `PAYSLIPS_ENABLED` (decisión 56): dónde se lee (`src/server/env.ts`), cómo
  llega al menú y qué tarea toca `wrangler.jsonc` / `src/server/env.ts` (archivos compartidos:
  los serializa el coordinador). No es un secreto: va en `vars` de `wrangler.jsonc`, arriba
  (producción, `"false"`) y en `env.staging` (`"true"`), porque `vars` no se hereda entre
  entornos (verificar). Nadie toca `.dev.vars`; si falta la variable, cuenta como apagado
  salvo en el servidor de desarrollo local;
- la decisión 34 (permiso de la carpeta Recibos del legajo) según lo que hayas elegido, y si
  `upload_employee_file` exige `payslips:edit` para la categoría `payslips`;
- si `private.document_module` usa el helper con join o la columna copiada (decisión 33, según
  la medición de T2);
- **el modelo de lote** (B15 es el dueño, ver "Dependencias con otros bloques"): por defecto la
  tabla genérica `document_batches` + `documents.batch_id` con `payslip_batches` como extensión
  1:1; `documents.payslip_batch_id` solo si decidís no compartir el modelo con B16. Con la
  genérica, renombra de forma coherente en el modelo, las RPCs, las policies,
  `private.document_module`, `documents_file_immutable`, `document_rows` y el filtro de
  `listDocuments`;
- la **lista de archivos exclusivos por tarea**, confirmando la de abajo.

Sin código.

### Parte A. Base de datos

**T1. Lotes, ítems y asignación — esfuerzo alto (no bajar)** (en paralelo con T5 y T8)

- **Archivos:** `supabase/migrations/20270102000000_payslips_enums.sql`,
  `supabase/migrations/20270102000100_payslips.sql`,
  `supabase/tests/database/b15_payslips_rls.test.sql` y
  `supabase/tests/database/b15_payslips_rpcs.test.sql`. Agrega overrides en
  `00_security_lint.test.sql` (`sec_probe_cases`) solo si alguna RPC lo necesita.
- **Contenido:**
  - enums;
  - `payslip_settings`, `payslip_batches` y `payslip_batch_items`, y
    `private.payslip_object_trash`;
  - `documents.payslip_batch_id` y `document_rows` recreada con la columna al final;
  - área `payslips`: check de layout, `register_stored_file` (copiando el cuerpo de
    `20261222000100_buddy.sql`) y `stored_files_select`;
  - `employee_files_select` (decisión 34, según lo que fije la T0);
  - `private.can_view_people`, `private.matrix_modules()` y `private.valid_permission_matrix()`
    con `payslips` (copiando `20261221100100_absences.sql`);
  - `private.payslip_eligible`;
  - la vista `payslip_item_rows` (usa `private.sig_link_info`, que T2 corrige: hasta T2, sus
    columnas de link salen vacías para quien no tiene `documents:view`, y el test lo tiene en
    cuenta);
  - las RPCs de T1.
- **Tests:**
  - aislamiento entre empresas en las tres tablas y la vista;
  - sin `payslips:view`, `select` devuelve 0 filas;
  - con la decisión 34 por defecto: `records:view` sin `payslips:view` **no** ve los
    `stored_files` del área `payslips` ni las filas de `employee_files` con categoría
    `payslips`, y sí las demás; con `records:view` + `payslips:view` ve las dos;
  - `'payslips' = any (private.matrix_modules())` y una invitación con `{"payslips": "edit"}`
    pasa `valid_permission_matrix`;
  - `create_payslip_batch`: período que no es día 1, `reminder_days` desordenado, `link_days`
    fuera de rango y `source_signed` con `split_pdf` se rechazan;
  - `add_payslip_item`:
    - se rechazan: empleado de otra empresa, egresado hace más de 120 días, ingreso posterior
      al período, empleado repetido en el lote, MIME distinto de PDF,
      `scanStatus = 'infected'`, más de 2.000 ítems, lote `cancelled`, el mismo `file_id` en
      dos ítems y un
      `docHmacs` que no es el del empleado elegido (`match_mismatch`);
    - funciona con un egresado reciente, con `manual` sin identificador y con un lote `sent`,
      que pasa a `sending`;
    - 20 `match_mismatch` seguidos dan `rate_limited`;
  - `remove_payslip_item`: solo `ready` o `failed`, borra `stored_files`, deja el path en
    `payslip_object_trash` y lo devuelve; `payslip_trash_done` lo saca;
  - `payslip_match_candidates`: no devuelve columnas sensibles, `matched_hmac` es siempre uno de
    los de entrada, encuentra por `document_hmac` y por legajo, y da `rate_limited` al pasar el
    límite por identificador (no por llamada);
  - `payslip_missing_employees` y `payslip_batch_stats`: conteos correctos con datos armados;
  - recibos cruzados (decisión 55): A firmó el de B y B el de A; después de anular los dos,
    ambos figuran en `payslip_missing_employees` y se pueden crear dos ítems nuevos en el mismo
    lote (el único parcial por empleado ignora `voided`; cada archivo nuevo tiene otro
    `file_id`);
  - `payslip_purge_drafts`: solo borradores viejos y nunca enviados;
  - cada escritura deja su fila en `audit_log`;
  - las funciones de service role no son ejecutables por `authenticated`.

**T2. Integración con B6, despacho y acciones masivas — esfuerzo alto (no bajar)** (después de T1)

- **Archivos:** `supabase/migrations/20270102000200_payslips_b6.sql`,
  `supabase/tests/database/b15_payslips_b6.test.sql`,
  `supabase/tests/database/b15_payslips_dispatch.test.sql` y overrides en
  `00_security_lint.test.sql` si hacen falta. Los tests 12 a 15, 17, 18 y 34 a 36 tienen que
  seguir en verde **sin cambios**; si alguno afirma el texto viejo de una política, se ajusta lo
  mínimo y se reporta como desvío. El probe del check 7 llama a `authorize_file_download` con
  `p_id` nulo: `private.recipient_module` tiene que devolver `documents` para un id nulo o
  inexistente, así el permiso falla con `42501` antes de leer nada.
- **Contenido:** todo lo listado en "T2" de las RPCs.
- **Tests:**
  - **Permisos:**
    - con `documents:edit` y sin `payslips`: `remind_document`, `cancel_document`,
      `issue_signature_link`, `mark_document_signed_offline`, `list_signature_events` y
      `authorize_file_download` (los tres kinds) sobre un recibo dan `42501`;
    - con `payslips:edit` funcionan, y sobre un documento común dan `42501`;
    - la firma en papel sin `records:edit` da `42501`;
    - con `documents:view`, `document_rows`, `documents`, `document_recipients` y
      `signature_events` no muestran recibos;
    - con `payslips:view` solo, `payslip_item_rows` trae `expires_at` y `viewed_at` (corrección
      de `private.sig_link_info`) y `signature_events` sigue pidiendo `edit`;
    - `authorize_file_download` kind `employee_file` sobre un recibo firmado: con
      `records:view` sin `payslips:view` da `42501` (decisión 34 por defecto);
    - `explain analyze` de una página de `payslip_item_rows` con 24.000 destinatarios armados:
      se anota el tiempo en el reporte (decisión 33).
  - **Consentimiento:** `signature_sign` acepta `2027-01-p1` en un recibo y lo rechaza en un
    documento común (`consent_mismatch`), y al revés con `-v1`; el check nuevo de
    `signature_consents` acepta las filas existentes.
  - **Reemisión y recordatorio de recibos:** `issue_signature_link` sobre un recibo de un
    egresado usa el mail personal y no se acota a la fecha límite; `remind_document` con el link
    vencido da `link_expired` y no encola `document_reminder`.
  - **Anular, reintentar, retomar:** `void_payslip_item` sin `records:edit` da `42501`; con los
    dos permisos borra solo las filas de `employee_files` de ese destinatario y deja documento,
    destinatario, constancia y eventos; `retry_payslip_items` no acepta `file_infected`; el
    despacho por service role con un `send_started_by` sin permiso devuelve `paused`.
  - **Despacho:**
    - crea documento, destinatario, link, eventos y outbox con `params.payslip = true`;
    - es idempotente (un ítem ya despachado se saltea);
    - `pending_scan` se saltea; sin mail → `failed`; egresado no elegible → `failed`;
    - el vencimiento queda acotado por la fecha límite;
    - sin `ready` → lote `sent` y notificación `payslip_batch_sent`;
    - el actor del despacho por service role es `send_started_by`.
  - **Reemplazar:** con pendiente cancela el anterior, revoca su link y crea el nuevo; con
    rechazado el destinatario sigue `declined`, solo se revoca el link y el ítem queda
    `replaced`; con firmado da `already_signed`.
  - **Cancelar lote:** en draft borra todo (paths en `payslip_object_trash`); en sent cancela
    solo los pendientes y devuelve `viewedCount`; un despacho que corre después de cancelar no
    crea nada (relee `status` con el lock).
  - **Reparto:** con dos lotes en `sending` de empresas distintas (2.000 y 100 ítems),
    `payslip_dispatch_queue(40)` devuelve ítems de los dos; un archivo `pending` de más de 24 h
    queda `failed` con `scan_timeout`.
  - **Masivos:** respetan los límites por destinatario.
  - **Firma:** un recibo firmado no crea `document_signed`; el rechazo crea `document_declined`
    con módulo `payslips`; `signature_resolve` devuelve `kind`.
  - **Automatizaciones y cuota:**
    - `email_run_automations` (`document_reminder`) no toca recibos y sigue recordando
      documentos comunes;
    - con 600 mails `signature_request` del día, una invitación con cuota todavía se encola.
  - **Regresión de B6:** documentos comunes intactos (enviar, firmar, rechazar, papel,
    descargas).

**T3. Recordatorios, escalamiento, cron y mails — esfuerzo alto (no bajar)** (después de T4)

- **Archivos:**
  - `supabase/migrations/20270102000300_payslips_reminders.sql` y
    `supabase/tests/database/b15_payslips_reminders.test.sql`;
  - `src/server/payslips/jobs.ts` (+ test) y `src/server/cron/jobs.ts`, con tres entradas
    antes de `email.drain`:
    - `payslips.dispatch`: cada minuto, 15 s, 40 ítems;
    - `payslips.reminders`: `minute % 10 === 7`, 15 s;
    - `payslips.purge_drafts`: 03:30 UTC, 20 s;
  - `src/server/email/render.ts` (+ test): variantes con `payslip` y el caso
    `payslip_escalation`;
  - `src/server/email/payslip-escalation-render.ts` (+ test) y `src/server/email/queue.ts`
    (mezcla de `payslip_escalation_render_vars`, como hace con los avisos al líder);
  - `src/server/email/context.ts` si el schema lo pide;
  - `src/server/email/worker.ts` (+ test), solo para traducir `nothing_pending` a
    `markSuppressed` (ver T0);
  - `src/locales/{es,en}/email.ts` (claves nuevas `payslipRequest.*`, `payslipReminder.*` y
    `payslipEscalation.*`).
- **Jobs:** `payslips.dispatch` arma los links en el Worker y llama a
  `payslip_dispatch_items_service` por lote; si vuelve `paused`, no reintenta en ese tick.
  `payslips.purge_drafts` purga borradores y además reintenta `payslip_trash_pending` (borra el
  objeto con `removeObject` y, si salió bien, `payslip_trash_done`).
- **Tests:**
  - dos empresas con husos distintos;
  - solo a la hora local; un recordatorio por paso; con pasos salteados, solo el último;
  - vencidos y lotes cancelados no reciben nada;
  - tope por corrida;
  - escalamiento:
    - una vez por lote y líder;
    - solo reportes directos pendientes;
    - nada si el líder es egresado o no tiene mail laboral;
    - las variables no traen montos ni motivos;
  - render: nombres con HTML se escapan; asunto sin saltos de línea;
  - un escalamiento sin pendientes queda `suppressed` (`nothing_pending`), no `failed`;
  - un objeto que no se pudo borrar queda en `payslip_object_trash` y el job siguiente lo borra.

### Parte B. Servidor y cliente

**T4. Server functions y servicios — esfuerzo alto** (después de T2, T5 y T8)

- **Archivos:**
  - `src/lib/payslips.functions.ts`;
  - `src/server/payslips/{service,match,upload,dispatch,purge,pdf-guard,errors}.ts`
    (+ tests de `match`, `pdf-guard`, `dispatch` y `upload`);
  - `src/lib/payslips/{types,schemas,status,queries,hooks,csv}.ts` (+ tests);
  - `src/server/files/storage.ts` (`payslipObjectPath`);
  - `src/server/documents/service.ts` (solo el filtro `.is("payslip_batch_id", null)` de
    `listDocuments`; PostgREST filtra por una columna aunque no esté en el `select`, así que
    **no** se toca `src/lib/files/mapping.ts`, que es de T7);
  - `scripts/org-lifecycle.ts` (tres tablas en `EXPORT_TABLES` y la carpeta `files/payslips/`
    en `storedFileEntry`, con su test).
- **`match.ts`:**
  - `matchIdentifiers(ctx, items)` usa `getOrgKeyring`, `documentHmac` (tipos `""` y `dni`),
    `payslip_match_candidates`, `payslip_fallback_candidates` y la confirmación de CUIL con el
    cliente admin (`openSensitiveRow` + `keyLookup`, solo la columna `cuil`), solo sobre los ids
    de los candidatos y el respaldo acotado (decisión 15);
  - `verifyIdentifier(ctx, employeeId, identifier)`: la verificación 1 a 1 de la subida
    (decisión 20), sin pasar por el oráculo;
  - `decideMatch(...)` es una función **pura**, con tests de todos los motivos: `not_found`,
    `no_identifier`, `multiple_candidates`, `cuil_mismatch`, `conflict`, `not_eligible` y
    `no_email`.
- **`upload.ts`:** pisa `originalName` con el nombre de la decisión 44 y pasa `source_entry` /
  `source_name` por `maskDigitRuns` (de `src/lib/payslips/cuil.ts`, T5).
- **`pdf-guard.ts`:** la búsqueda de la decisión 46 fuera de `stream … endstream` y con límite
  de nombre; tests con un PDF limpio que tiene la secuencia `/JS` dentro de un stream
  comprimido (no se rechaza) y uno con `/JavaScript` en un diccionario (se rechaza).
- **Interruptor:** todas las server functions de escritura chequean `PAYSLIPS_ENABLED`
  (decisión 56) antes que nada, con el helper que fije la T0.
- **Criterio de aceptación:**
  - ningún log lleva CUIL, nombre, mail ni token;
  - una llamada sin `payslips` da 403;
  - un `uploadPayslipItemFn` con un CUIL de otro empleado da `match_mismatch`, y subir 500
    recibos seguidos no da `rate_limited`;
  - el `original_name` guardado es el del servidor aunque el archivo se llame
    `20123456789 PEREZ JUAN.pdf`;
  - un PDF con `/JavaScript` da `pdf_active_content`.

**T5. Lectura, asignación previa y división en el navegador — esfuerzo alto** (en paralelo con T1)

Tiene esfuerzo alto porque procesa archivos no confiables en el navegador.

- **Archivos:**
  - `src/lib/payslips/{cuil,limits}.ts` (+ tests);
  - `src/lib/payslips/client/{types,pdf-text,identifiers,group-pages,signature-detect,zip,split}.ts`
    y `src/lib/payslips/client/split.worker.ts`, con tests de `identifiers`, `group-pages`,
    `zip`, `split` y `pdf-text` (fixtures generados en el test con `pdf-lib`; pdf.js en node
    con el build legacy si hace falta);
  - `src/security-headers.ts` (`worker-src 'self'`) y su test;
  - `package.json` y `bun.lock` (`pdfjs-dist`, `fflate`).
- **`cuil.ts`:**
  - `normalizeCuil`; `isValidCuil` **reexportado** de `src/lib/people/schemas.ts` (no se copia);
  - `isPersonCuil`;
  - `dniVariantsFromCuil` (con y sin el cero inicial);
  - `maskCuil` y `maskDigitRuns` (decisión 17).
- **Cliente:** cada salida de `split` y `zip` es un `Blob`; `selfCheck(blob, cuil)` vuelve a
  extraer el texto del recibo separado y confirma el CUIL antes de subirlo (decisión 20); el
  import de pdf.js y fflate va detrás del guard de cliente de la decisión 8.
- **Criterio de aceptación:**
  - los casos borde de las decisiones 13, 14, 17 y 18 tienen test, incluido el empleador con
    CUIT de persona física (se excluye por `tax_id`);
  - el CUIT del empleador nunca cuenta como CUIL;
  - un ZIP con una entrada que miente su tamaño corta al pasar el límite;
  - un PDF con firma no se divide;
  - un corte corrido una página falla en `selfCheck`;
  - el import de pdf.js y fflate es dinámico: ni el bundle inicial del cliente ni la salida del
    servidor crecen (comparar `bun run build` antes y después, las dos carpetas).

**T8. Módulo `payslips` en la app — esfuerzo medio** (en paralelo con T1)

Medio y no bajo: toca permisos (presets, matriz y la detección de preset) y tiene que coincidir
exacto con la lista de módulos que T1 pone en `matrix_modules` y `valid_permission_matrix`.

- `src/lib/people/types.ts` (`APP_MODULES`, después de `documents`) y
  `src/lib/admin/{types,permission-presets}.ts` (`MATRIX_MODULES` y decisión 36), con
  `src/lib/admin/admin.test.ts` (matriz de cada preset, `read_only` con `payslips: none`, `hr`
  con `edit`, y que un `hr` viejo sin `payslips` da `custom`).
- La etiqueta en `src/routes/dashboard.admin.tsx`, el texto de ayuda de la decisión 36 y las
  claves nuevas en `src/locales/{es,en}/admin.ts` (`modules.payslips`) y `shell.ts`
  (`nav.payslips`).
- `/dashboard/payslips` queda cubierto por `moduleForPath` (`src/lib/module-links.ts`) al sumar
  el módulo: no hace falta tocarlo; el test de `module-links` suma un caso.
- Se mergea junto con T1: guardar `payslips` en `module_permissions` necesita el valor del enum
  y las dos funciones de matriz.

**T9. Página pública y constancia — esfuerzo alto** (después de T2; en paralelo con T4)

- **Archivos:**
  - `src/lib/signatures/{consent,types,schemas}.ts` (+ test), con `consentText` por tipo,
    `CONSENT_VERSION_PAYSLIP = "2027-01-p1"` y la clave nueva `consent.payslipText` (con
    `{company}`, `{document}` y `{sha}`);
  - `src/server/signatures/public.ts`: el servidor rearma el texto **y elige la versión** con el
    `kind` que leyó de la base, nunca con el que manda la página (hoy manda `CONSENT_VERSION`
    fijo);
  - `src/server/signatures/evidence-pdf.ts`, que imprime "Recibo de haberes";
  - `src/components/signature-public/**`;
  - `src/locales/{es,en}/signaturePublic.ts`: claves nuevas marcadas con el comentario
    `// DRAFT_LEGAL: pendiente de revisión legal (B15)`.
- **Tests:**
  - el texto de recibo y el de documento son distintos, y el servidor rechaza un texto de
    documento para un recibo (`consent_mismatch`);
  - la constancia de un recibo dice que lo es;
  - el flujo de documentos comunes no cambia.

### Parte C. Pantallas

**T6. Asistente de carga — esfuerzo medio** (después de T4 y T5)

- **Archivos:**
  - rutas `src/routes/dashboard.payslips.index.tsx` (esqueleto), `dashboard.payslips.new.tsx`
    (asistente) y `dashboard.payslips.$batchId.tsx` (esqueleto), y `src/routeTree.gen.ts`;
  - `src/components/payslips/wizard/**`;
  - `src/locales/{es,en}/payslips.ts`, namespace nuevo (se descubre solo);
  - la entrada de menú en `src/components/dashboard-shell.tsx`.
- **Pasos del asistente:** datos del lote → archivo → revisión → subida → confirmación
  (decisiones 1 a 24). Recibe `?batch=<id>` para retomar un borrador (con el control de
  SHA-256 de la decisión 24).
- **Bordes:** sin CUIT de la empresa no deja analizar y lleva a Ajustes (decisión 14); en
  pantallas de menos de 1024 px muestra el aviso de solo escritorio (decisión 57); con
  `encryption_unavailable` ofrece solo asignación manual; la subida muestra progreso, se puede
  pausar y retoma los fallidos; cerrar la pestaña en medio pide confirmación
  (`beforeunload`).
- **Criterio de aceptación:**
  - probado con los tres perfiles del brief;
  - con `payslips:view` el asistente no aparece y la llamada directa da 403;
  - un lote de 500 páginas sintéticas llega a "confirmar envío" sin errores en la consola;
  - retomar con otro archivo avisa y no mezcla (decisión 24).

**T7. Panel de cumplimiento y configuración — esfuerzo medio** (después de T6)

- **Archivos:**
  - `src/routes/dashboard.payslips.index.tsx` y `dashboard.payslips.$batchId.tsx`, completando
    los esqueletos, con loader SSR e hidratación;
  - `src/components/payslips/dashboard/**`;
  - un diálogo de configuración (`payslip_settings`) dentro de la pantalla de recibos, para no
    tocar `dashboard.settings.tsx`;
  - claves nuevas en `payslips.ts`;
  - notificaciones (decisión 31): `src/lib/files/types.ts` (`ORG_NOTIFICATION_KINDS`),
    `src/lib/files/mapping.ts` (`toOrgNotificationRow` y sus params), su test,
    `src/components/notifications-popover.tsx` (texto, icono y ruta por tipo) y las claves en
    `src/locales/{es,en}/shell.ts` (`notifications.*`; T8 ya terminó, no hay choque). Con el
    orden recomendado, B14 ya generalizó la campana (mapa por kind, su T8): T7 solo agrega sus
    entradas; si B15 llegara antes que B14, la generaliza T7.
- **Contenido:** decisiones 37, 38, 41, 42, 54 y 55 (cancelar con aviso si ya se vio, anular un
  firmado), reintentar fallidos y retomar un envío pausado (decisiones 26 y 27), "esperando
  antivirus", export CSV y línea de tiempo con IP solo con `edit`.
- **Criterio de aceptación:** estados vacíos y de error de la decisión 57; el detalle se usa en
  el celular (tabla → tarjetas); el popover muestra un rechazo de recibo con link al lote y no
  lo muestra a quien solo tiene `documents:view`.

**T10. Panel de recibos del legajo — esfuerzo medio** (después de T7)

- `src/components/payslips/employee-payslips-panel.tsx` (+ claves en `payslips.ts`): historial
  por empleado (período, tipo, estado, descargas con `downloadPayslipFileFn`).
- **No lo monta en el legajo:** lo monta B22 en la pestaña reservada `payslips` (ver
  dependencias). Si B22 no arranca, el coordinador decide si se agrega una pestaña en
  `src/routes/dashboard.records.tsx` como tarea aparte.

### Parte D. Firma en disconformidad (opcional, espera a tu abogado)

**T11. Disconformidad — esfuerzo alto (no bajar)** (después de T9; solo si lo decidís)

- **Cambios:**
  - `document_recipients.objection_reason` (3 a 1000 caracteres; solo con `status = 'signed'`);
  - `signature_sign` con `p_objection text default null`. Hay que hacer `drop function` y
    `create` con la firma nueva (copiando el cuerpo de T2, con la versión `[vp]`), volver a dar
    el grant a `service_role` y actualizar la llamada de `src/server/signatures/public.ts`. Solo
    vale para recibos; el texto de consentimiento incluye el motivo (y su hash lo cubre);
  - `signature_evidence_context` y la constancia imprimen "Firmado en disconformidad: …";
  - `org_notifications` `payslip_objection` (en una migración de enum aparte);
  - `document_rows` y `payslip_item_rows` suman `objection_reason`;
  - en el panel, "firmado en disconformidad" como subestado de firmado.
- **Archivos:** `supabase/migrations/20270102000400_payslips_objection.sql` (+ enum en
  `..._000350_...` si hace falta), `b15_payslips_objection.test.sql`, más los mismos archivos
  de T9 y T7.

### Cierre

**T12. Prueba de punta a punta — esfuerzo medio**

Con stack privado, Mailpit y la empresa de demo:

1. PDF sintético de 50 páginas con una hoja de continuación, una hoja de resumen con dos CUIL y
   un CUIL desconocido. Revisión: 47 asignados, 1 ambiguo y 1 sin asignar. Asignar a mano,
   excluir el resumen y enviar.
2. Ver salir los mails de a 40 por minuto (forzar `cron:tick`).
3. Firmar uno (con código incorrecto una vez) y ver la constancia en el legajo; rechazar otro y
   reemplazarlo; firmar uno en papel.
4. Forzar el cron en el día del recordatorio y del escalamiento: el líder recibe solo los
   nombres pendientes de su equipo.
5. ZIP con 10 PDFs, uno con firma digital: se sube sin cambios y el SHA-256 coincide con el
   original.
6. PDF firmado en modo único: bloqueado.
7. Usuario con `documents:view` y sin `payslips`: no ve recibos en ningún lado (Documentos,
   legajo según `records`, notificaciones, descargas directas → 403). Usuario con
   `records:view` sin `payslips:view`: no ve la carpeta Recibos del legajo (decisión 34 por
   defecto).
8. Cancelar un borrador: sus objetos ya no están en Storage y `payslip_object_trash` queda
   vacía.
9. Export CSV.
10. Un recibo firmado por la persona equivocada: anularlo (decisión 55), ver que salió de su
    legajo y mandarlo de nuevo a la persona correcta.
11. Un empleado sin mail: queda `failed`; cargarle el mail, reintentar y verlo despachado.
12. Con `PAYSLIPS_ENABLED` apagado: el menú no muestra Recibos y una llamada directa da 403.
13. En un celular (375 px): el asistente muestra el aviso de solo escritorio y el detalle del
    lote se usa sin scroll horizontal.

Con los tres perfiles del brief. Reporte con evidencia.

**T13. Revisión de seguridad — tres agentes en paralelo, esfuerzo alto (no bajar)**

- **Enfoque 1, recibo equivocado (el riesgo principal):**
  - agrupado de páginas y unión de ítems;
  - control del servidor sobre el identificador declarado y asignación manual auditada;
  - empleado repetido en el lote o en el período;
  - ítem de otra empresa o de otro lote;
  - TOCTOU entre la subida y el despacho (archivo inmutable, SHA-256 copiado al link);
  - verificación 1 a 1 de la subida y su límite de rechazos, `selfCheck` del navegador y anular
    un firmado equivocado (decisiones 20 y 55);
  - retomar un borrador sin duplicar;
  - reemplazar y cancelar;
  - qué pasa si el navegador miente en todo lo que manda.
- **Enfoque 2, permisos y datos:**
  - todos los puntos de la decisión 33 (lectura directa por REST incluida), con
    `private.sig_link_info` y `signature_events_select` en `edit`;
  - legajo y `records:view` (decisión 34), presets y `matrix_modules`;
  - `source_entry`, `source_name` y `original_name` sin CUIL ni nombres;
  - oráculo de asignación (rate limit, auditoría, nada sensible en la respuesta);
  - alcance del descifrado de CUIL;
  - CUIL, nombres o mails en logs, outbox, `audit_log` o eventos;
  - CSV;
  - notificaciones;
  - presets de invitación.
- **Enfoque 3, archivos, navegador y mails:**
  - versión y opciones de pdf.js y CSP;
  - ZIP bomb y entradas que mienten;
  - PDFs con contenido activo y antivirus `pending`;
  - límites de tamaño;
  - purga de borradores (Storage, `payslip_object_trash` y R2);
  - falsos positivos del control de contenido activo;
  - tamaño del bundle del Worker con pdf.js;
  - volumen y duplicados de recordatorios y escalamientos;
  - destinatarios equivocados (líder de otra empresa, egresado);
  - inyección en plantillas;
  - el presupuesto del cron con empresas grandes.

**T14. Cierre — coordinador**

1. Checks completos y `db reset` + `test db` + `db lint`.
2. Actualizar `docs/DATA.md` (tablas, área `payslips`, conservación y purga) y `docs/AUTH.md`
   (módulo `payslips`, su efecto sobre `documents` y sobre la carpeta Recibos del legajo).
   Anotar en el reporte el cambio de visibilidad de la decisión 58 y que el export de B10 sigue
   sin zip64.
3. Fila de B15 en `docs/plan/README.md`.
4. PR y merge.
5. Smoke test en staging como admin (detrás de Access).

### Archivos exclusivos por tarea (resumen; la T0 lo confirma)

| Tarea | Archivos                                                                                                                                                                                                                                                                                 |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0    | Ninguno del producto (rama descartable).                                                                                                                                                                                                                                                 |
| T0    | `docs/B15-DESIGN.md`.                                                                                                                                                                                                                                                                    |
| T1    | `..._000000_payslips_enums.sql`, `..._000100_payslips.sql`, `b15_payslips_rls.test.sql`, `b15_payslips_rpcs.test.sql`, `00_security_lint.test.sql` (solo overrides).                                                                                                                     |
| T2    | `..._000200_payslips_b6.sql`, `b15_payslips_b6.test.sql`, `b15_payslips_dispatch.test.sql`, `00_security_lint.test.sql` (solo overrides).                                                                                                                                                |
| T3    | `..._000300_payslips_reminders.sql`, `b15_payslips_reminders.test.sql`, `src/server/payslips/jobs.ts`, `src/server/cron/jobs.ts`, `src/server/email/{render,queue,context,worker,payslip-escalation-render}.ts` (+ tests), `src/locales/{es,en}/email.ts`.                               |
| T4    | `src/lib/payslips.functions.ts`, `src/server/payslips/{service,match,upload,dispatch,purge,pdf-guard,errors}.ts`, `src/lib/payslips/{types,schemas,status,queries,hooks,csv}.ts`, `src/server/files/storage.ts`, `src/server/documents/service.ts`, `scripts/org-lifecycle.ts` (+ test). |
| T5    | `src/lib/payslips/{cuil,limits}.ts`, `src/lib/payslips/client/**`, `src/security-headers.ts` (+ test), `package.json`, `bun.lock`.                                                                                                                                                       |
| T6    | `src/routes/dashboard.payslips.{index,new,$batchId}.tsx`, `src/routeTree.gen.ts`, `src/components/payslips/wizard/**`, `src/locales/{es,en}/payslips.ts`, `src/components/dashboard-shell.tsx`.                                                                                          |
| T7    | `src/routes/dashboard.payslips.{index,$batchId}.tsx`, `src/components/payslips/dashboard/**`, `src/locales/{es,en}/{payslips,shell}.ts`, `src/components/notifications-popover.tsx`, `src/lib/files/{types,mapping}.ts` (+ `mapping.test.ts`), `src/lib/org-notifications/**`.           |
| T8    | `src/lib/people/types.ts`, `src/lib/admin/{types,permission-presets}.ts`, `src/lib/admin/admin.test.ts`, `src/lib/module-links.test.ts`, `src/routes/dashboard.admin.tsx`, `src/locales/{es,en}/{admin,shell}.ts`.                                                                       |
| T9    | `src/lib/signatures/{consent,types,schemas}.ts`, `src/server/signatures/{public,evidence-pdf}.ts`, `src/components/signature-public/**`, `src/locales/{es,en}/signaturePublic.ts`.                                                                                                       |
| T10   | `src/components/payslips/employee-payslips-panel.tsx`, `src/locales/{es,en}/payslips.ts`.                                                                                                                                                                                                |
| T11   | `..._000400_payslips_objection.sql`, `b15_payslips_objection.test.sql` y los de T9 y T7.                                                                                                                                                                                                 |

`src/server/cron/jobs.ts`, `src/routeTree.gen.ts`, `src/components/dashboard-shell.tsx`,
`src/server/email/{queue,render,worker}.ts` (B16 y B20 también mezclan variables en
`queue.ts`), `src/lib/files/{types,mapping}.ts`, `src/locales/{es,en}/shell.ts`,
`scripts/org-lifecycle.ts` y `00_security_lint.test.sql` también los tocan otros bloques:
dentro de B15 los toca una sola tarea a la vez (T8 antes que T7 en `shell.ts`), y entre
bloques los serializa el coordinador. Lo mismo `src/server/env.ts` y `wrangler.jsonc` si la
T0 pone ahí el interruptor de la decisión 56.

## Funciones y archivos compartidos (riesgo de choque con otros bloques)

B15 redefine funciones que otros bloques también podrían redefinir. Regla: **el que mergea
después copia el cuerpo vigente** de la última migración en `main` y le suma su cambio; la T0
anota de qué archivo copió cada una, y el coordinador lo revisa al mergear (regla general en
`docs/plan/README.md`, "Migraciones entre bloques"). La última columna se verificó contra los
planes B14 a B22 el 2026-12-05.

| Función                                                                                                                                                      | Cuerpo vigente hoy                                                                                            | Otros bloques que probablemente la toquen                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `public.email_run_automations`                                                                                                                               | `20261222000100_buddy.sql`                                                                                    | ninguno de B14 a B22 (B16 y B20 dicen que no la tocan); B13 y B4 son los dueños previos |
| `private.register_stored_file` y check `stored_files_object_path_layout`                                                                                     | `20261222000100_buddy.sql`                                                                                    | ninguno de B14 a B22 (B16 la usa sin cambios)                                           |
| `public.authorize_file_download`                                                                                                                             | `20261219000200_signatures_hardening.sql`                                                                     | ninguno de B14 a B22 (B16, B19 y B22 no la redefinen)                                   |
| `private.can_view_people`                                                                                                                                    | `20261221100100_absences.sql`                                                                                 | **B21** (compuerta de SSO y MFA; ver su regla de pisada y la de `docs/plan/README.md`)  |
| `private.matrix_modules`, `private.valid_permission_matrix`                                                                                                  | `20261221100100_absences.sql`                                                                                 | cualquier bloque que sume un módulo (hoy ninguno de B14 a B22 lo planea)                |
| `private.sig_link_info`, `public.document_rows`                                                                                                              | `20261219000100_signatures.sql`                                                                               | ninguno de B14 a B22 (B16 y B19 no los tocan)                                           |
| políticas `employee_files_select`, `stored_files_select`, `documents_select`, `document_recipients_select`, `signature_events_select`                        | `20261206000000_files_preboarding.sql` (`signature_events_select`: `20261219000200_signatures_hardening.sql`) | ninguno de B14 a B22 (B22 solo cambia `exit_details_select`; B19 y B16 no tocan estas)  |
| check `signature_consents.consent_version`                                                                                                                   | `20261219000100_signatures.sql`                                                                               | ninguno de B14 a B22                                                                    |
| `remind_document`, `cancel_document`, `issue_signature_link`, `mark_document_signed_offline`, `list_signature_events`, `signature_sign`, `signature_resolve` | `20261219000100_signatures.sql`                                                                               | ninguno de B14 a B22 (B16 solo llama a `send_document_for_signature`, sin cambios)      |
| `private.email_daily_cap`                                                                                                                                    | `20261211000000_email.sql`                                                                                    | B7 (tope por plan); B14 y B16 la leen sin redefinirla                                   |
| `public.email_render_context`                                                                                                                                | `20261222000100_buddy.sql` (**B15 no la redefine**: patrón B13 C)                                             | —                                                                                       |

## Dependencias con otros bloques

- **B6 (hecho):** B15 se apoya entero en su flujo y le cambia permisos, notificaciones y texto
  de consentimiento solo para documentos con lote (T2 y T9). Los tests de B6 tienen que seguir en
  verde.
- **B16 Plantillas con PDF y firma:** también manda **un PDF distinto por persona** por el flujo
  de B6, y los dos planes piden **un solo modelo de lote** sobre `documents`. Lo define B15 (ver
  abajo, "Dueño del modelo de lote").
  - **Modelo (lo crea la T1 de B15; la T0 lo confirma):** una tabla genérica
    `document_batches` (id, organización, `kind` = `payslip` o `generated`, título, estado,
    creador, fechas) con `documents.batch_id`, y `payslip_batches` como **extensión 1:1** de
    `document_batches` con lo propio de recibos (período, tipo, recordatorios, escalamiento).
    En ese caso, donde este plan dice `documents.payslip_batch_id` pasa a ser
    `documents.batch_id`, y `private.document_module` decide el módulo por
    `document_batches.kind = 'payslip'` en lugar de por la columna. El resto del plan no cambia.
  - **Dueño del modelo de lote: B15.** B16 no crea modelo de lote en `documents` (agrupa su
    generación por `generated_documents.job_id`), así que la T1 de B15 crea siempre la tabla
    genérica `document_batches` con `kind` (`payslip`, y `generated` reservado). Con el orden
    recomendado (B16 antes que B15), la T1 de B15 además puede llenar `documents.batch_id` de
    los envíos de firma de B16 desde `generated_documents.job_id` con `kind = 'generated'`, para
    que Documentos los agrupe; si eso no entra, queda como tarea chica posterior.
  - El helper de despacho (`private.payslip_issue_link` y el patrón de
    `private.payslip_dispatch`) también se puede reusar: el que llega segundo usa el del primero
    en lugar de duplicarlo, respetando el tope de mails por empresa de cada uno. Las dos tocan
    `authorize_file_download` y las RPCs de B6 (ver la tabla de arriba).
- **B22 Unificación de Legajos y Nómina:** reserva el id de pestaña `payslips` en el registro de
  pestañas de la ficha (`tabs.ts`) con permiso propio. El componente de T10 es lo que envuelve
  `src/components/person/tabs/payslips-tab.tsx`, con `visible` según `payslips:view` (no
  `documents:view` ni `payroll:view`). Esa entrada la suma B22 o una tarea chica después de B22,
  serializada por el coordinador, nunca T10 en paralelo con B22. Si B22 agrega un "legajo del
  sistema de liquidación" editable, B15 lo suma como identificador (mejora la decisión 16). B15
  no toca `dashboard.records.tsx` ni `dashboard.payroll.tsx`.
- **B19 Legajo con línea de tiempo:** los eventos de recibo (enviado, visto, firmado, rechazado,
  papel) salen de `document_recipients` + `signature_events` filtrados por el lote de recibos.
  **Para recibos tiene que ser `payslips:view`** (decisión 33): con `documents:view` solo, los
  recibos no aparecen en la línea de tiempo. El plan de B19 ya lo prevé. Con el orden
  recomendado (B15 antes que B19), lo implementa la T6 de B19; si B19 llega antes, B15 suma el
  filtro en `src/lib/timeline/sources.ts` y `permissions.ts`. Nunca se muestra un monto (B15 no
  lo guarda).
- **B14 Autoservicio de ausencias:** su **parte A** (portal del colaborador, `employee_accounts`)
  es la base de un futuro "Mis recibos" con copia permanente (Res. 346/2019: el trabajador tiene
  que poder guardar y conservar copia). En v1 el empleado baja el PDF desde el link (hasta 30
  días después de firmar), y el portal queda para v2. Además comparte el patrón de mails al líder
  y puede tocar `email_daily_cap` y `can_view_people` (ver tabla).
- **B21 Passkeys y SSO:** la firma de B15 sigue siendo por link y código de B6. El ingreso sin
  contraseña hace viable el portal de B14 para empleados. B21 redefine `private.can_view_people`
  (compuerta de SSO y MFA): con el orden recomendado B21 va después y parte de la versión de B15
  (con `payslips`); si B15 llegara después, pone su redefinición en un timestamp posterior a la
  de B21 y conserva `mfa_satisfied` y `sso_satisfied` (el test de la T8 de B21 lo controla). Si algún día se exige sesión para
  firmar, `auth.login` cuenta como evidencia complementaria, no como firma.
- **B17 Feriados y convenios:** si ya está, los recordatorios no salen en feriados de la empresa.
  Si no, se ignora.
- **B18 Mapa de cobertura** y **B20 Pulsos y buddy:** sin dependencia. B20 puede tocar
  `email_run_automations`.
- **B10:** el cifrado (parte B) es la base de la asignación por CUIL. El antivirus y la copia a R2
  (parte C) aplican tal cual. Los textos legales (parte D) tienen que mencionar los recibos, la
  conservación y la purga de borradores. El export de `scripts/org-lifecycle.ts` no tiene zip64
  (4 GiB y 65.535 entradas): con recibos, una empresa grande lo pasa en pocos años. Queda como
  pendiente de B10 (zip64 o export partido por año), no de B15 (decisión 49).
- **B4:** Resend Pro antes de ofrecer recibos (decisión 53).

## Seguridad (resumen para la revisión)

| Amenaza                                                    | Defensa                                                                                                                                                                                                                                 |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Recibo de una persona enviado a otra                       | CUIL con dígito verificador; confirmación del CUIL completo; revisión obligatoria; control del servidor por recibo; manual auditado; reemplazar y cancelar.                                                                             |
| Ver sueldos ajenos con un permiso de documentos            | Módulo `payslips` aplicado en todos los puntos de la decisión 33; tests con `documents:view` y `documents:edit`.                                                                                                                        |
| Oráculo CUIL → persona                                     | `payslips:edit`; rate limit por identificador consultado (decisión 19) y de verificación al subir, con tope de discrepancias (decisión 20); la respuesta solo repite el HMAC pedido; auditoría sin el número.                           |
| PDF malicioso (JS, adjuntos)                               | Antivirus (B10 C3), rechazo de contenido activo visible, siempre como adjunto desde Supabase, nunca en el origen de la app.                                                                                                             |
| pdf.js como vector de XSS en la pantalla de RRHH           | Versión ≥ 4.2.67, `isEvalSupported: false`, worker del mismo origen, CSP con `worker-src 'self'`; solo procesa el archivo local del usuario.                                                                                            |
| ZIP bomb o archivo enorme                                  | Límites medidos mientras se descomprime; todo pasa en el navegador de quien lo sube; el servidor solo recibe recibos de hasta 10 MiB.                                                                                                   |
| Archivos de borradores olvidados u objetos huérfanos       | Purga a los 14 días; borrar ítem o cancelar manda el objeto a `private.payslip_object_trash` y el cron lo reintenta (decisión 48); R2 hasta 30 días (texto legal).                                                                      |
| Mails duplicados o en exceso                               | Claves de idempotencia por paso y por líder; despacho de 40 por tick en total, repartido por ronda entre empresas, sin `sendSoon` (decisión 26); mails de firma fuera de la cuota general pero con sus límites propios.                 |
| Fuga en mails al líder                                     | Solo nombres de reportes directos pendientes, leídos al renderizar; nada de montos ni motivos.                                                                                                                                          |
| Ver recibos firmados desde el legajo con `records:view`    | Políticas de `employee_files` y `stored_files` y la vista `employee_file_rows` piden además `payslips:view` para la categoría `payslips` (decisión 34); tests con el preset `read_only`.                                                |
| Recibo firmado por la persona equivocada                   | `void_payslip_item` con `payslips:edit` y `records:edit`, motivo y auditoría; borra solo las filas del legajo equivocado y conserva la evidencia (decisión 55). Pendiente mal enviado: cancelar y registrar si ya se vio (decisión 54). |
| Datos personales en nombres de archivo o en `source_entry` | El servidor pisa `original_name` (decisión 44) y enmascara las tiras de dígitos de `source_entry` y `source_name` (decisión 17).                                                                                                        |
| Recibos ofrecidos antes de la respuesta legal              | Interruptor `PAYSLIPS_ENABLED`, apagado en producción (decisión 56).                                                                                                                                                                    |

## Verificación (definición de terminado del bloque)

- P0 con resultado sí/no documentado. Todas las tareas con los checks del brief (typecheck,
  lint, vitest, format, build, y `db reset` + `test db` + `db lint` si cambió la base).
- T12 pasada con evidencia. T13 sin hallazgos abiertos de severidad alta.
- Con `documents:view` no se ve ni se descarga ningún recibo (REST directo incluido).
- Un lote de 2.000 recibos sintéticos se despacha completo por cron sin pasar el presupuesto de
  15 s por tick, y sin demorar más de 2 minutos un mail de otro tipo encolado en el medio
  (por ejemplo, de una plantilla de B4 sin `sendSoon`; la invitación de miembros sale por
  `sendSoon` y no mide la cola). Con dos empresas mandando lotes a la vez, ninguna espera
  más de dos ticks seguidos sin despacho (decisión 26).
- Con `records:view` sin `payslips:view` no se ve ni se descarga ningún recibo firmado del
  legajo, REST directo incluido (decisión 34, o lo que hayas elegido).
- Con `PAYSLIPS_ENABLED` apagado no se puede crear ni mandar un lote (decisión 56).

## Decisiones tuyas

| Decisión                                                                                                                                                                                                   | Por defecto si no decidís                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| ¿La conformidad electrónica de HUMA alcanza para recibos? (la Res. 346/2019 habla de firma digital del trabajador; la Ley 27.802, art. 38, admite electrónica como constancia de entrega) — con tu abogado | **Bloquea ofrecer recibos a clientes**; se puede construir y probar igual                                |
| Texto de consentimiento propio de recibos y pie de la constancia (BORRADOR) — con tu abogado                                                                                                               | "Constancia de recepción" en borrador                                                                    |
| Firma en disconformidad (Res. 346/2019) en la página pública (parte D)                                                                                                                                     | Fuera de v1 hasta que responda tu abogado; el rechazo de B6 cubre "hay un error"                         |
| ¿Permitir dividir un PDF con firma digital (que pierde la firma) si el cliente lo acepta?                                                                                                                  | No: se pide el ZIP de PDFs firmados                                                                      |
| Módulo de permisos propio `payslips` (separado de `documents`)                                                                                                                                             | Sí                                                                                                       |
| Carpeta Recibos del legajo: ¿pide `records:view` **y** `payslips:view`, o alcanza con `records:view` como hoy? (decisión 34)                                                                               | `records:view` y `payslips:view`; los usuarios con solo `records:view` dejan de ver los recibos firmados |
| Interruptor `PAYSLIPS_ENABLED` por entorno (decisión 56)                                                                                                                                                   | Prendido en local y staging, apagado en producción hasta que responda tu abogado                         |
| Anular un recibo firmado por la persona equivocada (decisión 55): ¿lo puede hacer quien tenga `payslips:edit` y `records:edit`, o solo owners y admins?                                                    | `payslips:edit` y `records:edit`                                                                         |
| ¿El legajo de HUMA coincide con el del sistema de liquidación de tus pilotos?                                                                                                                              | Asignación por legajo apagada; se prende por empresa                                                     |
| Recibos a egresados                                                                                                                                                                                        | Hasta 120 días después de la baja                                                                        |
| Escalamiento al líder                                                                                                                                                                                      | Apagado por defecto en cada lote                                                                         |
| Recordatorios por defecto                                                                                                                                                                                  | A los 3, 7 y 14 días, a las 10 hora local                                                                |
| Resend Pro (USD 20/mes) y Workers Paid (USD 5/mes, verificar)                                                                                                                                              | Necesarios antes de ofrecer recibos a una empresa de más de ~50 personas                                 |
| Conservación: sin borrado automático de lo enviado; borradores purgados a los 14 días                                                                                                                      | Eso; revisar plazos con tu abogado o contador                                                            |
| Cifrado de archivos a nivel aplicación                                                                                                                                                                     | No en v1 (Supabase cifra en reposo)                                                                      |
| Copia permanente para el empleado (portal de B14 parte A, ingreso de B21)                                                                                                                                  | v2; en v1, descarga desde el link (hasta 30 días después de firmar)                                      |
| Modelo de lote compartido con B16 (`document_batches` genérico + `payslip_batches` como extensión)                                                                                                         | Sí; lo crea B15 (dueño del modelo) y lo confirma su T0                                                   |
| Conseguir 2 o 3 recibos reales anonimizados (y saber qué sistemas de liquidación usan tus pilotos: Tango, Bejerman, Holistor, SAP, otro) para P0                                                           | P0 solo con muestras sintéticas                                                                          |

## Fuera de alcance

OCR de PDFs escaneados; generar o liquidar recibos; integración por API con sistemas de
liquidación; firma digital con certificador licenciado; portal del empleado (B14 parte A, v2); mandar
el recibo como adjunto del mail; WhatsApp o SMS; firma en papel masiva (sigue siendo de a uno);
asignar por nombre con IA (el nombre solo se muestra como ayuda en la revisión); borrar recibos
enviados por vencimiento del plazo legal.

## Fuentes

Fuentes nuevas de este bloque (no se editó `fuentes-externas.md`; pasarlas ahí al cerrar).
"Verificar" = no confirmado o puede cambiar.

- **Ley 27.802**, arts. 38 (constancia de entrega con firma digital o electrónica), 39 (CUIT del
  empleador y CUIL del trabajador en el recibo) y 40 (2 y 10 años; digitalizados con la misma
  validez): [BO 06/03/2026](https://www.boletinoficial.gob.ar/detalleAviso/primera/339128/20260306).
- **Res. 346/2019 MTEySS**, art. 1 (firma digital de empleador y trabajador, disconformidad,
  guardar y conservar copia):
  [BO 17/05/2019](https://www.boletinoficial.gob.ar/detalleAviso/primera/207708/20190517).
- **Decreto 407/2026** (reglamenta, entre otros, el art. 140 LCT; el anexo I no se leyó:
  verificar): [BO 01/06/2026](https://www.boletinoficial.gob.ar/detalleAviso/primera/342620/20260601).
- **CVE-2024-4367** (pdf.js: ejecución de JS por FontMatrix; corregido en 4.2.67; mitigación
  `isEvalSupported: false`): [GHSA-wgrm-67xf-hhpq](https://github.com/advisories/GHSA-wgrm-67xf-hhpq) ·
  [NVD](https://nvd.nist.gov/vuln/detail/cve-2024-4367).
- **unpdf** (build serverless de PDF.js para Workers; la versión de PDF.js que trae cambia
  entre releases: verificar) y **pdfjs-serverless** (unos 1,4 MB):
  [unjs/unpdf](https://github.com/unjs/unpdf) · [npm](https://npmjs.com/package/pdfjs-serverless).
- **Cloudflare Workers, límites:** CPU 10 ms (Free) y 30 s por defecto hasta 5 min (Paid);
  128 MB de memoria; cuerpo de request 100 MB (Free/Pro); subrequests 50 (Free) y 10.000
  (Paid); script de 64 MiB sin comprimir:
  [Límites](https://developers.cloudflare.com/workers/platform/limits/).
- **Supabase:** "All customer data is encrypted at rest with AES-256":
  [Security](https://supabase.com/security). Límite de archivo: 50 MB en Free, configurable
  en Pro: [File limits](https://supabase.com/docs/guides/storage/uploads/file-limits).
- **Resend:** rate limit por defecto de 10 requests por segundo por equipo:
  [API](https://resend.com/docs/api-reference/introduction). Precios (Free 100/día y 3.000/mes;
  Pro USD 20 por 50k, sin tope diario), ya en `fuentes-externas.md`:
  [Precios](https://resend.com/pricing).
- **fflate** (unzip con filtro; `originalSize` puede faltar en ZIPs armados en streaming;
  licencia MIT: verificar en npm): [GitHub](https://github.com/101arrowz/fflate).
- **pdf.js** (Apache-2.0; opciones de `getDocument` en la versión elegida: verificar):
  [mozilla/pdf.js](https://github.com/mozilla/pdf.js).
- **CSP `worker-src`:** sin la directiva, se usa `child-src`, después `script-src` y después
  `default-src`. Cómo afecta `'strict-dynamic'` a los workers no está documentado ahí:
  verificar en P0.
  [MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/worker-src).
