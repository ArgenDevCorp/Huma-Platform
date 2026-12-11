# Selección (ATS, bloque B12)

Documentación funcional y técnica del módulo de Selección tal como está en `develop`. Está
escrita para quien define el producto y para quien lo mantiene. La fuente es el código; el
plan y las decisiones están en [`docs/plan/B12-ats.md`](../plan/B12-ats.md) y la retención en
[`docs/B12-RETENTION.md`](../B12-RETENTION.md). PRs de referencia: #128 (piloto), #130 (URLs
públicas, equipo y switch de plataforma) y #132 (revisión de UX).

## 1. Qué es y alcance del piloto

Selección es el ATS de HUMA: vacantes, postulaciones, un circuito de etapas por vacante, notas,
entrevistas, evaluaciones, rechazo con motivo y contratación, que da de alta a la persona en
HUMA. Suma un portal de empleos público por empresa con postulación y confirmación por mail.

Es un **piloto**: está apagado por empresa y solo lo prende un administrador de plataforma de
HUMA. La API pública v1 existe pero está apagada por defecto (ver sección 6 bis). Fuera del
piloto quedan la PDA (ver sección 7), la IA sobre CV, la difusión en portales externos y el
banco de talento. Los candidatos son de cada empresa: no hay banco
compartido ni cruce de datos.

## 2. Activación y permisos

### Switch por empresa

- Pantalla `/dashboard/platform` (`src/routes/dashboard.platform.tsx`). Aparece en el menú solo
  para administradores de plataforma (`private.platform_admins`; el primero lo agrega un
  operador por SQL). Lista las empresas con un switch y un diálogo de confirmación.
- `platform_list_organizations` y `platform_set_recruiting_enabled` exigen sesión con MFA
  (`aal2`) a través de `require_platform_admin`. `platform_admin_status` no lo exige: devuelve
  `none`, `mfa_required` u `ok`, y sin MFA la pantalla muestra un estado vacío con "Ir a Mi
  cuenta". El administrador además tiene que ser miembro activo de
  alguna empresa para poder entrar a la app.
- El switch escribe `private.recruiting_settings.enabled` y deja registro en `audit_log`.
- **Al apagar:** no se borra nada. También se apagan el portal de empleos y la postulación
  pública, así que **al volver a prender** los avisos no se republican solos: owners y admins
  tienen que volver a activar el portal y la postulación en Configuración. Con el módulo
  apagado, owners y admins siguen viendo los pedidos de datos personales mientras haya datos de
  Selección, y la retención sigue corriendo.

### Permisos

- Módulo `recruiting` en la matriz de permisos con nivel `view` o `edit`. Se otorga de forma
  explícita (no hay preset "RR.HH." que lo incluya).
- **Owners y admins** ven y editan todas las vacantes y son los únicos que acceden a
  Configuración → Selección y a los pedidos de datos.
- **El resto ve solo las vacantes donde está en el equipo.** Cada integrante tiene un rol
  (`recruiter` "Reclutador" o `hiring_manager` "Responsable de contratación") y un acceso
  (`view` Lectura o `edit` Edición). El acceso efectivo nunca supera el permiso del módulo
  (`private.can_access_recruiting_job`). Solo se pueden sumar miembros habilitados para
  Selección.
- Si no sos owner ni admin, en tu propia fila no podés quitarte ni bajar tu acceso (la base lo
  impide y la UI deshabilita esos controles con una explicación).
- Los miembros sin nombre en el perfil se muestran como "Miembro" más un id corto; el correo lo ven
  owners y admins, y cada persona ve el suyo.

## 3. Funcionalidades por pantalla

### Vacantes (`/dashboard/recruiting/jobs`)

- Lista con KPIs (muestran "—" si la lista no cargó completa), filtros en una sola barra,
  columna "Sin revisar", responsable con avatar y en mobile tarjetas de tres líneas.
- Banner del portal: muestra la URL del portal de la empresa o una indicación para activarlo
  (con link a Configuración para owners y admins).
- Columna **Aviso público** con Copiar y Abrir cuando el aviso es realmente público (publicado,
  vacante abierta, sin vencer y portal prendido). Si no, dice por qué: Sin publicar, Vacante no
  abierta, Vencido o Portal apagado. Si el aviso tiene fecha de cierre, debajo dice "Hasta el
  <día>".
- Vacantes cerradas o archivadas con postulaciones activas muestran "N sin resolver" (badge
  neutro): esas postulaciones no cuentan como activas ni nuevas en el resumen ni en los KPIs
  (`recruiting_job_summaries.unresolved`). La retención no cambia (ver sección 4).
- Estados de vacante: `draft` (borrador), `open`, `paused` y `closed`. `archived` existe en la
  base, pero ninguna acción lleva a ese estado y el filtro lo excluye. Los borradores
  muestran "Abrir vacante" y **"Descartar borrador"** (ATS-04): pide confirmación y pasa el
  borrador a `closed` (sale de las vacantes activas; `recruiting_set_job_status` acepta
  `draft → closed` solo si la vacante no tiene postulaciones y lo audita con `from`/`to`).
  Cerrar una vacante despublica su aviso; una vacante cerrada no se reabre. Las acciones de cada
  fila salen de `jobOperations` (`src/lib/recruiting/job-actions.ts`).
- Cada fila tiene **Editar** (quien edita la vacante) o **Ver vacante** (quien solo la lee, que
  abre el editor en modo lectura; ATS-16).
- En mobile, la tarjeta suma una línea "Aviso público" con el mismo estado de la columna y, si
  el aviso es público, Copiar y Abrir (ATS-17).

### Crear y editar vacante (`jobs/new`, `jobs/$jobId/edit`)

Pestañas Datos, Equipo, Etapas, Aviso público y Formulario (`?tab=`). El estado y los botones
Abrir/Pausar están en el encabezado, con un menú "…" para **Cerrar vacante** (abierta o pausada)
o **Descartar borrador** (borrador), ambos con confirmación (`editorStatusActions`). Descartar
vuelve a la lista sin preguntar por cambios sin guardar. Cerrar despublica el aviso (lo hace la
base), así que el editor descarta los borradores de Datos, Aviso público y Formulario y vuelve a
leer el aviso, el formulario y los enlaces públicos (`staleQueriesAfterJobCommand`); pausar los
conserva.

Quien solo lee la vacante entra con **Ver vacante**: el editor en modo lectura, con el aviso
(sin salario) y el formulario deshabilitados y sin botones de guardar (ATS-16; el aviso lo lee
`getRecruitingPostingViewFn` con las columnas que el equipo ya podía leer, no
`recruiting_job_posting_for_edit`). Si la vacante todavía no tiene aviso o formulario guardado,
quien lee ve "Esta vacante todavía no tiene aviso público" (o formulario) en lugar de un
formulario vacío.

Hay un bloqueo por cambios sin guardar en todas las pestañas, salvo con la vacante cerrada o
archivada (que no se puede guardar). Pregunta solo al salir de la vacante: cambiar de pestaña
(`?tab=`) no lo dispara, porque los paneles quedan montados y conservan sus borradores
(`leavesPage` en `lib/navigation-guard.ts`).

**Modelo de guardado (todo Selección):** los formularios con borrador (Datos, Aviso público,
Formulario, Configuración y Motivos de rechazo) usan la barra fija "Guardar cambios" (`SaveBar`
en `recruiting-ui.tsx`) que avisa "Tenés cambios sin guardar" y confirma con un toast. Las
acciones puntuales (equipo, mover de etapa, estado de la vacante, reanudar postulaciones) se
aplican al instante y también confirman con toast.

