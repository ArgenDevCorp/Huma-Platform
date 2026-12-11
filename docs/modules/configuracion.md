# Ajustes (hub de configuración)

Ajustes ya no es una sola página larga. Es un hub con un menú propio y una página por grupo. Cada
módulo que tiene configuración muestra además un botón **Configurar** en su encabezado, que lleva a
su grupo.

Ajustes es solo para la configuración de la empresa y de sus módulos. Las preferencias personales
(tema, idioma y menú) están en **Mi cuenta** (`/dashboard/account`), junto con la seguridad de la
cuenta (PL-08/OPS-13).

## Rutas

- `/dashboard/settings` es el layout (`src/routes/dashboard.settings.tsx`). Muestra el título
  "Ajustes", el menú de grupos y la página del grupo elegido.
  - En escritorio el menú es una columna fija a la izquierda, con los títulos Organización y
    Módulos. Cada título nombra la lista de sus enlaces (`aria-labelledby`).
  - En el celular son los mismos enlaces en una fila que se desliza de costado.
  - El grupo activo lleva `aria-current="page"`.
- `/dashboard/settings` sin grupo (`dashboard.settings.index.tsx`) lleva al primer grupo
  visible. Quien no ve ningún grupo va a Mi cuenta (nunca de vuelta al índice, así no hay
  bucle con la página que lo redirigió).
  - Si la dirección trae un ancla vieja, gana el ancla. Hoy la única es `#recruiting`, que lleva
    a Selección. Así siguen funcionando los mails ya enviados.
  - Se resuelve en el navegador porque el ancla nunca llega al servidor.
- `/dashboard/settings/<grupo>` es la página de cada grupo, con su propio título de pestaña
  ("Ausencias · Ajustes | HUMA").
  - Arriba muestra "En esta página", con un enlace a cada sección. En pantallas angostas los
    enlaces son una sola fila de chips que se desliza de costado (más altos, fáciles de tocar);
    desde `sm` se acomodan en varias líneas.
  - Selección suma el ancla `#privacy-notice` (aviso de privacidad por defecto).
  - Las secciones son tarjetas apiladas, sin pestañas ni acordeones, para no perder cambios sin
    guardar.
  - `useScrollToHash` baja hasta el ancla cuando la sección termina de cargar.
- Si alguien abre un grupo que no puede ver, vuelve a `/dashboard/settings`.
- `/dashboard/settings/preferences` (enlaces viejos y respuestas de Humi) redirige a
  `/dashboard/account#preferences`, o a la parte que traía el ancla (`#appearance`, `#language`,
  `#menu`).

## Grupos y quién los ve

Las reglas están en una sola función pura: `src/lib/settings/groups.ts`, con tests en
`groups.test.ts`.

- El menú, cada página y los botones **Configurar** usan esa misma regla, a través de
  `useSettingsGroups`.
- Un grupo se ve si se ve alguna de sus secciones. Se edita si se edita alguna.
- Son las mismas reglas que tenía la página única.
- Es solo la interfaz: cada server function vuelve a controlar el rol y el acceso.

| Grupo (ruta)                          | Secciones (anclas)                                                                                                                                                                                                                      | Lo ve                                                                                              | Lo edita (muestra Configurar)                                                      |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Empresa (`/company`)                  | `#identity`, `#region`, `#fiscal`, `#sandbox` (solo owner)                                                                                                                                                                              | Owner y admin                                                                                      | Owner y admin                                                                      |
| Estructura (`/structure`)             | Áreas y sedes                                                                                                                                                                                                                           | Nómina, Legajos, Onboarding u Offboarding distinto de "sin acceso"                                 | Nómina: edición. La provincia de una sede también se edita con Ausencias: edición. |
| Calendario laboral (`/calendar`)      | `#holidays` (feriados y regiones), `#agreements` (convenios)                                                                                                                                                                            | Feriados: Calendarios o Ausencias. Convenios: Ausencias, Nómina o Legajos.                         | Calendarios o Ausencias: edición                                                   |
| Avisos automáticos (`/notifications`) | `#automations`, `#leader-alerts`                                                                                                                                                                                                        | Owner y admin. Quien ve Onboarding ve solo su aviso de preboarding.                                | Owner y admin                                                                      |
| Portal de empleados (`/portal`)       | Campos visibles del directorio y ausencias en el calendario (`#directory`)                                                                                                                                                              | Owner y admin                                                                                      | Owner y admin                                                                      |
| Ausencias (`/absences`)               | Tipos (`#types`), pedidos desde el portal (`#requests`), cobertura del equipo (`#coverage`), fechas clave (`#blackouts`)                                                                                                                | Ausencias distinto de "sin acceso"                                                                 | Ausencias: edición                                                                 |
| Onboarding (`/onboarding`)            | Checklist de onboarding (`#onboarding-checklist`), seguimiento de tareas (`#task-mail`, mail al responsable: owner/admin), kit del referente (`#buddy-kit`), check-ins (`#pulses`), checklist de offboarding (`#offboarding-checklist`) | Onboarding u Offboarding distinto de "sin acceso" (quien ve solo Offboarding ve solo su checklist) | Onboarding: edición; el checklist de offboarding, Offboarding: edición             |
| Encuestas (`/surveys`)                | Encuestas automáticas del ciclo de vida (`#lifecycle`): primer mes y salida; privacidad (`#privacy`, solo lectura)                                                                                                                      | Encuestas distinto de "sin acceso"                                                                 | Encuestas: edición                                                                 |
| Selección (`/recruiting`)             | Banner de pausa, `#general`, `#portal`, `#reasons`, `#api` (solo donde se sirve la API), `#data-requests`                                                                                                                               | Owner y admin, con el piloto activo o con datos guardados                                          | Owner y admin con el piloto activo                                                 |

