# HUMA: análisis del proyecto y plan de desarrollo

> **Documento histórico.** Describe el proyecto **antes** de tener backend. El plan vigente
> está en [`docs/plan/`](./plan/README.md). Las secciones 5 a 7 (plan, infraestructura y
> próximos pasos) quedan reemplazadas: proponían archivos, Stripe y Hyperdrive, y la
> arquitectura real es Supabase con RLS, `supabase-js` y Mercado Pago.

> Auditoría del 2026-12-04 sobre `main` @ `483bb3f`. Seis grupos de módulos más infraestructura se analizaron en paralelo. Después, cuatro verificadores independientes revisaron contra el código unas 60 afirmaciones de los grupos con lógica de negocio (ciclo de vida, legajos/documentos/calendario, encuestas/analytics, administración/facturación), y un crítico revisó landing, auth e infra. Las afirmaciones refutadas se quitaron; las matizadas están aclaradas donde corresponde.
> **No se corrieron typecheck, lint ni tests**: en esta máquina no hay `node_modules` ni `bun`. Todo lo que sigue sale de leer el código.

---

## 1. Resumen ejecutivo

- **Qué es:** HUMA es un SaaS de RRHH para PyMEs de Argentina y LATAM. Cubre onboarding, nómina (padrón), legajos, documentos, offboarding, calendario, analytics, encuestas de clima, plantillas de mail, administración y facturación. Incluye una landing comercial con precios y formulario de contacto.
- **Estado real:** es una **demo de frontend muy pulida**. Tiene unas 20 mil líneas, UI completa y lógica de negocio razonable, con modelos puros y testeados. Pero **no tiene backend**:
  - no hay base de datos;
  - no hay autenticación real;
  - no hay multi-tenant;
  - todos los datos viven en `localStorage` o `IndexedDB` del navegador.
- **Ningún módulo está listo para producción.** Ninguno puede cargar datos reales de una empresa, porque eso necesita primero auth, DB, tenant y permisos. Es coherente con la regla de `AGENTS.md`: "la demo queda local hasta que se pidan cuentas reales".
- **Lo único que hace algo "real" es el formulario de contacto de la landing.** Envía cada lead a un Google Sheet y por mail a Gmail, usando el connector gateway de Lovable.
- **Varias funciones parecen reales pero son simuladas:** firma de documentos, envío de encuestas, invitaciones, permisos, portal de pre-boarding, cobros y tipo de cambio (ver §4).

## 2. Documentación existente

| Archivo                                          | Qué es                                                                                 | Utilidad                                                                                                              |
| ------------------------------------------------ | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `README.md`                                      | El **prompt original** de Lovable (lista de features) más instrucciones genéricas      | Sirve como "spec" original para medir qué falta. No es documentación técnica. Pide `npm`, pero el proyecto usa `bun`. |
| `AGENTS.md`                                      | 3 reglas de arquitectura: ciclo de vida en el store compartido, fechas ISO, demo local | Hay que respetarlas                                                                                                   |
| `roadmap.md`                                     | Checklist de la última iteración, todo tildado                                         | Histórico                                                                                                             |
| `.lovable/plan/iteración-huma-...-2026-08-13.md` | Plan de una iteración de Lovable: store compartido, KPIs, dark mode, FX, etc.          | Explica decisiones de diseño                                                                                          |
| Este documento                                   | Análisis y plan                                                                        | —                                                                                                                     |

No hay documentación de arquitectura, de deploy, de variables de entorno ni de API.

## 3. Lenguaje e infraestructura actual