1. **Datos:** título, descripción, cupos y **sede** (opcional, de las sedes de la empresa que
   carga quien edita Nómina en Ajustes → Estructura; la lista sale de `recruiting_locations`, así que
   la ve quien tiene Selección aunque no tenga Personas). La base valida que la sede sea de la
   empresa y no esté archivada (la vacante conserva la que ya tenía aunque se archive). La sede se muestra en el portal y en el mail de entrevistas. Los **cupos** solo se
   cambian mientras la vacante es borrador (regla de la base; la UI lo avisa). **Área**
   (opcional, de las áreas de la empresa vía `recruiting_departments`; una archivada solo se
   conserva si ya estaba) y **Responsable** (solo al editar; al crear queda quien la crea). La
   base valida que el área sea de la empresa y que el responsable sea elegible para Selección y
   sea owner/admin o esté en el equipo de la vacante; el responsable no da acceso por sí solo.
2. **Equipo:** grilla Integrante / Rol / Acceso. Rol y acceso se guardan al cambiarlos; "Quitar
   del equipo" pide confirmación. Si no queda nadie elegible para sumar, en lugar del selector
   se explica que hace falta el permiso Selección; owners y admins ven "Ir a permisos"
   (Administración) y el resto, que se lo pida a una persona administradora.
3. **Etapas:** al crear se arma el circuito sugerido: Recibida, Preselección, Entrevista, Oferta,
   Contratada y Descartada, en la misma transacción que la vacante (`recruiting_create_job` con
   `p_stages`; ya no hay circuito a medias). Se pueden renombrar y reordenar; el tipo de etapa (`applied`,
   `screening`, `interview`, `offer`, `hired`, `rejected`) es de solo lectura. Se pueden agregar
   etapas eligiendo el tipo, salvo Recibida (ATS-09): una etapa intermedia nueva entra **antes**
   de Contratada y Descartada (no al final), y Contratada o Descartada solo se ofrecen si el
   circuito no tiene una (`newStageTypes`; la base lo valida en `recruiting_save_stage`). **Eliminar
   etapa** (menú de la etapa, con confirmación) se ofrece para toda etapa que no sea Recibida ni
   la única Contratada o Descartada (`stageDeletable`; el cliente no sabe qué etapas tuvieron
   postulaciones). `recruiting_delete_stage` borra solo una etapa por la que nunca pasó una
   postulación: lo comprueba con la etapa bloqueada, responde `stage_in_use` si tiene o tuvo
   postulaciones (la UI lo explica y sugiere renombrarla o moverla) y audita
   `recruiting.job.stage_deleted`.
4. **Aviso público:** título público, identificador de la URL y descripción. Solo se publica con
   la vacante abierta. Un aviso ya publicado de una vacante **pausada** se puede seguir editando
   y guardando (ATS-08: "Guardar cambios" sigue activo y el editor explica que el aviso no se ve
   en el portal hasta reanudar); la base exige vacante abierta solo al pasar de no publicado a
   publicado (`canSavePublished` en el cliente). **Recibir postulaciones hasta** (opcional, se
   puede quitar): el aviso vence al terminar ese día en la zona horaria de la empresa
   (`closes_at` guarda la medianoche siguiente). Para publicar la fecha tiene que ser hoy o más
   adelante (lo valida también la base). Vencido, el aviso sale del portal y deja de recibir
   postulaciones y confirmaciones
   (`recruiting_posting_accepts_public_apply`); el editor y la lista lo muestran como
   "Vencido". "Guardar sin publicar", o
   "Guardar cambios" y "Retirar" si ya está publicado. Muestra la URL completa
   `/careers/<empresa>/<aviso>` con Copiar y Abrir, o el motivo por el que no es pública. Los
   slugs son por empresa y solo los ocupan avisos publicados. Si falta el formulario, avisa con
   "Ir al formulario"; si el aviso todavía no se guardó, pide guardarlo primero y no manda al
   formulario (que exige un aviso guardado: `posting_required`, con "Ir al aviso" en la pestaña
   Formulario). **Visible, pero no recibe postulaciones** (`no_apply` en `postingVisibility`):
   el aviso se ve en el portal pero la postulación pública está apagada o pausada por la
   protección contra abuso. `recruiting_public_links` devuelve `publicApplyEnabled` y
   `publicApplyPausedUntil`; la lista lo marca en la columna Aviso público (con Copiar y Abrir) y
   el encabezado de la lista y el editor dicen el motivo, con "Configurar" para owners y admins.
   **Ficha del aviso** (opcional, P1.1): modalidad (`onsite`/`hybrid`/`remote`), jornada
   (`full_time`/`part_time`/`contract`/`internship`/`temporary`, vocabulario de schema.org) y
   seniority (`trainee`, `junior`, `semi_senior`, `senior`, `lead`, `manager`); columnas de
   `recruiting_job_postings`. **Requisitos** y **Beneficios** (opcionales, P1.4): texto plano con
   el mismo formato que la descripción, hasta 10.000 caracteres cada uno. **Salario** (opcional,
   P1.5): desde, hasta (opcional), moneda ISO 4217 y período (`hour`/`month`/`year`), todo o
   nada (lo valida la tabla), más "Mostrar el salario en el aviso público", **apagado por
   defecto**. Todo va en `recruiting_save_job_posting` (misma versión del aviso); la auditoría
   registra qué datos hay (`hasSalary`, `salaryPublished`), nunca los montos. El salario no
   publicado lo ve solo quien puede editar el aviso: `authenticated` tiene `select` por columna
   en `recruiting_job_postings` sin las `salary_*`, y el editor lee la fila completa con
   `recruiting_job_posting_for_edit` (exige `edit` en el módulo y en la vacante; 42501 si no).
   Una columna nueva de esa tabla necesita su propio `grant` para que el equipo la lea. Los
   montos se escriben con el formato del idioma (es: `1.200.000,50`; en: `1,200,000.50`).
5. **Formulario:** preguntas (texto corto, texto largo, opción única, sí/no; obligatorias u
   opcionales) y **aviso de privacidad**. Preguntas y aviso tienen versión: si cambian mientras
   alguien completa el formulario, la postulación vuelve con `form_changed` y la persona revisa
   la versión nueva. Por política del plan, las preguntas no deben pedir datos sensibles, foto,
   edad ni estado civil; la app no lo valida ni lo avisa. **Datos de contacto opcionales**
   (P1.6): teléfono, LinkedIn y portfolio, cada uno "No pedir", "Opcional" u "Obligatorio"
   (`recruiting_public_forms.contact_fields`, `{"phone":"required",…}`; una clave ausente es
   "No pedir"). Son parte de las preguntas: cambiarlos sube `questions_version` y queda en
   `recruiting_public_form_versions`.
   **Aviso de privacidad por defecto** (ATS-13): si la vacante todavía no tiene formulario, el
   aviso arranca con el texto por defecto de la empresa (Ajustes → Selección) y la pantalla lo
   dice; no cuenta como cambio sin guardar. Se puede cambiar para esa vacante y queda versionado
   como siempre. Cambiar el texto por defecto no toca formularios ya guardados.

### Postulaciones (`jobs/$jobId/applications`)

![Lista de postulaciones](./img/ats/postulaciones-lista.png)

![Tablero de postulaciones](./img/ats/postulaciones-tablero.png)

- Embudo por etapa clickeable, vista **Lista** o **Tablero**, búsqueda por nombre y filtros de
  etapa y estado (`active`, `rejected`, `hired`).
- **Días en la etapa** en la lista (columna "En la etapa"), las tarjetas del tablero y mobile.
  Sale de `recruiting_applications.stage_entered_at`, que un trigger actualiza al cambiar de
  etapa; se cuenta por día calendario en la zona horaria del navegador.
