# B8. Integraciones: calendario, feriados, accesos y Humi con IA

**Objetivo:** cuatro partes independientes, cada una con su rama:

- **A.** El calendario pasa a la base, con feriados reales y un feed ICS para suscribirse desde
  Google o Outlook.
- **B.** Revocar accesos en Google Workspace o Microsoft 365 cuando alguien se va.
- **C.** Humi responde con IA usando datos reales, solo lectura y con los permisos de cada
  usuario.
- **D.** (más adelante) Sincronización bidireccional con calendarios.

**Depende de:** B4 (cron y mails) y B9 (sedes con país, permisos). La parte C también depende de
B10 (lista de subencargados y DPA), y la parte D de un dominio de marca con páginas legales
publicadas.
**Ramas:** `feat/b8a-calendar`, `feat/b8b-access`, `feat/b8c-humi-ai`.

Este bloque está lejos: cada parte arranca con su **contrato** contra el código del momento.
Datos de proveedores con link en
[`fuentes-externas.md`](./fuentes-externas.md#integraciones-b8).

## Estado actual (relevado el 2026-12-05 sobre `main`)

- **Calendario** (`src/routes/dashboard.calendar.tsx`, `src/lib/calendar-store.ts`,
  `src/lib/people-events.ts`):
  - **Eventos automáticos**, calculados en el navegador desde el roster: ingresos, salidas,
    cumpleaños, aniversarios y primer mes.
  - **Eventos propios** en `localStorage` (`huma-calendar-events`), sin separar por empresa.
  - **Link a Google Calendar** solo para eventos de empresa, con el fin mal calculado (Google
    toma el fin de un evento de día completo como exclusivo).
  - **Mails** por la ventana de Gmail, con el destinatario vacío.
  - **Feriados:** no hay.
  - **Permisos:** editar pide `calendar:edit`, pero solo en la pantalla; no se chequea `view`.
- **Accesos:** el paso de offboarding "Revocar accesos" muestra un chip "Workflow accesos" que no
  hace nada (`src/lib/sample-data.ts`).
- **Humi** (`src/lib/humi.ts`, `src/components/humi-chat.tsx`): un buscador por palabras clave,
  determinístico y en el navegador, sobre una guía de 13 secciones y 50 tareas, con conteos en
  vivo. Si no entiende, ofrece un `mailto` a `opsbyhuma@gmail.com`. Tiene 10 tests.

## Parte A. Calendario en la base, feriados y feed ICS

> **Nota (2026-12-05):** la decisión 3 (feriados) y la tarea "cron de feriados" pasan a **B17**
> (`B17-feriados-convenios.md`), que descarta Nager como fuente para Argentina y guarda los
> feriados en un catálogo curado por migración. El calendario en la base ya existe como
> `company_events` (no `calendar_events`). La parte A se queda con el feed ICS (que suma los
> feriados con el servicio de B17) y con los bugs del calendario.

**Decisiones**

1. **Eventos de empresa en la tabla `calendar_events`**, por empresa, escritos por RPC con
   `calendar:edit` y leídos con `calendar:view`. Migrar `huma-calendar-events`.
2. **Eventos automáticos calculados en el servidor** con la misma lógica de
   `people-events.ts`, que se mueve a un módulo compartido.
   - Los cumpleaños muestran día y mes, **nunca el año**.
   - Mostrar cumpleaños a todos los miembros es **decisión tuya**: por defecto, solo a quien
     tiene `calendar:view`.
3. **Feriados:** _reemplazada por B17_ (ver `B17-feriados-convenios.md`).
   - Fuente: **Nager** (`nagerholidays.com`, que cubre Argentina y 9 países más de LatAm),
     porque ArgentinaDatos solo cubre hasta 2026.
   - Se guardan por país y año en `holidays` con un cron anual (y a demanda), y se muestran
     según el país de cada sede (B9).
   - La empresa puede sumar días propios no laborables.
   - Feriados provinciales: verificar si Nager tiene subdivisiones.
4. **Feed ICS por usuario:**
   - URL privada `/ics/<token>.ics` (token de 32 bytes, en la base solo el hash), revocable
     desde "Mi cuenta".
   - Muestra lo que ese usuario puede ver **en el momento** en que el calendario consulta. El
     contenido es mínimo: nombre y tipo de evento.
   - Rate limit.
   - **Desactivado por defecto por empresa.**
   - Avisar en pantalla que Google puede tardar unas 12 h en refrescar y Outlook de 3 a 24 h.
   - Es una ruta pública: funciona en producción después de sacar Access (B10).
5. **Corregir los bugs del calendario** si B11 no los corrigió: eventos en los bordes del mes, de
   varios días y el fin exclusivo en el link de Google.

**Tareas:** contrato (alto) → migración y pgTAP (alto) en paralelo con servidor y ruta ICS (alto,
endpoint público con token) → pantalla del calendario desde el servidor y configuración del feed
(medio) → (el cron de feriados pasó a B17) → prueba de punta a punta suscribiendo el feed en Google y
Outlook de prueba (medio) → revisión de seguridad con dos enfoques, token del feed y permisos
(alto).

## Parte B. Revocación de accesos al dar de baja

**Decisiones**

1. **Se activa por empresa** y la conecta un owner o admin:
   - **Google Workspace:** el super admin del cliente autoriza la cuenta de servicio de HUMA con
     domain-wide delegation, solo para los scopes `admin.directory.user` y
     `admin.directory.user.security`. Puede tardar hasta 24 h. HUMA guarda el mail del admin a
     impersonar.
   - **Microsoft 365:** consentimiento de admin a la app multi-tenant de HUMA con
     `User.EnableDisableAccount.All`, `User.Read.All` y `User.RevokeSessions.All`. **Requiere
     publisher verification de Microsoft** (sin eso, los clientes no pueden consentir). HUMA
     guarda el id del tenant. El trámite es el mismo que necesita B21 (ingreso con Microsoft):
     se hace una vez, con **apps separadas** para el ingreso (`openid email profile`) y para
     Graph.
2. **Qué se hace:** **suspender o deshabilitar la cuenta y cerrar las sesiones. Nunca borrar
   cuentas.**
   - La cuenta se busca por el mail laboral del empleado.
   - Se ejecuta en la fecha de salida (zona horaria de la empresa) por el cron, o con "Revocar
     ahora" desde el offboarding, con confirmación y vista previa ("esto va a suspender a…").
   - Reintentos con espera; si falla, aviso a RR.HH.
   - El paso "Revocar accesos" del checklist se marca solo cuando la API confirma.
   - Auditoría de todo.
3. **Riesgo principal:** la credencial de HUMA (clave de la cuenta de servicio de Google, y
   certificado o secret de la app de Microsoft) puede suspender usuarios en **todas** las
   empresas conectadas.
   - Va solo como secret del Worker.
   - Para Microsoft, certificado en lugar de secret si se puede.
   - Para Google, evaluar Workload Identity Federation en lugar de una clave JSON (verificar).
   - Runbook de rotación.
   - Interruptor por empresa para cortar la integración.
4. **Fuera de alcance:** crear cuentas y asignar licencias al ingresar (el paso "Crear cuentas y
   accesos" del onboarding). Es otro tamaño de integración.

**Tareas:**

1. Pruebas de concepto (sí/no) con un Workspace y un tenant de prueba que creás vos (verificar
   costos de las cuentas de prueba), y el trámite de publisher verification. Esfuerzo alto.
2. Contrato. Esfuerzo alto.
3. Migración y servidor: conexiones, acciones, cola y cron. Esfuerzo alto, sin bajar.
4. Pantallas de conexión y de offboarding. Esfuerzo medio.
5. Prueba de punta a punta en los entornos de prueba. Esfuerzo medio.
6. Revisión de seguridad con dos enfoques: credenciales y alcance; permisos y auditoría.
   Esfuerzo alto.

## Parte C. Humi con IA

**Decisiones** (con datos de la skill de la API de Claude; precios en la
[página de Anthropic](https://platform.claude.com/docs/en/about-claude/pricing), referencia del
2026-11-03: verificar)

1. **Proveedor y modelo:** Claude, con `claude-opus-5-5` por defecto (USD 4 de entrada y USD 20
   de salida por millón de tokens; lectura de caché USD 0,20).
   - Alternativas más baratas: `claude-sonnet-5-5` (USD 2 / USD 10) y `claude-haiku-5-5`
     (USD 0,10 / USD 0,50).
   - **Bajar de modelo es decisión tuya**, después de medir con el set de evaluación (T de abajo).
   - Esfuerzo `low` para el chat.
2. **Arquitectura:** Messages API con herramientas (el Tool Runner del SDK de TypeScript),
   corriendo **dentro del Worker**.
   - Anthropic sugiere Managed Agents por defecto para agentes (ellos corren el loop; está en
     beta, cobra tiempo de sesión además de tokens y guarda el historial hasta borrarlo).
   - Para Humi conviene el Worker por dos razones:
     - las herramientas tienen que correr con la sesión del usuario y RLS;
     - con datos de RR.HH. conviene poder pedir retención cero, y Managed Agents no es elegible.
   - Decisión tuya.
3. **Herramientas solo de lectura**, ejecutadas con el cliente de Supabase **del usuario** (RLS
   aplica) y con el mismo chequeo de módulo que las server functions:
   - `search_help` (la guía actual);
   - `get_headcount`;
   - `list_upcoming_events`;
   - `find_person` (nombre, puesto, área; solo con `payroll:view` o `records:view`);
   - `get_onboarding_status`;
   - `get_offboarding_status`;
   - `list_pending_signatures`.

   **Ninguna devuelve datos sensibles** (documento, CUIL, banco, contactos de emergencia).
   **Ninguna escribe.**

4. **Inyección de instrucciones:** los resultados de las herramientas traen texto que cargaron
   usuarios (nombres, notas), y se tratan como datos. Mitigaciones:
   - Humi no tiene herramientas de escritura ni de red;
   - la respuesta se muestra como texto con formato mínimo, **sin imágenes ni links externos**,
     para que no se puedan filtrar datos por una URL.
5. **Costos y abuso:**
   - caché de prompts con el system prompt, la guía y las herramientas primero (verificar
     `cache_read_input_tokens`);
   - streaming;
   - rate limit por usuario;
   - cupo mensual de tokens por empresa (entitlement de B7);
   - **activación por empresa, apagada por defecto.**
6. **Rechazos del modelo:** revisar `stop_reason` antes de leer la respuesta y activar el
   fallback del servidor (`fallbacks: "default"`).
7. **Privacidad:**
   - Anthropic pasa a ser subencargado (EE.UU.): sumarlo a la lista de B10, firmar el DPA y
     pedir retención cero (verificar la elegibilidad del modelo).
   - Las conversaciones **no se guardan** por defecto; solo métricas (tokens, latencia, nombres
     de herramientas usadas).
8. **Respaldo:** el buscador determinístico actual queda para cuando la IA está apagada o la API
   falla.

**Tareas:**

1. **Set de evaluación.** Entre 50 y 100 preguntas reales en español, cada una con la
   herramienta esperada y los criterios de una buena respuesta. Hay que medirlo antes de elegir
   modelo y esfuerzo. Esfuerzo medio.
2. **Contrato.** Esfuerzo alto.
3. **Implementación.** Ruta de streaming, herramientas, chequeos de permisos, caché, cupos y
   respaldo. Esfuerzo alto.
4. **Revisión de seguridad con dos enfoques.** Uno, exposición de datos entre roles y entre
   empresas. Otro, inyección de instrucciones y filtración por la respuesta. Esfuerzo alto, sin
   bajar.

## Parte D. Sincronización con calendarios (más adelante)

Crear eventos en el Google Calendar o el Outlook de cada persona (entrevistas de B12, reuniones
de onboarding):

- **Google:** verificación de la app por usar scopes sensibles (unos 3 a 5 días hábiles, video
  demo, política de privacidad en un dominio verificado). Sin verificar, la app tiene un tope de
  100 usuarios.
- **Microsoft:** publisher verification.

Requiere el dominio de marca y las páginas legales publicadas (B10). Se planifica cuando haya un
pedido concreto de un piloto.

## Decisiones tuyas

| Decisión                                                                           | Para    |
| ---------------------------------------------------------------------------------- | ------- |
| ¿Cumpleaños visibles para todos los miembros?                                      | Parte A |
| ¿Feed ICS habilitado por defecto?                                                  | Parte A |
| Ofrecer revocación de accesos (Google y Microsoft) y hacer el trámite de Microsoft | Parte B |
| IA en Humi: sí o no, modelo, arquitectura (Worker o Managed Agents)                | Parte C |
| Sincronización de calendarios: cuándo                                              | Parte D |