| Pieza             | Detalle                                                                                                                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lenguaje          | TypeScript (strict, con `noUnused*` apagado), React 19                                                                                                                                                  |
| Framework         | **TanStack Start** 1.168 (SSR, file-based routing en `src/routes`, server functions con `createServerFn`)                                                                                               |
| UI                | Tailwind 4, shadcn/radix (46 primitivas, varias sin uso), lucide, recharts, dnd-kit, sonner                                                                                                             |
| Build             | Vite 7 envuelto por `@lovable.dev/vite-tanstack-config`, que **ya incluye** los plugins de tanstackStart, react, tailwind y cloudflare. No hay que agregarlos de nuevo.                                 |
| Runtime de deploy | **Cloudflare Workers** (`wrangler.jsonc`, `nodejs_compat`, entry `src/server.ts`)                                                                                                                       |
| Deploy actual     | **Lovable**: cada push a `main` se sincroniza y Lovable publica. No hay CI (`.github/` no existe).                                                                                                      |
| Paquetes          | bun (`bun.lock`, `bunfig.toml` con `minimumReleaseAge` de 24 h)                                                                                                                                         |
| Tests             | vitest, 9 archivos y unos 79 casos. Solo cubren **modelos puros**: analytics, onboarding, payroll, billing, pricing, survey-results, humi, weekly-news e i18n. No hay tests de componentes ni E2E.      |
| Persistencia      | Unas 25 claves de `localStorage` (`huma-*`) y IndexedDB `huma-files` para los binarios                                                                                                                  |
| Server functions  | Solo una: `src/lib/contact.functions.ts`                                                                                                                                                                |
| Errores           | `src/server.ts` y `src/start.ts` muestran una página 500 con marca. `error-capture.ts` usa una variable global y puede mezclar errores entre requests. Todo termina en `console.error`, sin telemetría. |
| Seguridad HTTP    | No hay CSP, HSTS, X-Frame-Options ni Referrer-Policy                                                                                                                                                    |

## 4. Estado por módulo

Cada módulo tiene dos columnas de estado:

- **Demo:** qué tan completo está como demo (UI y lógica con datos locales).
  - ✅ completo
  - 🟡 parcial o con bugs
  - 🔴 maqueta
- **Producción:** qué tan listo está para datos reales. Hoy **ninguno** pasa este filtro, porque no hay auth ni DB.
  - 🟡 = no depende de datos de clientes y podría salir casi como está, con huecos acotados.
  - 🔴 = necesita auth y DB como mínimo, y en general también integraciones.