- En una vacante cerrada o archivada, las postulaciones activas llevan el badge "Sin resolver".
- "Agregar postulante" carga a alguien a mano. No se reutiliza un candidato que solo figura en
  vacantes que vos no ves, y la respuesta no lo revela. La fuente se elige en este diálogo.
- Mover de etapa registra el cambio en el historial de la postulación. Solo se mueven
  postulaciones de vacantes abiertas o pausadas.
- Una postulación rechazada se puede **reabrir** con nota obligatoria; vuelve a la etapa anterior
  al rechazo.
- Sin postulaciones, el estado vacío depende de la vacante (ATS-15, `emptyPipeline`): abierta,
  invita a sumar postulantes o compartir el aviso; borrador, "Abrí la vacante…" con **Abrir
  vacante**; pausada, "Reanudá la vacante…" con **Reanudar vacante** (con confirmación); cerrada,
  "no tiene postulaciones". Quien solo lee ve el texto sin acciones.
- El encabezado muestra **Editar vacante** o, a quien solo lee, **Ver vacante** (ATS-16).

### Detalle de la postulación (`applications/$applicationId`)

![Detalle de la postulación (Resumen)](./img/ats/postulacion-entrevista.png)

- Encabezado tipo legajo, pestañas (`?tab=summary|interviews|notes|activity`, sobrevive a la
  recarga; el viejo `#interviews` sigue andando), fuente (solo lectura), CV y respuestas del formulario público.
- **Notas** con autor.
- **Entrevistas:** agendar, reprogramar o cancelar (con confirmación). La hora se carga con zona
  horaria y se muestra legible ("Hora de Buenos Aires"). Si el mail de entrevistas está activo
  para la empresa, el candidato recibe invitación, reprogramación o cancelación con un `.ics`
  (`REQUEST` o `CANCEL`, mismo UID y secuencia incremental) y el texto con empresa, vacante, sede
  y hora en la zona de la entrevista. La sede sale de la sede de la vacante (pestaña Datos).
- **Evaluaciones:** cada entrevistador carga la suya ("Evaluar"), con autor.

### Mis entrevistas (`/dashboard/recruiting/interviews`)

Solo las entrevistas asignadas a vos, próximas y de los últimos 14 días, agrupadas en Hoy, Próximas, "Pasadas: falta evaluar" y
Pasadas. Un entrevistador fuera del equipo ve la entrevista acá pero no abre la postulación.

### Rechazo

- "Rechazar" está siempre que la postulación se pueda rechazar (ATS-12): si los motivos todavía
  cargan, el diálogo lo dice; si fallaron, muestra el error con "Volver a intentar".
- Motivo **obligatorio** de una lista fija por empresa. Por defecto: perfil no se ajusta,
  experiencia insuficiente, expectativa salarial fuera de rango, retiró la postulación o aceptó
  otra oferta, no se presentó a la entrevista, posición cubierta con otro candidato y otro. El
  código queda en `recruiting_application_history.reason_code`.
- Nota opcional con el aviso "No escribas datos personales ni opiniones sobre la persona".
- **Mail de rechazo:** apagado por defecto; si la empresa lo prende, nunca dice el motivo. No se
  manda con los motivos "retiró postulación" ni "no se presentó", y se vuelve a verificar al
  enviarse: si la postulación se reabrió o se borró, se suprime.

### Contratación (`applications/$applicationId/hire`)

- Hace falta permiso de edición en `records` o `payroll`. El botón aparece en la etapa Oferta, o
  en la última etapa si el circuito no tiene Oferta; la base no exige la etapa y la pantalla de
  alta solo avisa. Muestra un resumen y "Qué va a pasar": se crea el legajo con los datos de la
  postulación. El onboarding es opcional y se pide si tenés `onboarding` en edición.
- Asistente de cuatro pasos ("Paso N de 4") que termina en `recruiting_confirm_hire`.
- Contratar cancela las entrevistas futuras de esa postulación. Cuando se cubren los cupos, la
  vacante se cierra.

### Configuración de Selección (Ajustes → Selección)

Página propia del hub de Ajustes: `/dashboard/settings/recruiting`
(`src/routes/dashboard.settings.recruiting.tsx`; ver [`configuracion.md`](configuracion.md)). Los
enlaces viejos a `/dashboard/settings#recruiting` (mails ya enviados) siguen llevando acá. La
lista de vacantes muestra **Configurar** a owners y admins con el piloto activo. Anclas, en orden:
banner de pausa (arriba de todo, es el destino del aviso), `#general`, `#privacy-notice` (aviso de
privacidad por defecto), `#portal` (apariencia del portal), `#reasons`, `#api` y
`#data-requests`; con el piloto apagado, solo `#data-requests`. `#api`
(y su enlace en "En esta página") existe solo donde se muestra la sección de la API: donde el
despliegue sirve la API o quedan credenciales sin revocar (`recruitingApiVisible`). En staging y
producción, con `RECRUITING_API_ENABLED=false`, no aparece.

Solo owners y admins (`src/components/settings/recruiting-settings-section.tsx`):

- **Portal de empleos** (prendido/apagado) con la URL del portal, Copiar y Abrir.
- **Postulación desde el portal** (depende del portal).
- **Mail al rechazar.**
- **Invitación a entrevistas por mail:** prende o apaga el mail de entrevistas (ver sección 5).
- **Retención:** de 30 a 3650 días; si no se elige, 365.
- **Pausa por abuso de la postulación pública:** si llega un volumen inusual de postulaciones
  (umbral móvil por empresa, o el tope diario de mails de verificación), la base pausa la
  postulación pública, avisa a owners y admins (notificación en la app y mail
  `recruiting_apply_paused`, con fecha y hora de fin) y lo audita (`recruiting.public_apply.paused`,
  con el motivo). Mientras dure, el portal responde el mismo "probá más tarde" que cualquier límite,
  sin revelar umbrales. Arriba de la página se ve un banner con la hora de fin en la zona de la
  empresa; la notificación y el mail llevan a `/dashboard/settings/recruiting`.
  - Por umbral móvil: la pausa dura unas horas y el banner ofrece "Reanudar postulaciones"
    (`recruiting_resume_public_apply`, auditado como `recruiting.public_apply.resumed`); al
    reanudar, el umbral móvil cuenta de cero.
  - Por tope diario: la pausa dura hasta las 00:00 UTC, cuando se renueva el cupo, y el banner no
    ofrece reanudar (el tope seguiría rechazando). Pausa y avisa una sola vez por día UTC.
    Los umbrales viven en `private.recruiting_apply_abuse_policy()`.
- **Aviso de privacidad por defecto** (ATS-13, `#privacy-notice`): texto libre de hasta 20.000
  caracteres que se precarga en el formulario de cada vacante nueva. HUMA no provee un texto
  modelo; vacío, no se precarga nada. Lo guarda `recruiting_save_default_privacy_notice` (owners
  y admins, auditado como `recruiting.settings.default_privacy_notice` con `set` y `length`,
  nunca el texto) y lo lee `recruiting_default_privacy_notice` (quien edita en Selección, para
  precargarlo). Columna `private.recruiting_settings.default_privacy_notice`.
- **Motivos de rechazo:** una fila por motivo para renombrar, ordenar, desactivar o agregar. "Otro"
  no se puede desactivar. Un motivo agregado y todavía sin guardar se puede **quitar** (ATS-11),
  y "Descartar cambios" vuelve a lo guardado. Los guardados no se borran: se desactivan.
- Si una sección no carga, lo dice con "Volver a intentar" en lugar de desaparecer (ATS-10); si
  falla una recarga, se conservan los datos que ya estaban en pantalla.
