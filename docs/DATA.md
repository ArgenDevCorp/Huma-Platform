# Datos: qué vive en la base y qué sigue en el navegador

Desde la fase B2 las personas de cada organización viven en Postgres (Supabase), aisladas
por organización con RLS. Este documento resume qué se guarda en la base, cómo se cargan
los datos de demostración y qué sigue del lado del cliente. El contrato técnico completo
(en inglés) está en [`B2-DESIGN.md`](./B2-DESIGN.md); la autenticación y los permisos de
B1, en [`AUTH.md`](./AUTH.md).

## Qué vive en la base

Migración: `supabase/migrations/20261205000000_people.sql`. Tests pgTAP:
`supabase/tests/database/07_people_rls.test.sql`, `08_people_rpcs.test.sql`,
`09_people_events.test.sql`, `10_people_drafts_privacy.test.sql` y `11_people_hardening.test.sql`.

| Tabla / vista                 | Contenido                                                                                                  |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `organizations.timezone`      | Zona horaria de la organización (por defecto `America/Argentina/Buenos_Aires`). Define qué día es "hoy".   |
| `departments`, `locations`    | Áreas y sedes (país + ciudad) de la organización.                                                          |
| `employees`                   | Una fila por persona: legajo (`file_number`), nombre, puesto, área, sede, líder, modalidad, fechas, etapa. |
| `employee_personal`           | Datos personales: email personal, teléfono, nacionalidad, hijos, idiomas, estudios.                        |
| `employee_sensitive`          | Documento, CUIL, datos bancarios y contactos de emergencia.                                                |
| `exit_details`                | Bajas: tipo (renuncia / desvinculación), motivo, recontratable y estado.                                   |
| `employment_lifecycle_events` | Historial inmutable de cada cambio de etapa y de datos (solo se agrega, nunca se edita ni se borra).       |
| `employee_checklists`         | Checklists de onboarding y offboarding por persona, con versión para detectar ediciones simultáneas.       |
| `employee_drafts`             | Borradores del asistente de alta.                                                                          |
| `preboarding_links`           | Links de preboarding: solo se guarda el hash del token; vencen a los 14 días.                              |
| `employee_roster` (vista)     | Lo que leen Nómina, Legajos, Analytics, etc.; corre con los permisos de quien consulta.                    |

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

En la app, el acceso pasa por las server functions de `src/lib/people.functions.ts`
(implementadas en `src/server/people/`) y los hooks de `src/lib/people/hooks.ts`
(`usePayrollModel`, `usePayrollPage`, `useEmployeeDetail`, `useChecklists`, …), que usan el
`QueryClient` del router. El roster se carga en el servidor al entrar a `/dashboard`.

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

Ojo: los tests pgTAP (`bunx supabase test db`) asumen una base vacía. Corré
`bunx supabase db reset` antes de correrlos si sembraste alguna organización.

## Qué sigue en el navegador

Estos datos siguen en `localStorage` o IndexedDB, sin aislamiento por organización en el
servidor, hasta las fases B3/B5:

- Archivos (`file-store`, IndexedDB), documentos y carpetas de los legajos
  (`huma-legajo-docs`, `huma-legajo-folders`) y archivos subidos en el preboarding
  (`huma-preboarding-uploads`). Los documentos nuevos se asocian al id del empleado.
- Documentos y firma electrónica (`huma-documents`); los destinatarios se siguen
  identificando por nombre.
- Encuestas: plantillas, encuestas lanzadas y finalizadas. Los resultados de demostración
  se calculan sobre el roster real.
- Plantillas de email, eventos propios del calendario y metas de Analytics.
- Personas del panel de administración (`huma-admin-people`), facturación y plan.
- Configuración: logo, nombre de la empresa, orden del menú y tema.
- Notificaciones: se guardan por organización en `huma-notifications:<organizationId>`.

Al entrar al dashboard se borran las claves viejas `huma-people-store`,
`huma-onboarding-checklists` y `huma-offboarding-checklists`: su contenido era de demo,
identificado por nombre y sin organización, así que no se migra.

## Pendiente

- **Cifrado de datos sensibles.** Documento, CUIL, datos bancarios y contactos de
  emergencia se guardan sin cifrar a nivel de columna (sí protegidos por RLS y
  `records:edit`). El cifrado queda para una fase posterior.
- **Límite de intentos en el preboarding.** La página pública `/preboarding/$token` no
  tiene rate limit propio. El token es largo y aleatorio y se guarda solo su hash, pero
  conviene agregar un límite antes de abrir el acceso.
- **Columnas de Nómina sin orden.** El servidor no ordena por modalidad, cumpleaños, líder,
  emails, tipo de baja, motivo, recontratable ni estado; esos encabezados no se pueden
  ordenar.