| Módulo                                   | Archivos principales                                                  | Qué hace                                                                                        | Demo                        | Producción | Qué falta (resumen)                                                                                                                                                                |
| ---------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Landing**                              | `routes/index.tsx`, `components/landing/*`                            | Hero, módulos, precios con calculadora y moneda local, quiénes somos, contacto, CTA             | ✅                          | 🟡         | Redes vacías, sin `og:image`, sitemap ni robots, sin analytics ni banner de cookies, sin headers de seguridad                                                                      |
| **Formulario de contacto**               | `contact-section.tsx`, `lib/contact.functions.ts`                     | Lead → Google Sheet + mail a Gmail (gateway Lovable)                                            | 🟡                          | 🟡         | Depende de Lovable. Sin rate limit ni captcha. "Agendar demo" es falso. Sin consentimiento de datos. No es idempotente.                                                            |
| **Precios / FX / planes**                | `lib/pricing.ts`, `fx.ts`, `plans.ts`                                 | 3 planes por colaborador con mínimo; anual = 10 meses; setup USD 250; conversión a 7 monedas    | ✅                          | 🔴         | Tipo de cambio **mock**, con contradicción "compra" vs "venta". Sin checkout. El plan vive en localStorage.                                                                        |
| **Auth**                                 | `login.tsx`, `register.tsx`, `forgot-password.tsx`                    | Pantallas con banner "Modo demo"                                                                | 🔴                          | 🔴         | **No autentica.** `/dashboard` no tiene guard. "Salir" no cierra nada. No hay roles, MFA ni SSO.                                                                                   |
| **Legales**                              | `privacidad.tsx`, `terminos.tsx`, `seguridad.tsx`                     | Textos legales                                                                                  | 🟡                          | 🔴         | Afirman controles que **no existen** (permisos, aislamiento por empresa, backups). Requieren revisión legal.                                                                       |
| **Shell del dashboard**                  | `dashboard-shell.tsx`, `dashboard.tsx`                                | Sidebar configurable, campana, usuario                                                          | ✅                          | 🔴         | El usuario siempre es "Sofía Almeida". El menú no respeta permisos.                                                                                                                |
| **Inicio**                               | `dashboard.index.tsx`, `lib/weekly-news.ts`                           | Novedades de la semana: ingresos, bajas, cumpleaños, aniversarios, eventos                      | ✅                          | 🔴         | Cruza datos por nombre (falla con homónimos). Sin KPIs ni tareas.                                                                                                                  |
| **Notificaciones**                       | `notifications-popover.tsx` (en people-store)                         | Campana con leídas y no leídas                                                                  | ✅                          | 🔴         | Solo locales. El campo `time` es texto, no fecha ISO. Sin email ni push.                                                                                                           |
| **Ajustes**                              | `dashboard.settings.tsx`                                              | Tema, idioma, menú (drag & drop), nombre y logos                                                | ✅                          | 🔴         | Todo es por navegador. El logo institucional no se usa. Sin perfil, zona horaria ni contraseña.                                                                                    |
| **i18n**                                 | `lib/i18n.tsx`, `i18n-dict.ts`, `auto-translate.tsx`                  | Español e inglés                                                                                | 🟡                          | 🟡         | Dos sistemas superpuestos (diccionario más traducción del DOM, frágil). El SSR siempre sale en español.                                                                            |
| **Humi (asistente)**                     | `lib/humi.ts`, `humi-chat.tsx`                                        | Guía paso a paso por palabras clave (**no usa LLM**)                                            | ✅                          | 🟡         | Puede quedar desactualizado respecto de la UI. No registra preguntas sin respuesta.                                                                                                |
| **Nómina**                               | `dashboard.payroll.tsx`, `lib/payroll-model.ts`, `people-store.ts`    | Padrón con 4 pestañas, filtros, CSV, alta y baja en 2 pasos, reactivar                          | ✅                          | 🔴         | **No liquida sueldos.** CSV vulnerable a fórmulas. Estado indexado por nombre. No se puede editar una baja.                                                                        |
| **Alta de colaborador**                  | `new-hire-wizard.tsx`                                                 | Wizard de 5 pasos con validaciones (DNI, CUIL, edad, duplicados) y borradores                   | 🟡                          | 🔴         | Bug: "Ir a Onboarding" navega aunque la validación falle. Fecha en UTC. Los borradores pierden los archivos. Dominio `@huma.app` fijo.                                             |
| **Onboarding**                           | `dashboard.onboarding.tsx`, `lib/onboarding-model.ts`                 | Checklist por persona: fases, tareas, drag & drop, pendientes agrupados en hoy, mañana y 7 días | 🟡                          | 🔴         | **No hay "Finalizar onboarding"**: la persona queda listada para siempre. No hay plantilla de empresa. El link de pre-boarding solo se copia.                                      |
| **Pre-boarding** (`/preboarding/$token`) | `preboarding.$token.tsx`                                              | Portal para que el ingresante suba documentación                                                | 🔴                          | 🔴         | **No funciona en el dispositivo del ingresante**: el token vive en el localStorage de RRHH. Solo acepta PDFs y no pide datos personales.                                           |
| **Offboarding**                          | `dashboard.offboarding.tsx`                                           | Checklist de baja, cancelar baja                                                                | 🟡                          | 🔴         | No se cierra después del último día. Las "automatizaciones" son cosméticas (revocar accesos es un checkbox). Faltan liquidación final y certificado del art. 80.                   |
| **Legajos**                              | `dashboard.records.tsx`, `lib/legajo-store.ts`, `file-store.ts`       | Ficha personal y gestor documental con 10 carpetas                                              | 🟡                          | 🔴         | Los datos de personas demo son **inventados** (`detailFor`). Bug de carpeta `desempeno`/`evaluaciones`. No se puede borrar ni renombrar. El blob se abre en el mismo origen (XSS). |
| **Documentos (firma)**                   | `dashboard.documents.tsx`                                             | Bandeja de firma, wizard de 3 pasos, KPIs                                                       | 🟡                          | 🔴         | **La firma no es real**: "Marcar firmado" lo pulsa RRHH. Los recordatorios abren Gmail. Los destinatarios salen de `sample-data` estático. `expired` nunca se calcula.             |
| **Plantillas de mail**                   | `dashboard.templates.tsx`, `use-template-dialog.tsx`                  | 14 plantillas más 3 modelos, variables, preview                                                 | ✅                          | 🔴         | **No envía**: abre Gmail. Promete automatizaciones (cumpleaños) que no existen. Sin plantillas de documentos.                                                                      |
| **Calendario**                           | `dashboard.calendar.tsx`, `lib/calendar-store.ts`, `people-events.ts` | Mes y semana, eventos automáticos de personas y eventos propios                                 | 🟡                          | 🔴         | Sin sincronización con Google u Outlook. Bugs en bordes de mes y en multi-día. El link de gcal tiene la fecha de fin mal. Sin feriados ni licencias.                               |
| **Encuestas**                            | `dashboard.surveys.tsx`, `lib/survey-model.ts`, `survey-dialogs.tsx`  | 16 plantillas en 4 categorías, lanzar y cerrar                                                  | 🟡                          | 🔴         | **No se envían ni se responden**: no existe la ruta del empleado. El progreso es una fórmula. Sin recurrencia ni disparadores.                                                     |
| **Resultados de encuestas**              | `lib/survey-results.ts`, `survey-report.tsx`                          | Favorabilidad, eNPS, cortes con k-anonimato 5, insights, plan de acción                         | ✅ (sobre datos sintéticos) | 🔴         | Las respuestas se **generan con PRNG**. El CSV de respuestas permite re-identificar personas. No hay snapshot de resultados.                                                       |
| **Analytics**                            | `dashboard.analytics.tsx`, `lib/analytics-model.ts`                   | Panorama, rotación, composición, onboarding, clima, metas, costo de rotación                    | 🟡                          | 🔴         | **Faltan los filtros País y Oficina** del README. Clima ignora los filtros. El onboarding se "estima" por días. El PDF es `window.print`.                                          |
| **Administración**                       | `dashboard.admin.tsx`                                                 | Admins, invitaciones, matriz de permisos por módulo                                             | 🟡                          | 🔴         | **Los permisos no se aplican en ningún lado.** Las invitaciones no envían nada. **No hay gestión de empleados ni de departamentos** (lo pide el README).                           |
| **Facturación**                          | `lib/billing.ts` (más la UI en admin)                                 | Ciclo mensual, upgrade prorrateado, downgrade programado, historial                             | ✅ (lógica testeada)        | 🔴         | **Sin pasarela de pago.** "Visa 4242" fija. Cobra meses atrasados con los asientos actuales. Sin facturas ni IVA.                                                                  |
| **2FA**                                  | deps `otpauth`, `qrcode`, `input-otp`                                 | —                                                                                               | 🔴                          | 🔴         | Las dependencias están instaladas **pero no se usan**.                                                                                                                             |