- En todo Ajustes → Selección se dice "mail" (no "correo").
- **Portal** (P1.3, P1.7, P1.8; formulario y consulta propios, `recruiting-portal-settings.tsx`):
  portada (PNG, JPG o WEBP de hasta 512 KB en `org-branding`, como el logo: el servidor
  comprueba primero que sea dueño o admin con Selección activa (`recruiting_portal_settings_view`)
  y recién después valida tamaño y bytes mágicos, sube `{org}/cover-{uuid}.{ext}` y `recruiting_set_portal_cover`
  comprueba ruta, tamaño y tipo en `storage.objects`; quitar o reemplazar borra el objeto
  anterior; se publica tal cual, sin quitar metadatos EXIF/XMP, y la ayuda lo avisa), **un**
  color de acento con el contraste en vivo y control AA en el servidor
  (`accentPassesAA`: al menos 4,5:1 con texto blanco, también sobre el botón en hover, que es el
  acento al 90 %, sobre el fondo crema, el blanco de las tarjetas y el tinte del 10 %; un valor
  que no es hex se rechaza, no se toma como "sin acento"; si no da, el servidor rechaza el
  guardado, la pantalla pide otro color o "Usar el color de HUMA" y, como defensa
  extra, el portal vuelve a chequearlo en cada lectura y usa el primario de HUMA), frase de
  bienvenida (hasta 140 caracteres, una línea), "Sobre nosotros" (texto plano hasta 1500),
  sitio web (`https`) y LinkedIn (`https://…linkedin.com/…`), y tiempo de respuesta habitual
  (1 a 90 días; se lee "Solemos responder en unas 2 semanas" si son semanas enteras). Nada de
  HTML ni CSS libre. El contraste se controla solo en el servidor TS (`portal-settings-schema.ts`)
  y en la lectura pública: la RPC valida el formato hex, no el contraste. Guarda
  `recruiting_save_portal_settings`, que audita qué campos quedaron
  cargados, nunca su texto (`recruiting.portal.save`, `recruiting.portal.cover_updated`,
  `recruiting.portal.cover_removed`). Muestra el enlace al **sitemap** de la empresa (la spec
  pedía cargarlo en Search Console, pero eso exige verificar el dominio de HUMA; el texto ya no
  lo pide, a confirmar con producto) y avisa qué mail de RR.HH. para respuestas usa la ayuda del
  portal.
- **API de Selección:** switch "API habilitada" y credenciales (ver sección 6 bis).
- **Pedidos de datos personales:** descargar o borrar todo lo de un mail (ver sección 4).

### Portal público

- `/careers/<empresa>`: "Trabajá en {empresa}", "N vacantes abiertas" y una tarjeta por aviso
  vigente con área · sede · modalidad, chips de jornada y seniority (texto, sin íconos), "Publicado hoy/ayer/hace N días" (calendario de la zona de la
  empresa, calculado con la hora del servidor para que SSR y cliente coincidan), la etiqueta
  "Nuevo" durante 7 días y "Cierra el…" solo si faltan 7 días o menos. La cabecera muestra el
  logo de la empresa (B9, bucket público `org-branding`) o el cuadrado con la inicial si no hay
  o no carga. Si no hay avisos muestra el estado vacío "No hay vacantes abiertas" con HTTP 200,
  nombre y logo (`recruiting_public_portal_profile` devuelve nombre, logo, la marca, el tiempo
  de respuesta y el correo de respuesta si el portal está prendido, o null). Una empresa
  inexistente, sin Selección o con el portal apagado sigue dando el mismo 404.
  - **Marca (P1.3):** banda de portada (140 px en mobile, 240 px en escritorio, decorativa: no
    lleva texto encima), frase de bienvenida bajo el H1 (también es la `meta description`) y el
    acento aplicado como `--primary` solo en el tema claro (`.careers-accent`); el anillo de
    foco sigue con el color de HUMA. "Sobre {empresa}" (texto, tiempo de respuesta, sitio web y
    LinkedIn, que abren en otra pestaña con `noopener noreferrer`) va como columna lateral desde
    `lg` y como pestaña "Sobre nosotros" en pantallas angostas; sin datos no aparece. Los roles
    `tablist`/`tabpanel` solo existen debajo de `lg`; desde `lg` la columna es un `aside` común.
  - **Búsqueda y filtros (P1.2):** texto (título, área y sede, sin tildes ni mayúsculas), área,
    ubicación y modalidad, en la URL (`?q=&area=&loc=&mode=hybrid,remote`; texto hasta 100
    caracteres, modos de la lista cerrada, el resto se descarta), con contador por opción
    según los demás filtros, "Limpiar filtros", `<select>` y checkbox nativos y el resultado
    anunciado con `aria-live="polite"` (también dentro de la hoja, porque el modal oculta el
    resto). En mobile, "Filtros (n)" abre una hoja con los controles. La caja de texto no se pisa
    con el eco de su propia búsqueda (`searchBoxAfterUrlChange`). Se filtra en el cliente sobre lo que trajo el SSR (la RPC devuelve como mucho
    100 avisos), sin RPC ni lectura nueva: cambiar la búsqueda no vuelve a leer (`staleTime`).
    Un enlace con filtros se renderiza filtrado en el servidor; los filtros que no apuntan a
    nada en la página se ignoran. El canonical nunca lleva la query, y las tarjetas pasan al
    aviso solo `?source=`.
  - **Ayuda al candidato (P1.9):** en el pie del portal, el aviso y el formulario: cómo
    postularse, qué pasa después y cómo pedir o borrar los datos, con el correo de respuesta
    de la empresa (`organizations.reply_to_email`) como `mailto:`; sin correo, pide escribirle
    a la empresa. La frase "HUMA no decide la contratación" está marcada `DRAFT_LEGAL` (B10). El
    pie suma el enlace a Privacidad.
- `/careers/<empresa>/sitemap.xml` (P1.8): los avisos vigentes (`lastmod` = día de
  publicación); el portal no va, porque `/careers/<empresa>` queda fuera del directorio del
  sitemap (sitemaps.org) y se llega a él desde cada aviso. Cache solo del navegador
  (`private, max-age=900`), así un CDN no sigue listando un aviso cerrado, con base `APP_URL`. Cuenta contra el mismo límite de lectura (`careers.read`,
  429 con `Retry-After`) y da el mismo 404 de texto para una empresa inexistente, un portal
  apagado o un slug mal formado. Un portal prendido sin avisos da un `urlset` vacío. No hay sitemap global ni índice de empresas, y `robots.txt` no lista sitemaps.