Un miembro sin permisos de módulos no ve ningún grupo: el ítem "Ajustes" no aparece en su menú
lateral (`settingsNavVisible`) y `/dashboard/settings` lo lleva a Mi cuenta. Owners y admins
siempre ven Ajustes (Empresa).

Quien ve un grupo sin poder editarlo lo ve en modo lectura, con un aviso que dice qué permiso
hace falta (`ReadOnlyNotice`):

- Ausencias y Encuestas: un aviso único debajo de la descripción de la página.
- Onboarding: un aviso único si no se puede editar nada de la página; si se edita una parte (por
  ejemplo, Offboarding: edición con Onboarding: lectura), el aviso va en cada sección de lectura.
- Calendario laboral: un aviso por sección (feriados y convenios piden permisos distintos).
- Estructura: el aviso de la sección (la provincia de una sede puede seguir editable).
- Avisos automáticos no lleva aviso: quien ve solo Onboarding puede activar su propio aviso de
  preboarding, y ve una descripción acotada a ese interruptor.

En Selección, `#api` y su enlace aparecen solo donde se muestra la sección de la API: donde el
despliegue sirve la API o quedan credenciales sin revocar. En staging y producción
(`RECRUITING_API_ENABLED=false`) no aparecen.

Selección depende de sus datos, así que el menú la muestra recién cuando se cargan.

- Si alguien entra directo a la página, ve un esqueleto mientras carga y un error con
  "Reintentar" si falla.
- Si el piloto está apagado y no quedan datos, ve un aviso. No hay redirección, para evitar
  bucles.

## Mi cuenta y Seguridad de la organización

**Mi cuenta** (`/dashboard/account`, enlace en el encabezado, siempre visible) tiene:

- Preferencias (`#preferences`): apariencia (`#appearance`), idioma (`#language`) y personalizar
  menú (`#menu`). Se guardan en el navegador (`src/components/settings/account-section.tsx`).
- El email, la verificación en dos pasos propia, passkeys, identidades vinculadas y sesiones.

Como las preferencias ya no dependen de Ajustes, cualquier ítem del menú lateral se puede ocultar
desde Personalizar menú, también "Ajustes". Personalizar menú lista los mismos ítems que muestra
el menú lateral de esa persona (`src/lib/nav-visibility.ts`), incluidos Selección, Organigrama y
Recibos cuando están activos. Los ítems nuevos se suman a un orden ya guardado detrás de su
vecino en el orden por defecto (`withMissingMenuItems`).

La exigencia de verificación en dos pasos para toda la empresa está en **Administración →
Seguridad de la organización** (`#org-security`), junto al ingreso corporativo (SSO). La ven
propietarios y administradores; solo el propietario la cambia (`set_mfa_enforcement` vuelve a
controlar propietario y `aal2`), igual que antes en Mi cuenta. Si el propietario todavía no tiene
su propia verificación en dos pasos, la tarjeta enlaza a Mi cuenta → verificación en dos pasos
(`/dashboard/account#mfa`). Si no se puede leer el estado, muestra el error y "Reintentar".

En Humi, "Ir a Ajustes" lleva a `/dashboard/settings`; las tareas de tema, idioma y menú enlazan a
Mi cuenta (`#appearance`, `#language`, `#menu`).

## Botón Configurar en cada módulo

Es un componente compartido: `src/components/settings/module-settings-button.tsx`.

- Muestra un engranaje y el texto "Configurar". Su nombre accesible es "Configurar \<grupo>".
- Tiene el mismo tamaño en todos los módulos y va primero entre las acciones del encabezado.
- Aparece solo para quien puede **editar** el grupo. Quien solo lo ve llega igual desde Ajustes,
  en modo lectura.
- No usa `canFollowLink`, porque ese helper controlaría `access.settings` en lugar de las reglas
  de arriba.
- Con `section` se muestra solo a quien edita esa sección y no cualquiera del grupo (Onboarding,
  Salud del onboarding y Offboarding lo usan: el grupo Onboarding mezcla permisos de dos módulos).