### Features del README que faltan o están simuladas

- Registro y recuperación de contraseña reales.
- Filtros por **país y oficina**.
- **Feedback anónimo** real.
- Encuestas de ingresantes y trimestrales **enviadas a empleados**.
- **Gestión de departamentos y empleados** en Administración.
- Subida de documentos que llegue a RRHH.

### Código muerto

- `action-button.tsx`, `theme-toggle.tsx` (además tiene un bug de `JSON.stringify`), `filters-bar.tsx` y `hooks/use-mobile.tsx`.
- `TASK_TO_STEP` en onboarding y `cancelledExits` en offboarding.
- Exports legacy de `sample-data.ts`.
- 15 componentes de `ui/` sin uso.
- Dependencias sin uso: `otpauth`, `qrcode`, `@hookform/resolvers` y `@cloudflare/vite-plugin` (quitadas en A1). Corrección: `nitro` **sí se usa**, porque es el que genera el build para Cloudflare.

### Aclaración de seguridad

Uno de los análisis marcó una "inyección de headers SMTP" en `contact.functions.ts`. **La verificación lo refutó.** El Subject siempre lleva "—", así que siempre se codifica en RFC 2047, y `Reply-To` pasa por `z.email()`. Aun así, conviene rechazar `\r\n` en nombre y apellido como hardening.