- `/careers/<empresa>/<aviso>`: migas `Vacantes › {título}` (`nav` con `aria-label`), área ·
  sede · modalidad, chips de jornada y seniority, "Publicado hace N días · Cierra el…",
  descripción (párrafos y listas a partir de texto plano), secciones **Requisitos** y
  **Beneficios** si tienen texto y **Salario** solo si la empresa lo publicó (con solo "Desde"
  se lee "Desde ARS 900.000 por mes", nunca como monto fijo)
  (`recruiting_public_postings` devuelve requisitos y beneficios solo con `p_job_slug`, como la
  descripción, y el salario solo con `p_job_slug` y `salary_published`; la lista nunca lo
  trae), "Postularme" arriba y abajo, fijo en mobile y, en escritorio, una barra fija que
  aparece cuando el botón de arriba sale de pantalla (`IntersectionObserver`), se oculta cuando
  se ve el de abajo (no tapa el pie) y con menos de 500 px de alto; mientras se ve, la página
  usa `scroll-padding-bottom`. Bloque "Sobre {empresa}" con logo, enlace al portal y al sitio
  web si lo hay. Desde
  `lg` el aviso tiene dos columnas: el cuerpo y la ficha lateral **Sobre el puesto** (área,
  sede, modalidad, jornada, seniority y el tiempo de respuesta de la empresa), fija al hacer
  scroll; más angosto la ficha no se muestra, porque la línea de datos y los chips dicen lo
  mismo, y el tiempo de respuesta pasa al bloque "Sobre {empresa}".
  **Compartir:** "Copiar enlace", LinkedIn y WhatsApp como enlaces simples (sin SDK ni scripts
  de terceros) y la hoja nativa (`navigator.share`) en pantallas táctiles que la tengan. Las
  fechas se muestran en la zona horaria de la empresa. Mientras la postulación pública está
  **pausada por abuso**, el aviso sigue visible pero no muestra "Postularme" y dice que las
  postulaciones están pausadas por un rato (`recruiting_public_apply_definition` responde
  `{"paused": true}`; `publicApplyState`). Entrar a `/apply` durante la pausa (enlace directo,
  recarga o volver atrás) redirige al aviso, que lo explica; si la pausa empieza con el
  formulario abierto, "Revisar el formulario" también dice que están pausadas
  (`reviewedApplyDefinition`).
  `recruiting_posting_accepts_public_apply` no cambia: también protege confirmaciones de
  capturas en curso y el armado del mail de verificación, y la captura nueva ya se rechaza con
  "probá más tarde". Borradores, avisos pausados, cerrados,
  vencidos o sin portal responden igual que un recurso inexistente.
- **Origen (`?source=`):** lista cerrada `linkedin`, `whatsapp`, `copy`, `email`, `referral`,
  `other`; cualquier otro valor se descarta sin error (cliente, servidor y SQL). Cada enlace de
  Compartir lleva el suyo (la hoja nativa usa `other`). Se conserva del portal al aviso y al
  formulario (también en el enlace de la cabecera y en "Volver al aviso"), viaja con la captura (`private.recruiting_public_captures.source`, fuera de la
  huella del pedido: un reintento conserva el primero) y al confirmar la postulación nueva se
  guarda como `careers:<origen>` (o `careers` sin origen). Una postulación que ya existía
  conserva su fuente. En el tablero se lee "Portal de empleos (LinkedIn)".
- **Metadatos (SEO):** `<html lang>` según el idioma que se muestra (`es` en el SSR),
  `meta description` (≈155 letras del texto plano del aviso o una frase fija del portal),
  `og:title/description/type/url/image`, `twitter:card=summary` y `canonical` absoluto sin
  query, con base `APP_URL` (el origen del pedido solo en local). `og:image` es el logo; sin
  logo, `public/og-huma.png`. El aviso suma JSON-LD `JobPosting` (título, descripción en HTML
  armado y escapado desde los bloques del parser, `datePosted`, `validThrough`,
  `hiringOrganization` con logo y `sameAs` = sitio web de la empresa si lo cargó, `jobLocation` con ciudad y país, `identifier` con el slug y
  `directApply` solo si hay formulario). La descripción suma Requisitos y Beneficios bajo su
  título. `employmentType` usa el enum de Google (`contract` → `CONTRACTOR`, `internship` →
  `INTERN`). Un aviso **remoto** lleva `jobLocationType=TELECOMMUTE` y
  `applicantLocationRequirements` con el país de la sede, sin `jobLocation`; presencial e
  híbrido llevan `jobLocation`. `baseSalary` (`MonetaryAmount` con `unitText` HOUR/MONTH/YEAR)
  solo con salario publicado: rango con `minValue` y `maxValue`, solo "Desde" con `minValue`, y
  `value` únicamente cuando desde y hasta son iguales. Google exige `jobLocation` o, si es remoto, el país, así que un
  aviso sin sede no emite JSON-LD. Se serializa reemplazando `<`, `>`, `&`,
  U+2028 y U+2029 por su escape `\uXXXX`, así ningún texto puede cerrar el `<script>`
  (`careers-seo.test.ts`). Los 404, `/apply` y `/careers/confirm` no llevan canonical ni
  JSON-LD; `/apply` y `/confirm` siguen con `noindex`.
- `/careers/<empresa>/<aviso>/apply`: indicador del proceso (1 Postulación, 2 Confirmá tu
  correo, 3 Listo; no es un asistente), resumen compacto de la vacante (logo, título, empresa,
  sede y modalidad), nombre, apellido, correo, los datos de contacto que pida el formulario
  (teléfono con código de país de una lista local más "Otro país (+…)" con el prefijo escrito a
  mano, 1 a 3 dígitos, `+<prefijo> <dígitos>`, máximo 15 dígitos; LinkedIn en `linkedin.com` y
  portfolio, solo `https`, sin usuario, y después del host solo ASCII imprimible, sin espacios
  ni caracteres de control o invisibles como U+202E o U+200B, hasta 300 caracteres), preguntas, aceptación del aviso de privacidad, captcha
  (Turnstile) y "Enviar postulación" con "Te vamos a mandar un correo para confirmarla". Da 404 si el aviso no tiene formulario, si la postulación pública está
  apagada, si Turnstile no está configurado o si se superó el límite de lectura. "No disponible"
  aparece solo al enviar el formulario.
- **Autoguardado local (P1.11):** lo escrito se guarda en `sessionStorage` de esa pestaña
  (`huma.careers.draft:<empresa>/<aviso>`) medio segundo después de cada cambio, con un aviso
  discreto "Borrador guardado en este dispositivo" y "Borrar borrador". Nunca guarda el CV, la
  aceptación de privacidad, el captcha ni el `requestId`; nada va al servidor antes de enviar.
  Se lee después del montaje (no en el SSR), se valida con zod, caduca a las 24 horas y se
  reconcilia con la versión actual del formulario con `retainCompatibleAnswers` (guarda los
  ids y tipos de las preguntas con las que se escribió). Se borra al enviar y, al confirmar,
  todos los borradores de esa empresa en la pestaña.
- Al enviar, la respuesta es siempre "Revisá tu correo" (paso 2 de 3, con el correo enmascarado y
  "¿No llegó? Revisá la carpeta de spam…"), sin revelar
  si la persona ya existía. El link de confirmación vence a las 48 horas de la postulación original; se puede reenviar
  (como mucho una vez por minuto) desde `/careers/confirm/<token>`, pero el reenvío no extiende
  el plazo. "Revisá tu correo" no ofrece reenviar: el navegador no tiene el token (solo viaja
  por mail) y reenviar sin él exige guardar el formulario en el cliente. Queda diferido.
- `/careers/confirm/<token>` solo muestra la pantalla, con la vacante, la empresa y su logo
  antes del botón (`recruiting_inspect_public_application` los devuelve solo para un enlace
  vigente de un aviso que sigue recibiendo postulaciones; si el aviso se despublicó, cerró o el
  portal se apagó, responde `ready` sin datos y confirmar da `job_closed`; uno desconocido o
  vencido responde igual que antes) y "Ver vacantes abiertas"; la
  confirmación ocurre al apretar el botón (un clic automático del cliente de mail no confirma). Ahí se crea o vincula el candidato
  y su postulación, revalidando que el aviso siga abierto.
- **"Listo" (P1.7):** después de confirmar, la pantalla suma "Qué pasa ahora" (la empresa revisa,
  el tiempo de respuesta habitual si lo cargó, el contacto por correo y que puede no haber otro
  mensaje), "Tus datos" (cómo pedir verlos o borrarlos, con el correo de respuesta de la
  empresa) y "Ver otras vacantes en {empresa}". El servidor agrega acento, tiempo de respuesta
  y correo leyendo el perfil del portal; con el portal apagado la pantalla queda como antes.