## Plantillas de checklist (PL-07)

Cada empresa puede tener su plantilla de checklist de onboarding y de offboarding
(`public.checklist_templates`, una fila por empresa y tipo, RLS forzada; se lee con el permiso
de ver del módulo).

- Sin fila, o con la fila sin plantilla (`template` null), se usa la plantilla de HUMA en el
  idioma de la empresa (`organizations.default_locale`), definida en
  `src/lib/checklist-templates/defaults.ts`. Así no hay datos duplicados en SQL y las empresas
  nuevas no necesitan semilla. "Restaurar la predeterminada" deja la fila sin plantilla y sube
  la versión, así las versiones nunca se repiten.
- Se edita en Ajustes → Onboarding: fases (nombre y descripción) y tareas (nombre, responsable,
  día relativo a la fecha de ingreso o al último día, y "Referente" en onboarding; en inglés
  "Buddy"). Agregar,
  eliminar y subir o bajar. Las automatizaciones de la plantilla de HUMA se conservan.
- Se guarda con `save_checklist_template` y se restaura con `reset_checklist_template`. Las dos
  reciben la versión que se cargó: si otra pestaña la cambió (guardando o restaurando),
  responden `stale_version` y la pantalla se recarga. Las dos piden edición del módulo y
  escriben `audit_log` (`checklist_template.saved` / `.reset`).
- Se aplica solo a los checklists **nuevos**: los que ya existen no cambian. La usan
  `checklistFor` / `offboardingChecklistFor` (pantallas de Onboarding y Offboarding) y la tarea
  programada que materializa los checklists de los ingresos (`onboarding_materialize_due`).
- Validación en el navegador y en la base con los mismos límites (`TEMPLATE_LIMITS`): hasta 20
  fases, 50 tareas por fase y 200 en total; día entre -365 y 730. Cada tarea necesita nombre y
  responsable (igual que una tarea del checklist, que pide área), así las tareas creadas desde
  la plantilla se pueden editar.

| Pantalla               | Lleva a                                                | Se muestra con                   |
| ---------------------- | ------------------------------------------------------ | -------------------------------- |
| Selección → Vacantes   | `/dashboard/settings/recruiting`                       | Owner o admin, con piloto activo |
| Ausencias              | `/dashboard/settings/absences`                         | Ausencias: edición               |
| Calendarios            | `/dashboard/settings/calendar#holidays`                | Calendarios o Ausencias: edición |
| Onboarding             | `/dashboard/settings/onboarding`                       | Onboarding: edición              |
| Salud del onboarding   | `/dashboard/settings/onboarding#pulses`                | Onboarding: edición              |
| Offboarding            | `/dashboard/settings/onboarding#offboarding-checklist` | Offboarding: edición             |
| Personas y Organigrama | `/dashboard/settings/structure`                        | Nómina: edición                  |
| Encuestas              | `/dashboard/settings/surveys`                          | Encuestas: edición               |

Otros accesos directos:

- El aviso "portal apagado" de Vacantes lleva a `#general` de Selección.
- "Visible, pero no recibe postulaciones" (postulación apagada o pausada) tiene su propio
  "Configurar" a `#general` de Selección, en Vacantes y en el editor del aviso (owners y admins).
- En el editor de una vacante, la pestaña Equipo sin nadie elegible lleva a Administración
  ("Ir a permisos") para dar el permiso Selección (owners y admins).
- Ausencias → Solicitudes con los pedidos desde el portal apagados avisa y muestra "Configurar"
  a `/dashboard/settings/absences#requests` (Ausencias: edición). Las notificaciones de pedidos
  y avisos abren `/dashboard/absences?tab=requests&request=<id>`.
- La notificación y el mail de postulaciones pausadas llevan a `/dashboard/settings/recruiting`.
- En el asistente de Recibos, si falta el CUIT:
  - owners y admins tienen un enlace a `/dashboard/settings/company#fiscal`;
  - el resto ve un texto que pide a una persona administradora que lo cargue.
- Recibos conserva su propio diálogo de configuración.
- Los check-ins de onboarding (`#pulses`) enlazan a Ajustes → Encuestas para la encuesta anónima
  del primer mes (quien ve Encuestas). Antes estaba en la pestaña Resultados de Encuestas.

## Convenios en modo lectura

En Calendario laboral → Convenios, quien ve los convenios sin poder editarlos (Ausencias: lectura,
o Nómina/Legajos) ve "Ver convenio" y "Ver días del gremio": abren las reglas y los días en modo
lectura, sin botón de guardar. "Editar" y "Días del gremio" aparecen solo con Ausencias: edición,
que es lo que piden `upsertLaborAgreementFn` y `saveAgreementDaysFn`
(`agreementRowActions` en `src/lib/labor-agreements/access.ts`).