---

## 5. Plan de desarrollo

Son dos carriles. El **A** se puede hacer ya, sin backend, y mejora la demo. El **B** es el camino a producción, **en orden de dependencias**: cada etapa habilita a la siguiente.

### Carril A: correcciones en la demo (sin backend), unos días

| #   | Tarea                                                                                                                                                                                                   | Archivos                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| A1  | Preparar el entorno: instalar bun, `bun install`, correr `tsc`, lint y tests, y arreglar lo que falle. Corregir `.claude/launch.json` (usar `bun` del PATH). Agregar el script `typecheck`.             | `package.json`, `.claude/launch.json`                                              |
| A2  | Crear el helper único `todayISO()` en hora local y reemplazar los `toISOString().slice(0,10)`                                                                                                           | `people-store.ts:237`, `new-hire-wizard.tsx:100`, páginas                          |
| A3  | Agregar la transición **en_onboarding → activo** ("Finalizar onboarding" al 100 %) y el cierre de offboarding después de la fecha                                                                       | `people-store.ts`, `dashboard.onboarding.tsx:167`, `dashboard.offboarding.tsx:258` |
| A4  | Bug del wizard: "Ir a Onboarding" solo si `confirm()` devuelve ok. Hoy `confirm()` no devuelve nada. Es difícil de disparar, porque "Siguiente" se bloquea con pasos inválidos, pero el defecto existe. | `new-hire-wizard.tsx:209,520`                                                      |
| A5  | Unificar categorías y carpetas (`desempeno`/`evaluaciones` y las categorías demo de Documentos)                                                                                                         | `doc-categories.ts`, `dashboard.records.tsx:206,407`, `dashboard.documents.tsx`    |
| A6  | Que Documentos tome los destinatarios de `payrollModel(store).active` y no de `sample-data` (regla de AGENTS.md). Calcular el estado `expired`.                                                         | `dashboard.documents.tsx:19,68,384`                                                |
| A7  | Corregir el calendario: eventos multi-día y en bordes de mes, vista semana, y fecha de fin exclusiva en gcal                                                                                            | `dashboard.calendar.tsx:96,206-210,384`                                            |
| A8  | Crear un helper `toCsv()` común que neutralice `= + - @` y agregue BOM. En el CSV de respuestas, sacar la antigüedad exacta.                                                                            | payroll, records, chart-card, survey-results                                       |
| A9  | Cruzar todo por **id** en lugar de nombre (exitDates, exitDetails, startedOnboarding, recipients, aniversarios y links `?person=`), con migración del localStorage                                      | `people-store.ts`, `weekly-news.ts`, documents                                     |
| A10 | Limpieza: borrar código muerto y dependencias sin uso, renombrar `tanstack_start_ts` y `tanstack-start-app`, unificar los diccionarios i18n, agregar `<meta og:image>`, `robots.txt` y `sitemap`        | varios                                                                             |
| A11 | Tests nuevos: people-store (transiciones), `toCsv`, `peopleEvents`, validaciones del wizard (extraerlas a un módulo puro)                                                                               | `src/lib/*.test.ts`                                                                |

