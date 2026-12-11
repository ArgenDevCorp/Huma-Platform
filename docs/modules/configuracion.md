# Ajustes (hub de configuración)

Ajustes ya no es una sola página larga. Es un hub con un menú propio y una página por grupo. Cada
módulo que tiene configuración muestra además un botón **Configurar** en su encabezado, que lleva a
su grupo.

## Rutas

- `/dashboard/settings` es el layout (`src/routes/dashboard.settings.tsx`). Muestra el título
  "Ajustes", el menú de grupos y la página del grupo elegido.
  - En escritorio el menú es una columna fija a la izquierda, con los títulos Personal,
    Organización y Módulos. Cada título nombra la lista de sus enlaces (`aria-labelledby`).
  - En el celular son los mismos enlaces en una fila que se desliza de costado.
  - El grupo activo lleva `aria-current="page"`.
- `/dashboard/settings` sin grupo (`dashboard.settings.index.tsx`) lleva al primer grupo
  visible, que siempre es Preferencias.
  - Si la dirección trae un ancla vieja, gana el ancla. Hoy la única es `#recruiting`, que lleva
    a Selección. Así siguen funcionando los mails ya enviados.
  - Se resuelve en el navegador porque el ancla nunca llega al servidor.
- `/dashboard/settings/<grupo>` es la página de cada grupo, con su propio título de pestaña
  ("Ausencias · Ajustes | HUMA").
  - Arriba muestra "En esta página", con un enlace a cada sección.
  - Las secciones son tarjetas apiladas, sin pestañas ni acordeones, para no perder cambios sin
    guardar.
  - `useScrollToHash` baja hasta el ancla cuando la sección termina de cargar.
- Si alguien abre un grupo que no puede ver, vuelve a `/dashboard/settings`.

## Grupos y quién los ve

Las reglas están en una sola función pura: `src/lib/settings/groups.ts`, con tests en
`groups.test.ts`.

- El menú, cada página y los botones **Configurar** usan esa misma regla, a través de
  `useSettingsGroups`.
- Un grupo se ve si se ve alguna de sus secciones. Se edita si se edita alguna.
- Son las mismas reglas que tenía la página única.
- Es solo la interfaz: cada server function vuelve a controlar el rol y el acceso.

| Grupo (ruta)                          | Secciones (anclas)                                                                                                                                         | Lo ve                                                                                              | Lo edita (muestra Configurar)                                                      |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Preferencias (`/preferences`)         | Apariencia (`#appearance`), idioma (`#language`), personalizar menú (`#menu`)                                                                              | Todos                                                                                              | Todos (se guarda en el navegador)                                                  |
| Empresa (`/company`)                  | `#identity`, `#region`, `#fiscal`, `#sandbox` (solo owner)                                                                                                 | Owner y admin                                                                                      | Owner y admin                                                                      |
| Estructura (`/structure`)             | Áreas y sedes                                                                                                                                              | Nómina, Legajos, Onboarding u Offboarding distinto de "sin acceso"                                 | Nómina: edición. La provincia de una sede también se edita con Ausencias: edición. |
| Calendario laboral (`/calendar`)      | `#holidays` (feriados y regiones), `#agreements` (convenios)                                                                                               | Feriados: Calendarios o Ausencias. Convenios: Ausencias, Nómina o Legajos.                         | Calendarios o Ausencias: edición                                                   |
| Avisos automáticos (`/notifications`) | `#automations`, `#leader-alerts`                                                                                                                           | Owner y admin. Quien ve Onboarding ve solo su aviso de preboarding.                                | Owner y admin                                                                      |
| Ausencias (`/absences`)               | Tipos (`#types`), pedidos desde el portal (`#requests`), cobertura del equipo (`#coverage`), fechas clave (`#blackouts`)                                   | Ausencias distinto de "sin acceso"                                                                 | Ausencias: edición                                                                 |
| Onboarding (`/onboarding`)            | Checklist de onboarding (`#onboarding-checklist`), kit de buddy (`#buddy-kit`), check-ins (`#pulses`), checklist de offboarding (`#offboarding-checklist`) | Onboarding u Offboarding distinto de "sin acceso" (quien ve solo Offboarding ve solo su checklist) | Onboarding: edición; el checklist de offboarding, Offboarding: edición             |
| Selección (`/recruiting`)             | Banner de pausa, `#general`, `#portal`, `#reasons`, `#api` (solo donde se sirve la API), `#data-requests`                                                  | Owner y admin, con el piloto activo o con datos guardados                                          | Owner y admin con el piloto activo                                                 |

Un miembro sin permisos de módulos ve solo Preferencias.

Quien ve un grupo sin poder editarlo lo ve en modo lectura, con un aviso que dice qué permiso
hace falta (`ReadOnlyNotice`):

- Ausencias: un aviso único debajo de la descripción de la página.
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

La seguridad de la cuenta (contraseña, verificación en dos pasos, passkeys y sesiones) sigue en
**Mi cuenta** (`/dashboard/account`). Preferencias tiene un enlace a esa página.

El ítem "Ajustes" del menú lateral no se puede ocultar desde Personalizar menú, porque es el
camino de vuelta a Preferencias; en su fila dice "Siempre visible". Personalizar menú lista los
mismos ítems que muestra el menú lateral de esa persona (`src/lib/nav-visibility.ts`), incluidos
Selección, Organigrama y Recibos cuando están activos. Los ítems nuevos se suman a un orden ya
guardado detrás de su vecino en el orden por defecto (`withMissingMenuItems`).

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
  día relativo a la fecha de ingreso o al último día, y "Buddy" en onboarding). Agregar,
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
