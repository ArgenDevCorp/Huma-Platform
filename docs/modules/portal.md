# Portal de empleados: directorio, calendario y novedades (lote "portal-encuestas", 2027-02)

Complementa [B14](../plan/B14-autoservicio-ausencias.md) (portal y pedidos de ausencias). El
portal suma tres secciones para todos los empleados: **Directorio**, **Calendario** y **Mi
perfil**, y las **Novedades** de la empresa en el inicio.

## Estructura y navegación (rediseño 2026-12)

- **App shell** (`src/routes/portal.tsx`, `src/components/portal/portal-shell-nav.tsx`): en
  desktop una barra lateral fija con el logo de la empresa (o sus iniciales), las secciones con
  ícono y badge (Pendientes = tareas de onboarding; Mi equipo = aprobaciones) y abajo el menú de la cuenta
  (Mi perfil, panel de administración si tiene membresía, idioma, salir). En tablet la barra queda
  solo con íconos; en mobile hay un header de 56 px y una barra inferior (Inicio, Mis
  solicitudes, Calendario, Más). Las reglas de visibilidad no cambiaron
  (`src/components/portal/nav-items.ts`, con tests). Skip-link "Ir al contenido",
  `aria-current` y badges con texto para lectores de pantalla. Decisión: los badges no se suman.
  "Pendientes" solo aparece si hay tareas de onboarding (regla de visibilidad existente) y las
  aprobaciones van en "Mi equipo", que es donde se resuelven; en mobile, si esa sección cae en
  "Más", el badge queda en "Más". El header mobile tiene logo y avatar; el avatar abre el menú
  de la cuenta (`aria-label` "Menú de tu cuenta", `aria-haspopup="menu"`).
- **Inicio** (`/portal`): banner compacto (ciruela de un solo tono) con fecha larga, saludo
  según la hora de la zona de la empresa y acciones rápidas (Pedir vacaciones; Avisar ausencia y
  Revisar aprobaciones en una fila de dos en mobile). Desktop: columna principal con **Requiere
  tu acción** (aprobaciones, tareas de onboarding por vencimiento y mis pedidos pendientes, con
  la antigüedad calculada en el día de la empresa; `src/lib/portal/home.ts`, con tests),
  **Novedades** (lista plana de las 3 primeras, "Ver todas" → `/portal/news`) y, en dos
  columnas, **Agenda** y **Mi info**; columna lateral con **Mis vacaciones**, **Quién está
  fuera hoy** y **Enlaces de la empresa**. Mobile: acción → vacaciones → quién está fuera →
  agenda → novedades → mi info → enlaces (en mobile el widget de vacaciones no repite el botón
  del banner). **Agenda**: feriados y cumpleaños de los próximos 30 días (una sola consulta a
  `portal_calendar` para agenda y ausencias). **Quién está fuera hoy**: avatar, nombre y
  "Vuelve el …" (siguiente día hábil, salteando fines de semana y feriados). **Mi info**: puesto,
  área, líder ("Sin asignar" si no tiene) y antigüedad. Cada widget tiene su carga (skeleton con
  `aria-busy`), su estado vacío y su error con "Reintentar".
- **Novedades** (`/portal/news`): todas las publicadas, mismo RPC que el widget.
- **Enlaces de la empresa**: hasta 12 links `https://`, editables por owners y admins en Ajustes
  → Portal ("Enlaces útiles"). Se abren en otra pestaña con `rel="noopener noreferrer"`. Si no
  hay ninguno, el widget no aparece. Guardar reemplaza la lista y escribe
  `company_links.updated` en `audit_log`.
- Pendiente (P1): portada propia de la empresa, saldo por tipo de licencia, vista de mes del
  calendario, documentos y encuestas en el portal, autor de las novedades.

## Directorio (`/portal/directory`)

Lista de las personas de la empresa con búsqueda (nombre, puesto, área o email laboral, sin
acentos) y filtro por área. La vista **Organigrama** (`?view=chart`) reutiliza
`OrgChartCanvas` en solo lectura y existe solo si la empresa muestra el campo Líder.

Quién aparece: personas activas, en onboarding **desde su fecha de ingreso**, y en proceso de
baja hasta su fecha de baja. No aparecen próximos ingresos, tampoco los que ya empezaron el
preboarding (onboarding con la fecha de ingreso por delante, que todavía se pueden cancelar), ni
los cancelados ni las bajas. Un líder que no aparece en el directorio no se muestra como líder de
nadie. Quien mira también tiene que estar listado (`private.directory_viewer_listed`): un próximo
ingreso con cuenta del portal no ve Directorio ni Calendario en el menú, y si entra por el link
ve "Vas a ver el directorio, el calendario y las novedades desde tu fecha de ingreso" en lugar de
un error.

### Qué datos se ven (dos llaves)

| Campo                                                   | Llave de la empresa (Ajustes → Portal de empleados) | Llave de la persona (Mi perfil) |
| ------------------------------------------------------- | --------------------------------------------------- | ------------------------------- |
| Nombre                                                  | Siempre                                             | —                               |
| Puesto, líder, área, oficina, email laboral             | Encendidos por defecto                              | —                               |
| Modalidad, país y región                                | Apagados por defecto                                | —                               |
| Cumpleaños (día y mes), nacionalidad, idiomas, WhatsApp | Apagados por defecto                                | Apagada por defecto             |