### Carril B: camino a producción

| Etapa                                  | Contenido                                                                                                                                                                                                                                                                                                                                                                                                   | Desbloquea                                          |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| **B0. Decisión de plataforma y CI**    | Elegir entre Lovable y un pipeline propio (ver §6). **Primero probar que el repo buildea y despliega fuera de Lovable.** Agregar CI con typecheck, lint, test y build. Crear entornos staging y producción.                                                                                                                                                                                                 | Todo lo demás                                       |
| **B1. Auth, tenant, DB y RBAC**        | Tablas `organizations`, `users`, `memberships`, `module_permissions`, `invitations` y `audit_log`. Sesión en cookie HttpOnly. `beforeLoad` en `/dashboard`. Middleware de TanStack Start que resuelva usuario, tenant y rol en cada server function. Aplicar la matriz de permisos de Admin. Login, registro, recuperación de contraseña y verificación por mail reales. **MFA TOTP para administradores.** | Todos los módulos                                   |
| **B2. Personas y ciclo de vida en DB** | `employees` (PII sensible cifrada), `employment_lifecycle_events` (log inmutable), `exit_details` y legajo secuencial por tenant. El `payrollModel` pasa a consultas paginadas en el servidor y el people-store a React Query sobre server functions. Seed de un tenant demo con `demo-roster`. Gestión de departamentos, países y oficinas (habilita los filtros que faltan).                              | Nómina, Onboarding, Offboarding, Legajos, Analytics |
| **B3. Archivos y pre-boarding real**   | Storage privado con URLs firmadas, validación de magic bytes, límite de tamaño y antivirus. Archivos servidos con `Content-Disposition: attachment` desde un dominio aparte. Token de pre-boarding generado en el servidor (se guarda solo el hash), con expiración, revocable y de uso limitado. Formulario de datos personales con consentimiento. Notificación a RRHH.                                   | Legajos, Documentos, Pre-boarding                   |
| **B4. Mail transaccional**             | Proveedor con dominio propio (SPF, DKIM, DMARC), outbox, webhooks de entrega y Cron Triggers. Reemplaza los links a Gmail en Plantillas, recordatorios y saludos. Migrar el formulario de contacto a DB propia más mail, sin gateway de Lovable, y agregar Turnstile y rate limit.                                                                                                                          | Invitaciones, recordatorios, automatizaciones       |
| **B5. Encuestas reales**               | Tablas `campaigns` (con snapshot de preguntas), `invitations` (hash del token y flag de respondido) y `responses`/`answers` **sin employee_id**. Ruta pública `/s/:token`. Agregación y k-anonimato en el servidor. Snapshot de resultados al cerrar. Disparadores automáticos (por ejemplo, encuesta a los 30 días del ingreso).                                                                           | Clima en Analytics, feedback anónimo                |
| **B6. Firma electrónica**              | Integrar un proveedor de firma con webhook verificado (HMAC). Solo el webhook puede marcar un documento como firmado. Archivar el PDF firmado y el certificado en el legajo. _(Validez legal en AR: validar con un abogado.)_                                                                                                                                                                               | Documentos                                          |
| **B7. Facturación**                    | Pasarela de pago (Stripe y/o Mercado Pago para LATAM) con webhooks idempotentes como fuente de verdad. Restricción de funciones por plan en el servidor. Factura electrónica (ARCA) si se cobra localmente. Tipo de cambio real con caché en KV.                                                                                                                                                            | Monetización                                        |
| **B8. Integraciones**                  | Feed ICS y después sync con Google y Microsoft Calendar. Feriados. Revocación de accesos en el offboarding (Google Workspace, M365, SCIM). Opcional: Humi con LLM y RAG sobre la guía, con tools de solo lectura que respeten RBAC.                                                                                                                                                                         | Calendario, Offboarding, Humi                       |

---

## 6. Infraestructura recomendada

### Decisión previa: ¿Lovable o pipeline propio?