## 4. Privacidad y datos

- **Retención y purga:** cron diario `recruiting.purge_expired` (04:23 UTC) que llama a
  `recruiting_purge_expired`. Borra candidatos vencidos según el plazo de la empresa (365 días
  por defecto), contados desde su última actualización. Nunca borra a quien tiene una
  postulación contratada o activa en una vacante abierta; una postulación activa en una vacante
  cerrada o archivada ya no retiene y su plazo corre desde el cierre. Postulaciones, historial,
  notas, entrevistas, respuestas y CV se van en cascada; los objetos de CV pasan por
  `private.recruiting_object_trash` y se borran cuando Storage confirma. La auditoría guarda
  cantidades, nunca datos.
- **Postulaciones sin confirmar:** cron `recruiting.purge_captures` cada 15 minutos borra las
  capturas públicas de más de 48 horas.
- **Pedidos de la persona:** `recruiting_subject_export` y `recruiting_subject_delete` (owners y
  admins) cubren todas las filas de un correo. La exportación incluye cada respuesta con su
  pregunta, los datos de contacto (`contact`: teléfono, LinkedIn y portfolio) y el texto del
  aviso aceptado.
- **Datos de contacto (P1.6):** viajan en la captura (`recruiting_public_captures.contact`, se
  borra al confirmar, como nombre y correo) y quedan con la primera respuesta verificada
  (`recruiting_public_application_intake.contact`), que se va en cascada con la postulación
  (borrado de la persona, purga y baja de la empresa). El equipo los ve en la tarjeta "Datos de
  contacto" de la postulación, debajo del correo: el teléfono como enlace `tel:` y LinkedIn y
  portfolio como texto seleccionable con un botón "Copiar", nunca como enlaces (HUMA no los
  abre, no los busca ni los previsualiza, y tampoco los ofrece para abrir con un clic). La auditoría no los guarda. El borrado (y el purge) cancela los mails de Selección
  en cola y borra destinatario y parámetros de los ya enviados.
- **CV y antivirus:** los CV usan la capa de archivos de B3 (bucket privado, URL firmada,
  descarga como adjunto) con la misma regla que el resto: solo `pending` e `infected` bloquean.
  Hoy **no hay antivirus configurado** (queda ClamAV con el adaptador de B10 C3 para el primer
  cliente); por eso **la subida anónima de CV desde el portal está cerrada** y el servidor
  rechaza cualquier archivo. Los CV solo se suben desde el dashboard.
- **Antiabuso** (`src/server/recruiting/public-apply.ts` y migración `20270123000200`):
  - Captcha Turnstile obligatorio; sin configuración `/apply` da 404 y el envío responde "no
    disponible".
  - Por IP: lectura del portal 120/min; envío de postulación 10/min y 60/hora; confirmación 30/min;
    20 mails de verificación por día por IP y empresa. Reenvío del link: 5/min y 20/día por IP
    sola, sin distinguir empresa.
  - Mails de verificación por día UTC: 300 por empresa, 100 por aviso y 5 por dirección, fuera
    del cupo diario general de mails de la empresa.
  - Respuestas sin caché (`no-store`, `noindex`).

## 5. Mails que envía el módulo

Todos pasan por la cola de B4 (`email_outbox`).

| Tipo (`email_kind`)             | Cuándo                                       | Nota                                                            |
| ------------------------------- | -------------------------------------------- | --------------------------------------------------------------- |
| `recruiting_apply_verification` | Postulación pública enviada o link reenviado | Link de confirmación de 48 h; topes propios                     |
| `recruiting_interview`          | Entrevista creada, reprogramada o cancelada  | Con `.ics`; solo si la empresa tiene activo el mail (ver abajo) |
| `recruiting_rejection`          | Rechazo, si la empresa prendió el correo     | Nunca dice el motivo                                            |
| `recruiting_apply_paused`       | Pausa automática de la postulación pública   | A owners y admins activos; uno por pausa                        |

El mail de entrevistas depende de una fila en `private.recruiting_interview_mail_settings` (el
remitente-organizador del `.ics`). Owners y admins la prenden o apagan en Configuración →
Selección (`recruiting_save_interview_mail`, con auditoría `recruiting.settings.interview_mail`).
El remitente no se elige: el servidor usa `no-reply@<EMAIL_FROM_DOMAIN>` (`mail.localhost` sin
dominio), el mismo que exige el worker; por eso no se prende por migración, porque el dominio
cambia por entorno. Si el dominio cambia, la pantalla avisa y al guardar se actualiza; las
entrevistas ya agendadas conservan el remitente anterior y no reciben más mails. Aplica a las
entrevistas que se agenden o cambien después de prenderlo; apagarlo frena también los mails
pendientes, incluidas cancelaciones. Respeta el modo prueba de mails de la empresa (la pantalla lo
avisa). Sin la fila la agenda funciona igual, sin mails. Owners y admins
ven estos mails en el historial de mails de la empresa (destinatario, tipo y estado, sin cuerpo).
A los 90 días `email_purge` borra el destinatario; la fila del mail queda.

## 6. Referencia técnica

**Rutas:** `src/routes/dashboard.recruiting.*`, `src/routes/careers.*`,
`src/routes/dashboard.platform.tsx`. **UI:** `src/components/recruiting/` (`jobs/`,
`application/`, `careers/`, `recruiting-ui.tsx`, `public-link.tsx`) y
`src/components/settings/recruiting-settings-section.tsx`. **Server functions:**
`src/lib/recruiting-*.functions.ts` y `src/lib/platform.functions.ts`; esquemas y contratos en `src/lib/recruiting/`; lógica de
servidor y crons en `src/server/recruiting/`. Textos en `src/locales/*/ats*.ts`.

**Tablas.** `public`: `recruiting_jobs`, `recruiting_stages`, `recruiting_job_team`,
`recruiting_job_postings`, `recruiting_candidates`, `recruiting_applications`,
`recruiting_application_history`, `recruiting_application_notes`, `recruiting_interviews`,
`recruiting_interview_evaluations`, `recruiting_rejection_reasons`. `private`:
`recruiting_settings`, `recruiting_application_add_requests`, `recruiting_events`,
`recruiting_application_files`, `recruiting_public_forms`, `recruiting_public_form_versions`,
`recruiting_public_captures`, `recruiting_public_application_intake`,
`recruiting_public_capture_mail`, `recruiting_interview_mail_settings`,
`recruiting_interview_mail_identity`, `recruiting_interview_mail_payloads`,
`recruiting_object_trash`, `platform_admins`, `recruiting_api_credentials`,
`recruiting_api_idempotency`. Las 11 tablas `public` tienen RLS forzado y se
escriben por RPC. Las `private` no tienen permisos para los usuarios y se usan solo a través de
funciones del servidor. Todas tienen `organization_id` salvo `platform_admins`,
`recruiting_interview_mail_identity` y `recruiting_interview_mail_payloads`.

**RPC principales.**

- Vacantes: `recruiting_create_job`, `recruiting_update_job`, `recruiting_set_job_status`,
  `recruiting_set_job_team_member`, `recruiting_save_stage`, `recruiting_reorder_stages`,
  `recruiting_job_summaries`, `recruiting_job_people`, `recruiting_departments`.
- Vacantes (sede): `recruiting_locations`.
- Aviso y formulario: `recruiting_save_job_posting`, `recruiting_save_public_form`,
  `recruiting_public_links`, `recruiting_public_postings`, `recruiting_public_form`,
  `recruiting_public_apply_definition`.
