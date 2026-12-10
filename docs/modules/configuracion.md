# Ajustes (hub de configuración)

Ajustes ya no es una sola página larga. Es un hub con un menú propio y una página por grupo. Cada
módulo que tiene configuración muestra además un botón **Configurar** en su encabezado, que lleva a
su grupo.

## Rutas

- `/dashboard/settings` es el layout (`src/routes/dashboard.settings.tsx`). Muestra el título
  "Ajustes", el menú de grupos y la página del grupo elegido.
  - En escritorio el menú es una columna fija a la izquierda, con los títulos Personal, Empresa
    y Módulos.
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

| Grupo (ruta)                          | Secciones (anclas)                                                                                                            | Lo ve                                                                      | Lo edita (muestra Configurar)                                                      |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Preferencias (`/preferences`)         | Apariencia, idioma, personalizar menú                                                                                         | Todos                                                                      | Todos (se guarda en el navegador)                                                  |
| Empresa (`/company`)                  | `#identity`, `#region`, `#fiscal`, `#sandbox` (solo owner)                                                                    | Owner y admin                                                              | Owner y admin                                                                      |
| Estructura (`/structure`)             | Áreas y sedes                                                                                                                 | Nómina, Legajos, Onboarding u Offboarding distinto de "sin acceso"         | Nómina: edición. La provincia de una sede también se edita con Ausencias: edición. |
| Calendario laboral (`/calendar`)      | `#holidays` (feriados y regiones), `#agreements` (convenios)                                                                  | Feriados: Calendarios o Ausencias. Convenios: Ausencias, Nómina o Legajos. | Calendarios o Ausencias: edición                                                   |
| Avisos automáticos (`/notifications`) | `#automations`, `#leader-alerts`                                                                                              | Owner y admin. Quien ve Onboarding ve solo su aviso de preboarding.        | Owner y admin                                                                      |
| Ausencias (`/absences`)               | Tipos (`#types`), pedidos desde el portal (`#requests`), cobertura mínima por área (`#coverage`), fechas clave (`#blackouts`) | Ausencias distinto de "sin acceso"                                         | Ausencias: edición                                                                 |
| Onboarding (`/onboarding`)            | Kit de buddy (`#buddy-kit`), check-ins de onboarding (`#pulses`)                                                              | Onboarding distinto de "sin acceso"                                        | Onboarding: edición                                                                |
| Selección (`/recruiting`)             | Banner de pausa, `#general`, `#portal`, `#reasons`, `#api`, `#data-requests`                                                  | Owner y admin, con el piloto activo o con datos guardados                  | Owner y admin con el piloto activo                                                 |

Un miembro sin permisos de módulos ve solo Preferencias.

Selección depende de sus datos, así que el menú la muestra recién cuando se cargan.

- Si alguien entra directo a la página, ve un esqueleto mientras carga y un error con
  "Reintentar" si falla.
- Si el piloto está apagado y no quedan datos, ve un aviso. No hay redirección, para evitar
  bucles.

La seguridad de la cuenta (contraseña, verificación en dos pasos, passkeys y sesiones) sigue en
**Mi cuenta** (`/dashboard/account`). Preferencias tiene un enlace a esa página.

El ítem "Ajustes" del menú lateral no se puede ocultar desde Personalizar menú, porque es el
camino de vuelta a Preferencias.

## Botón Configurar en cada módulo

Es un componente compartido: `src/components/settings/module-settings-button.tsx`.

- Muestra un engranaje y el texto "Configurar". Su nombre accesible es "Configurar \<grupo>".
- Aparece solo para quien puede **editar** el grupo. Quien solo lo ve llega igual desde Ajustes,
  en modo lectura.
- No usa `canFollowLink`, porque ese helper controlaría `access.settings` en lugar de las reglas
  de arriba.

| Pantalla               | Lleva a                                 | Se muestra con                   |
| ---------------------- | --------------------------------------- | -------------------------------- |
| Selección → Vacantes   | `/dashboard/settings/recruiting`        | Owner o admin, con piloto activo |
| Ausencias              | `/dashboard/settings/absences`          | Ausencias: edición               |
| Calendarios            | `/dashboard/settings/calendar#holidays` | Calendarios o Ausencias: edición |
| Onboarding             | `/dashboard/settings/onboarding`        | Onboarding: edición              |
| Salud del onboarding   | `/dashboard/settings/onboarding#pulses` | Onboarding: edición              |
| Personas y Organigrama | `/dashboard/settings/structure`         | Nómina: edición                  |

Otros accesos directos:

- El aviso "portal apagado" de Vacantes lleva a `#general` de Selección.
- La notificación y el mail de postulaciones pausadas llevan a `/dashboard/settings/recruiting`.
- En el asistente de Recibos, si falta el CUIT:
  - owners y admins tienen un enlace a `/dashboard/settings/company#fiscal`;
  - el resto ve un texto que pide a una persona administradora que lo cargue.
- Recibos conserva su propio diálogo de configuración.