Hoy Lovable buildea y publica, y el formulario usa su gateway de conectores.

- **Recomendación por defecto: pipeline propio en GitHub Actions hacia Cloudflare**, manteniendo Lovable como editor si se quiere. Da control de entornos, secretos, CI y observabilidad, y saca el lock-in del gateway.
  - Riesgo a probar primero: el build está envuelto por `@lovable.dev/vite-tanstack-config` y **nunca se buildeó ni desplegó fuera de Lovable**. Hay que probar `bun run build` más `wrangler deploy` (wrangler no está en devDependencies) antes de comprometerse.
- **Si se quedan 100 % en Lovable:** el camino probable para DB y auth es el backend que Lovable integra (Lovable Cloud o Supabase). Así se pierde algo de control sobre CI y entornos, pero se avanza más rápido.
  - **A confirmar en B0:** si un backend gestionado por Lovable se puede usar desde un deploy propio en Cloudflare, o si conviene una cuenta de Supabase propia conectada a Lovable. Esto define si la migración entre los dos caminos es gratis o no.

La recomendación de abajo sirve para los dos caminos.

### Arquitectura propuesta

| Capa                             | Recomendación                                                                                                                                                                           | Por qué                                                                                                                                                                                                    |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **App (SSR y server functions)** | **Cloudflare Workers**, como ya está pensado. Un Worker con nombre real (`huma-web`), `env.staging` y `env.production`, dominio propio.                                                 | No hay que migrar nada, corre en el edge y la latencia en LATAM es buena.                                                                                                                                  |
| **Base de datos**                | **PostgreSQL gestionado**. Recomendado: **Supabase** (Postgres, Auth, Storage y **Row Level Security** por `org_id`), en región São Paulo. Alternativa: Neon más Cloudflare Hyperdrive. | Los datos de RRHH son relacionales y multi-tenant. RLS da una segunda barrera de aislamiento entre empresas. Con una cuenta propia de Supabase, en principio sirve en los dos caminos (a confirmar en B0). |
| **Auth**                         | Supabase Auth (o Better Auth sobre la misma DB si se quiere independencia). MFA obligatorio para admins. SSO Google y Microsoft más adelante.                                           | Es B2B y los datos son sensibles.                                                                                                                                                                          |
| **Archivos**                     | Supabase Storage o **Cloudflare R2**, privados, con URLs firmadas de corta vida y un dominio aparte para servirlos.                                                                     | Legajos con DNI, recibos y certificados médicos.                                                                                                                                                           |
| **Mail**                         | Resend o Postmark con dominio propio                                                                                                                                                    | Reemplaza Gmail personal y los links `mail.google.com`.                                                                                                                                                    |
| **Jobs**                         | Cloudflare **Cron Triggers** y **Queues**                                                                                                                                               | Recordatorios, vencimientos, cierre de procesos, envíos masivos.                                                                                                                                           |
| **Caché**                        | Cloudflare KV                                                                                                                                                                           | Tipo de cambio, feature flags.                                                                                                                                                                             |

> **Cumplimiento (validar con legal):** Ley 25.326 de Protección de Datos Personales, transferencia internacional según la región de la DB, plazos de conservación de legajos y validez de la firma electrónica frente a la digital. No los doy por resueltos.

### Telemetría y logs

1. **Workers Logs:** `"observability": { "enabled": true }` en `wrangler.jsonc` y logs **estructurados en JSON** con `request_id`, `tenant_id`, `user_id` y la ruta. Nunca PII en los logs.
2. **Errores:** Sentry (`@sentry/cloudflare` en el server y `@sentry/react` en el cliente), con source maps subidos desde CI. Reemplaza `error-capture.ts`.
3. **Trazas y métricas:** OpenTelemetry hacia **Grafana Cloud** (Tempo, Loki y Prometheus), si ya usan Grafana. Si no, alcanza con Sentry más Workers Logs.
4. **Analytics de producto:** Cloudflare Web Analytics, sin cookies, para la landing. PostHog, autohosteable o en región EU, para eventos de producto en el dashboard, con banner de consentimiento.
5. **Auditoría de negocio:** tabla `audit_log` inmutable para quién vio o descargó un legajo, cambió permisos o dio una baja. Es distinta de los logs técnicos.
6. **Uptime:** chequeo externo de `/` y de un endpoint `/healthz`.