- Postulaciones: `recruiting_add_application`, `recruiting_transition_application`,
  `recruiting_add_note`, `recruiting_application_intake`, `register_recruiting_cv`,
  `authorize_recruiting_cv_upload`, `authorize_recruiting_cv_download`, `get_recruiting_cv`.
- Entrevistas: `recruiting_schedule_interview`, `recruiting_submit_interview_evaluation`,
  `recruiting_my_interviews`.
- Contratación: `recruiting_confirm_hire`.
- Público: `recruiting_capture_public_application_with_mail`,
  `recruiting_inspect_public_application`, `recruiting_confirm_public_application`,
  `recruiting_rotate_public_application_token_with_mail`, `recruiting_public_portal_profile`.
- Portal (owners y admins, `authenticated`): `recruiting_portal_settings_view`,
  `recruiting_save_portal_settings` y `recruiting_set_portal_cover`. Las lecturas públicas
  comparten `src/server/recruiting/careers-read.ts` (límite `careers.read`, postings y perfil).
- Configuración y datos: `recruiting_settings_view`, `recruiting_save_settings`,
  `recruiting_save_interview_mail`, `recruiting_resume_public_apply`,
  `recruiting_rejection_reasons_for`, `recruiting_save_rejection_reasons`,
  `recruiting_subject_export`, `recruiting_subject_delete`.
- Retención: `recruiting_purge_expired`, `recruiting_purge_public_captures`,
  `recruiting_trash_pending`, `recruiting_trash_done`.
- API v1 (ver sección 6 bis): `recruiting_api_overview`, `recruiting_api_set_enabled`,
  `recruiting_api_issue_credential`, `recruiting_api_revoke_credential` (owners y admins) y,
  solo `service_role`, `recruiting_api_authenticate`, `recruiting_api_list_jobs`,
  `recruiting_api_get_job`, `recruiting_api_list_applications`, `recruiting_api_get_application`,
  `recruiting_api_get_candidate`, `recruiting_api_rejection_reasons`,
  `recruiting_api_create_application`, `recruiting_api_transition_application` y
  `recruiting_api_purge_idempotency`.
- Plataforma: `platform_admin_status`, `platform_list_organizations`,
  `platform_set_recruiting_enabled`, y `recruiting_pilot_enabled`.

**Crons** (`src/server/recruiting/cron.ts`, sumados a `src/server/cron/jobs.ts`):
`recruiting.purge_expired` (diario 04:23 UTC), `recruiting.purge_captures` (minuto 7 de cada
cuarto de hora) y `recruiting.api_purge_idempotency` (minuto 41 de cada hora).

**Migraciones:** `supabase/migrations/20270122000000` a `20270122000021` (piloto) y
`20270123000000` a `20270123001300` (revisión, retención, pedidos de datos, revisión 3 y switch
de plataforma) y `20270124000100_ats_gaps` (sede, vencimiento y mail de entrevistas) y `20270125000000` /
`20270125000100_ats_deferred` (portal vacío, pausa por abuso, sin resolver, días en etapa, área y
responsable, circuito atómico), `20270126000000_ats_api_v1` (API pública v1) y
`20270127000000_careers_p0` (portal: logo, área, ciudad y país, perfil del portal, origen de la
postulación y vacante en la confirmación) y `20270128000000_careers_p1_data` (ficha, requisitos,
beneficios y salario del aviso; datos de contacto del formulario) y
`20270129000000_careers_p1_portal` (marca del portal, tiempo de respuesta y contacto en el perfil),
`20270130000000_recruiting_public_links_apply_state` y `20270130000100_ats_backlog_seleccion`
(descartar borrador, ubicación y borrado de etapas, edición del aviso con la vacante pausada,
aviso de privacidad por defecto y pausa en la definición pública).

**Tests.** pgTAP en `supabase/tests/database/b12_*.test.sql` y
`platform_admin_recruiting.test.sql`, `ats_gaps.test.sql`, `ats_deferred.test.sql`,
`careers_p0.test.sql`, `careers_p1_data.test.sql`, `careers_p1_portal.test.sql` y
`ats_backlog_seleccion.test.sql`. Vitest en `src/lib/recruiting/*.test.ts` (contratos,
formato del aviso, links públicos, metadatos y JSON-LD del portal, contraste del acento, filtros,
sitemap y borrador local) y `src/server/recruiting/*.test.ts` (cron, archivos, alta,
calendario de entrevistas, vacantes, postulación pública, lectura del portal y sitemap).

**Flags** (en `private.recruiting_settings`, por empresa): `enabled` (piloto, solo plataforma),
`public_careers_enabled`, `public_apply_enabled`, `rejection_mail_enabled`, `retention_days` y
`public_apply_paused_until` / `public_apply_resumed_at` / `public_apply_paused_at` /
`public_apply_pause_reason` (pausa por abuso) y `api_enabled` (API v1).
Además, el mail de entrevistas depende de `private.recruiting_interview_mail_settings` (se
configura en Configuración → Selección) y la
postulación pública de la configuración de Turnstile del entorno.

## 6 bis. API pública v1

Para conectar otro sistema (portal de empleos, otro ATS, una herramienta de datos). Contrato
completo en [`docs/api/ats-v1.openapi.yaml`](../api/ats-v1.openapi.yaml). PR de referencia:
`feat/ats-api-v1`.

**Apagada en tres niveles, y apagada por defecto en los tres:**

1. **Despliegue:** `RECRUITING_API_ENABLED` (`true`/`false`, var del Worker). Sin valor, solo
   el servidor local la sirve. En staging y producción está fijada en `"false"` en `vars` de
   `wrangler.jsonc` (los dos bloques, como `PAYSLIPS_ENABLED`), así que `/api/v1/*` responde
   404 aunque al Worker le falte `APP_ENV`; prenderla es un cambio en ese archivo. **Antes de
   habilitarla para un cliente hace falta un pentest** de la API (y el bypass de Cloudflare
   Access para `/api/v1/*`, que hoy no existe).
2. **Piloto:** `recruiting_settings.enabled`. Al apagarlo, la plataforma también apaga la API y
   al volver a prenderlo no se reabre sola (igual que el portal).
3. **Empresa:** `recruiting_settings.api_enabled`, switch "API habilitada" en Ajustes →
   Selección (`#api`) (owners y admins, con confirmación). Apagada, ninguna credencial autentica. La
   sección de la API aparece en Ajustes donde el despliegue la sirve; donde no, solo si
   quedaron credenciales sin revocar (por ejemplo, después de un rollback del flag), y entonces
   solo para listarlas y revocarlas.

**Credenciales** (`private.recruiting_api_credentials`):