- Un dato personal se ve solo con **las dos** llaves encendidas. La base lo resuelve en cada
  fila (`private.directory_entry`) y devuelve `null` en lo demás: el navegador nunca recibe un
  dato que no se puede mostrar.
- El cumpleaños sale de la base como `MM-DD`: el año nunca se expone.
- La oficina se muestra solo para modalidad presencial o híbrida. País y región salen de la sede
  de trabajo (`locations` y `holiday_regions`).
- Nacionalidad e idiomas salen de `employee_personal`. El teléfono personal del legajo nunca se
  usa: el WhatsApp es un dato aparte (`employee_directory_profiles.whatsapp`).

### Mi perfil (`/portal/profile`)

Cada persona carga su WhatsApp y prende o apaga sus cuatro datos personales. Si la empresa no
muestra un dato, el switch avisa que nadie lo verá. Si la persona lo prende pero el dato no está
cargado en su legajo (fecha de nacimiento, nacionalidad o idiomas) o no cargó su WhatsApp, el
switch lo explica. Al final hay una vista previa de cómo la ven
sus compañeros. Cada cambio escribe `audit_log` (`directory_profile.updated`) con los nombres de
los campos, nunca los valores.

### RR.HH. (ficha de la persona → Datos personales)

Con Legajos: ver, se ve el WhatsApp y qué eligió mostrar la persona. Con Legajos: edición, se
corrige el número (`employee_directory.contact_updated` en `audit_log`). RR.HH. nunca cambia las
llaves de la persona.

## Calendario (`/portal/calendar`)

Por mes:

- **Feriados y días no laborables** de quien mira (su sede y su convenio, con
  `private.employee_days_off`), con el nombre del feriado.
- **Cumpleaños** de quienes los muestran (empresa y persona), con el día del año en curso. Un
  29 de febrero se muestra el 28 en años no bisiestos.
- **Quién está fuera**: ausencias confirmadas y no canceladas, solo **nombre y fechas**. Nunca
  el tipo, el motivo, las notas, el medio día ni los pedidos pendientes. La empresa lo puede
  apagar en Ajustes. Solo desde el primer día del mes pasado hasta el último día del mes un año
  adelante (`absencesFrom` y `absencesTo` de `portal_calendar`): nadie puede reconstruir el
  historial de ausencias de un compañero recorriendo meses viejos. Fuera de esa ventana el
  calendario sigue mostrando feriados y cumpleaños y explica que las ausencias no se muestran.

## Novedades

- **RR.HH.** (`/dashboard/news`, ítem "Novedades" del menú): owners, admins y miembros con
  **Inicio: edición**. Crear, editar, fijar, publicar, despublicar y eliminar. Todo escribe
  `audit_log` (`company_post.created`, `.updated`, `.published`, `.unpublished`, `.deleted`).
- **Empleados**: en el inicio del portal, las publicadas, fijadas primero y después las más
  nuevas (hasta 20). Los borradores nunca llegan al portal. Son internas: el mismo público que
  el directorio, así que un próximo ingreso con cuenta del portal no ve novedades hasta su fecha
  de ingreso (`portal_company_posts` devuelve una lista vacía, sin error).
- El texto admite un Markdown reducido: párrafos, títulos `#`, listas `-` y `1.`, citas `>`,
  `**negrita**`, `*cursiva*`, `` `código` `` y enlaces `[texto](https://...)`. Se dibuja con
  elementos de React (`src/lib/news/markdown.ts` y `src/components/news/safe-markdown.tsx`): el
  HTML queda como texto literal y los enlaces solo aceptan `http(s)` y `mailto`.

## Ajustes → Portal de empleados (`/dashboard/settings/portal`)

Solo owners y admins. Campos visibles del directorio y el switch de ausencias del calendario.
Cada cambio escribe `portal_directory_settings.updated` en `audit_log`.

## Referencia técnica

- Migraciones: `20270204000100_portal_directory.sql`, `20270204000200_company_posts.sql` y
  `20270206000000_portal_company_links.sql` (`company_links`; RPCs `portal_company_links`,
  `admin_company_links`, `admin_save_company_links`; pgTAP `portal_company_links.test.sql`).
- Tablas (RLS forzada, sin grants para `authenticated`; solo lectura de `service_role` para la
  exportación de la empresa): `portal_directory_settings`, `employee_directory_profiles`,
  `company_posts`.
- RPCs del portal (atadas a `private.current_employee`): `portal_directory`,
  `portal_directory_profile`, `portal_save_directory_profile`, `portal_calendar` (hasta 93
  días), `portal_company_posts`.
- RPCs del panel: `get_portal_directory_settings` y `save_portal_directory_settings` (owner o
  admin), `get_employee_directory_contact` (Legajos: ver), `update_employee_directory_contact`
  (Legajos: edición), `list_company_posts`, `save_company_post`, `set_company_post_published` y
  `delete_company_post` (Inicio: edición; owners y admins pasan por rol).
- Lógica pura con tests: `src/lib/directory/logic.ts`, `src/lib/news/markdown.ts`,
  `src/lib/news/types.ts`.
- pgTAP: `notes_portal_directory.test.sql` (todas las combinaciones campo × llave de la empresa
  × llave de la persona, permisos, alcance por empresa y auditoría) y
  `notes_company_posts.test.sql`.