### CI/CD (GitHub Actions)

```text
PR  → bun install --frozen-lockfile → tsc --noEmit → eslint → vitest → vite build
    → deploy de preview (wrangler versions upload) → comentario con URL
main → deploy a staging → smoke tests (Playwright) → aprobación manual → producción
```

- Proteger la rama `main`: exigir que el CI pase y una revisión.
- Usar Dependabot o Renovate, respetando el `minimumReleaseAge` de bun.
- Migraciones de DB versionadas en el repo y aplicadas en el pipeline: primero staging, después producción.
- Secretos en GitHub Environments y `wrangler secret`. Agregar un `.dev.vars.example` que documente las variables.
- Borrar las ramas remotas ya mergeadas (`feat/brand-identity`, `fix/notifications-and-tests`, `fix/sections-audit`).

### Seguridad: checklist priorizado

**Antes de cargar cualquier dato real (bloqueante):**

- [ ] Auth real, guard de rutas y autorización en **cada server function**. Nunca confiar en el rol, el plan ni los permisos que vienen del cliente.
- [ ] Aislamiento por tenant: `org_id` en todas las tablas más RLS.
- [ ] PII sensible (DNI, CUIL, CBU, salud) cifrada en reposo, a nivel columna o con KMS. Backups con PITR y restauración probada.
- [ ] Headers en `src/server.ts`:
  - CSP con nonce;
  - HSTS;
  - `frame-ancestors 'none'`;
  - `X-Content-Type-Options: nosniff`;
  - `Referrer-Policy: no-referrer` en `/preboarding` y en `/s/`;
  - Permissions-Policy.
  - Self-hostear las fuentes para simplificar la CSP.
- [ ] Archivos subidos desde un dominio aparte con `Content-Disposition: attachment`, lista de MIME permitidos, magic bytes y antivirus. Hoy el blob se abre en el mismo origen.
- [ ] Tokens públicos (pre-boarding, encuestas, invitaciones): generados en el servidor con 128 bits o más, guardando solo el hash, con expiración, revocación y rate limit.
- [ ] Formularios públicos: Turnstile, rate limiting de Workers, límite de claves en `extra` y rechazo de `\r\n`.
- [ ] Logout real que invalide la sesión y limpie el storage local.

**Higiene:**

- [ ] Exportar CSV sin fórmulas y aplicar k-anonimato a los exports de encuestas y analytics.
- [ ] Usar emails de dominio propio (`soporte@`, `privacidad@`, `security@`) en lugar de `opsbyhuma@gmail.com` (está hardcodeado en varios archivos). Publicar `/.well-known/security.txt`.
- [ ] Alinear `seguridad.tsx` y `terminos.tsx` con lo que realmente existe, y hacer revisión legal.
- [ ] Acceso de soporte de HUMA como "break-glass" auditado y con caducidad, no como una cuenta Gmail.
- [ ] Sacar las dependencias sin uso (superficie de supply chain) y correr `bun audit` o Snyk en CI.
- [ ] Si se agrega un LLM a Humi: tools de solo lectura que respeten RBAC, rate limit y mitigación de prompt injection.

---

## 7. Próximos pasos sugeridos

1. **A1**: dejar el entorno corriendo y obtener la primera foto real de tsc, lint y tests.
2. **Decidir B0** (Lovable o pipeline propio) y hacer la prueba de build fuera de Lovable.
3. Ejecutar el carril A (bugs) en paralelo con el diseño del esquema de DB de B1 y B2.