- Las crean y revocan owners y admins desde Configuración → Selección → API. **Prender la API y
  crear credenciales pide sesión con MFA (`aal2`)**, aunque la empresa no exija MFA
  (`recruiting_require_api_admin`). **Apagarla y revocar no lo piden**: solo reducen el acceso y
  tienen que funcionar en una emergencia (decisión de la revisión de #141). Sin MFA la sección
  muestra "Ir a Mi cuenta" y deja solo apagar y revocar. El listado (solo metadatos) y la
  revocación funcionan con la API apagada.
- **Las credenciales son de la empresa, no de quien las creó** (decisión): siguen funcionando si
  esa persona deja la empresa o deja de ser owner o admin. El listado lo marca
  (`creatorActive`) con un aviso para que otro admin revise si hace falta revocarla. No hay
  revocación automática al cambiar la membresía.
- Formato `huma_<id>.<64 hex>`. El secreto se genera en la base, se muestra **una vez** en un
  diálogo que no se cierra con Escape ni clic afuera y no queda en caché; se guarda solo su
  SHA-256. Comparación en tiempo constante.
- Nombre (1 a 60), permisos y vencimiento obligatorio (30, 90, 180 o 365 días). Hasta 10
  activas por empresa. Se registra creador, fecha, último uso (a lo sumo una escritura por
  minuto) y revocación.
- Auditoría: `recruiting.api.set_enabled`, `recruiting.api_credential.issued` (permisos y
  vencimiento) y `recruiting.api_credential.revoked`. Las escrituras por API se auditan con la
  misma acción que en la app, sin actor y con `via: api` y `credentialId` en metadata.

**Permisos (scopes)** y lo que ve cada uno:

| Scope                | Permite                                                                                                                                                                    |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `jobs:read`          | Vacantes (todas las de la empresa, con área, sede, modalidad, jornada y seniority) y sus etapas                                                                            |
| `applications:read`  | Postulaciones (etapa, estado, fuente, versión; `has_cv` solo en el detalle) y motivos de rechazo; sin nombre, correo ni `candidate_id`                                     |
| `applications:write` | Crear postulaciones, moverlas de etapa y rechazarlas con motivo                                                                                                            |
| `candidates:read`    | Nombre, correo y `candidate_id` (en postulaciones y en `/candidates/{id}`); las postulaciones de la persona en `/candidates/{id}` solo si además tiene `applications:read` |

Una credencial ve toda la empresa, como un owner o admin (no se filtra por equipo de vacante).
Incluso una credencial solo con `applications:write` puede inferir si un correo ya se postuló a
una vacante (crear responde 200 en vez de 201); por eso los permisos de escritura se dan solo a
sistemas de confianza. `candidate_id` solo sale con `candidates:read` (también en las respuestas
de escritura): sin ese permiso, una credencial que carga un correo no puede usar el id para
encontrar las otras postulaciones de esa persona.
**Nunca expone:** CV (solo `has_cv`), respuestas del formulario, notas, evaluaciones, entrevistas
ni la nota del rechazo.

**Endpoints:** `GET /api/v1/jobs`, `GET /api/v1/jobs/{jobId}` (con etapas),
`GET|POST /api/v1/applications`, `GET /api/v1/applications/{id}`,
`POST /api/v1/applications/{id}/move`, `POST /api/v1/applications/{id}/reject`,
`GET /api/v1/candidates/{id}` y `GET /api/v1/rejection-reasons`.

**Reglas de negocio:** crear pide vacante abierta con cupo y reutiliza al candidato con el mismo
correo (si ya se postuló a esa vacante devuelve la postulación existente con 200). Mover y
rechazar piden `expected_version`, vacante abierta o pausada y postulación activa; mover no salta
etapas abiertas ni va a Contratada o Descartada; rechazar pide un motivo activo y, si la empresa
prendió el correo, encola el mail de rechazo como la app. Reabrir y contratar quedan en HUMA.

**Seguridad del HTTP** (`src/server/recruiting/api/handler.ts`): orden fijo despliegue → método
(405) → límite por IP (300/min) → credencial (401 uniforme) → scope (403) → límite por credencial
(lecturas 120/min y 10 000/día; escrituras 30/min y 2 000/día; 429 con `Retry-After` igual a la
ventana más larga superada: 60 o 86 400 s) → entrada.
Zod estricto en query y cuerpo (parámetros o campos desconocidos dan 422; los detalles nunca
repiten el valor), cuerpo JSON de hasta 16 KiB (leído como stream y cortado al pasar el tope,
aunque no venga `Content-Length`), cursores opacos con orden `created_at`/`id`
descendente (25 por página, máximo 100). Las escrituras exigen `Idempotency-Key`: misma clave y
mismo cuerpo repiten la respuesta (`Idempotent-Replayed: true`), otro cuerpo da 409. Las
respuestas guardadas tienen solo IDs y estados, nunca datos personales. Vencen a las 24 h aunque
la purga se atrase (el RPC ignora y borra una fila más vieja), y el cron
`recruiting.api_purge_idempotency` (minuto 41) borra en lotes hasta vaciar. Errores con un único formato
`{ error: { code, message, request_id, details? } }`; un recurso de otra empresa es 404. Los logs
llevan request id, operación y código de Postgres, nunca el token, su hash ni datos de
candidatos.

**Defensa en profundidad:** el handler valida y llama a un RPC `recruiting_api_*` que solo puede
ejecutar `service_role`. Cada RPC vuelve a comprobar credencial vigente, piloto, API de la
empresa y scope (`private.recruiting_api_principal`) y deriva la empresa de la credencial.

**Tests:** `supabase/tests/database/ats_api_v1.test.sql` (privilegios, MFA, emisión, hash,
revocada, vencida, API apagada, otra empresa, scopes, idempotencia, invariantes de mover y
rechazar, switch de plataforma, tope de credenciales y purga) y
`src/server/recruiting/api/*.test.ts` (handler, cursor y coherencia con el OpenAPI).

## 7. Pendientes y diferidos

- **PDA (evaluaciones) y webhooks:** fuera de v1. La PDA sigue en la rama `feat/b12-api-pda`
  ([tareas](../plan/b12/B12-tareas-piloto-api-pda.md)); sus migraciones se renumeran al
  retomarla. Los webhooks salientes no tienen diseño seguro todavía (firma, rotación,
  reintentos, protección SSRF).
- **API v1 antes de clientes:** pentest, bypass de Access para `/api/v1/*` y
  `RECRUITING_API_ENABLED` en `"true"` en `vars` de `wrangler.jsonc` del entorno. Diferido de v1: descarga de CV por API (cuando
  haya antivirus y un scope propio), escribir vacantes, reabrir y contratar por API, rotación de
  credenciales en un paso y límites configurables por credencial.
- **Subida de CV desde el portal y antivirus:** cerrada hasta configurar ClamAV; decisión tomada:
  sin antivirus hasta el primer cliente y después un Cloudflare Container que duerme solo (unos
  USD 6 por mes; estimación en `plan/PENDIENTES-USUARIO.md`, sección B10 C3).
- **Portal, P1 pendiente:** "Otras vacantes" en el aviso y mejora del mail de verificación. El CV
  en el portal (P1.10) sigue bloqueado por antivirus y pentest. El salario no está en la API v1.
  La frase "HUMA no decide la contratación" de la ayuda espera la revisión legal (B10). Si una
  empresa supera los 100 avisos, filtros y sitemap pasan a paginar en el servidor. Sumar al
  pentest la superficie pública nueva (sitemap y filtros en la URL) y evaluar quitar los
  metadatos EXIF/XMP de portada y logo (hoy se avisa en Configuración). Límite de frecuencia
  propio para subir la portada (hoy solo owners y admins pueden subirla).
- **Diferidos del PR #132:** columna "Vacantes abiertas" en Plataforma (el RPC no devuelve el
  conteo); autor en la actividad (el historial no guarda actor); próxima
  entrevista en las tarjetas del tablero; captura de Plataforma con MFA; avatar junto a la
  vacante; doble aviso de estado en borrador; KPI de entrevistas por semana calendario y KPIs
  que respeten los filtros.
- **Otros diferidos del piloto:** lectura de la postulación para entrevistadores fuera del
  equipo (la lista de miembros elegibles sigue visible para quien edita la vacante), preset
  "RR.HH." con Selección, loaders SSR del dashboard, breadcrumb de la postulación, cambio de destinatario u organizador de una
  entrevista, reencolado de mails de entrevista rechazados por cuota, y textos legales (aviso
  modelo, plazo de retención, correo de rechazo) con el abogado en B10.
