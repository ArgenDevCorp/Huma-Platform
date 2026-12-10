# B10. Seguridad, operación y lanzamiento

**Objetivo:** dejar todo listo para el primer cliente real: MFA, cifrado de datos sensibles,
headers, límites de intentos, observabilidad, backups probados, antivirus, el proyecto de
producción, la salida de Cloudflare Access y el paquete legal. Al terminar, lo que prometen los
textos de seguridad y privacidad es verdad.

**Depende de:** B4 (mail propio). En la parte A, A1, A2 y A5 pueden ir **en paralelo con B4**;
A3 y A4 arrancan cuando B4 T3 y T7 estén en `main`. La parte D va justo antes del primer
cliente.
**Ramas:** una por parte (`feat/b10a-hardening`, `feat/b10b-encryption`, `feat/b10c-ops`), y la
D se hace con pasos tuyos y del coordinador.

Datos de proveedores con link en [`fuentes-externas.md`](./fuentes-externas.md).

## Estado actual (relevado el 2026-12-05)

- **Headers:** no hay CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy` ni protección
  contra framing. Los middlewares globales de `src/start.ts` son CSRF, `no-store` y página de
  error (B3 suma el límite de subida).
- **Login:** depende de los límites propios de Supabase Auth. HUMA traduce el 429 a
  `rate_limited` (`src/server/auth/actions.ts`), pero no tiene un límite propio ni captcha.
- **MFA:** no hay. TOTP está desactivado en `supabase/config.jsonc` y no hay pantalla.
- **Datos sensibles** (`employee_sensitive`: tipo y número de documento, CUIL, CUIT, banco, CBU,
  alias, contactos de emergencia): los protege RLS, se leen y escriben solo con `records:edit` y
  cada lectura queda auditada, pero **no están cifrados**. Hay una constraint única por
  `(organización, tipo, número de documento)`.
- **Errores:** `src/lib/error-capture.ts` guarda el último error en una variable global (B11 T5).
  No hay Sentry ni monitoreo externo.
- **Producción:** el Worker `huma-web` responde en `huma.sekai.com.ar` detrás de Access, pero
  **no existe el proyecto de Supabase de producción**. El environment `production` de GitHub no
  tiene los secrets de Supabase (el deploy avisa y los saltea), así que hoy el login de
  producción no funciona.
- **Backups:** dependen del plan de Supabase de cada proyecto. Los archivos de Storage **no**
  entran en los backups de Supabase.
- **Antivirus:** B3 dejó la interfaz (`noopScanner`) y todos los archivos quedan `not_scanned`.
- **Textos legales** (`src/locales/es/legal.ts`, fechados el 30/10/2026): prometen backups
  periódicos, acceso del equipo de HUMA solo con usuario identificado y para soporte, separación
  de datos por empresa, encuestas ocultas en grupos de menos de 5, exportación al terminar y
  borrado en 90 días, y proveedores "con protección adecuada" fuera de Argentina. Por tu pedido
  no se corrigieron todavía: **este bloque es el momento**, con tu abogado.
- **Contactos:** soporte y legales apuntan a `opsbyhuma@gmail.com`.

## Parte A. Endurecimiento de la app (en parte en paralelo con B4)

### Decisiones

1. **Headers en un middleware global** para todas las respuestas HTML:
   - CSP con nonce por request;
   - `Strict-Transport-Security: max-age=31536000` (sin `preload` hasta estar seguros);
   - `X-Content-Type-Options: nosniff`;
   - `Referrer-Policy: strict-origin-when-cross-origin`, y `no-referrer` en las páginas
     con token (`/preboarding/*`, `/s/*`, `/auth/*`);
   - `Permissions-Policy` sin cámara, micrófono ni geolocalización;
   - `frame-ancestors 'none'` en CSP y `X-Frame-Options: DENY`;
   - `Cross-Origin-Opener-Policy: same-origin`.

   La CSP arranca en modo `Report-Only` dos semanas en staging y después se aplica.

2. **Límites propios** en login, "olvidé mi contraseña", aceptar invitación y todos los
   endpoints públicos:
   - un contador estricto en la base (`private.rate_limit_hit`) por IP y por hash del mail;
   - Turnstile a partir del tercer intento fallido (y siempre en reset y contacto);
   - el binding de rate limiting de Cloudflare, que es aproximado, solo como primera barrera
     contra ráfagas.
3. **MFA TOTP obligatorio para owner y admin**, opcional para el resto. Se aplica en tres
   capas:
   - **pantalla:** alta del factor con QR y verificación en el login;
   - **servidor:** `authMiddleware` rechaza a un owner o admin con `aal1` salvo en las
     funciones de MFA;
   - **base:** `private.can_access` exige `aal2` cuando el rol es owner o admin.

   Hay una gracia de 7 días por empresa (`organizations.mfa_enforced_at`).
   **B21 (passkeys y SSO) extiende este MFA:** passkeys y el ingreso con Google o Microsoft no
   cuentan como segundo factor (owner y admin siguen con TOTP), y B21 redefine
   `set_mfa_enforcement`, `has_role`, `can_access` y `can_view_people` para sumar la compuerta
   de SSO por empresa.
   **Dispositivo perdido:** procedimiento de soporte con verificación de identidad,
   `auth.admin.mfa.deleteFactor` y auditoría.

4. **Cadena de suministro:**
   - Dependabot (alertas y actualizaciones; gratis);
   - `gitleaks` en el CI, porque el secret scanning de GitHub en repos privados es pago
     (verificar);
   - el CI ya instala con `--frozen-lockfile`.

### Tareas

Orden y choques de archivos:

- A1 → A2.
- A5 en cualquier momento, pero no a la vez que otra tarea que toque `ci.yml` (B11 T10).
- A3 arranca cuando B4 T3 y T7 estén en `main`: reusa los helpers de seguridad de T7 y toca
  archivos de login que T3 también toca.
- A4 va después de A3 (comparten `auth.functions.ts` y `login.tsx`).

#### A1. Prueba de concepto de CSP con nonce (sí/no) — esfuerzo alto

1. Verificar que la versión instalada de TanStack incluye `ssr.nonce` y el nonce en
   `headers()`.
2. Generar el nonce por request y pasarlo al router.
3. Comprobar que todos los scripts y estilos de SSR lo llevan y que la app hidrata sin
   violaciones.

El resultado va en el PR de A2. El código de prueba no queda en `main`.

#### A2. Middleware de headers — después de A1, esfuerzo alto

**Archivos exclusivos:** `src/security-headers.ts` (nuevo) y su test, `src/start.ts` (solo
registrar el middleware), `src/router.tsx` (solo pasar el nonce).

- El test verifica cada header en una respuesta HTML y en una de server function.
- La CSP arranca en `Report-Only`.

#### A3. Límites y Turnstile — cuando B4 T3 y T7 estén en `main`, esfuerzo alto

**Archivos exclusivos:**

- `src/server/auth/actions.ts` y `src/lib/auth.functions.ts` (login, reset y aceptar
  invitación);
- `src/routes/login.tsx`, `src/routes/forgot-password.tsx` y `src/routes/auth.accept-invite.tsx`;
- `src/server/security/**`: los helpers de B4 T7, que se pueden extender;
- `src/locales/{es,en}/auth.ts`;
- `supabase/tests/database/<nn>_auth_limits.test.sql`.

Implementar:

- los límites de la decisión 2;
- mensajes iguales para "no existe" y "contraseña incorrecta";
- pgTAP para los contadores.

Los contadores usan la RPC `consume_rate_limit` de B4 T1. Si no alcanza, la migración nueva
también es de esta tarea.

#### A4. MFA — después de A3, esfuerzo alto (no bajar)

**Archivos exclusivos:**

- `supabase/migrations/<timestamp>_mfa.sql`: `private.can_access` con `aal2` para owner y
  admin, y `organizations.mfa_enforced_at`;
- `supabase/tests/database/<nn>_mfa.test.sql`: pgTAP con JWT `aal1` y `aal2`;
- `supabase/config.jsonc` (solo el bloque `mfa.totp`);
- `src/server/auth/mfa.ts` (nuevo) y `authMiddleware` en `src/lib/auth.functions.ts`;
- `src/routes/login.tsx` (el paso del desafío);
- `src/routes/dashboard.account.tsx` (nuevo, "Mi cuenta", con el alta del factor; B8 suma ahí
  el feed ICS) y `src/routeTree.gen.ts` regenerado;
- `src/components/dashboard-shell.tsx` (solo el link a "Mi cuenta" en el menú de usuario);
- `src/locales/{es,en}/auth.ts`;
- `docs/RUNBOOKS.md` (nuevo, con el procedimiento de recuperación).

Probarlo en staging con tu cuenta, que es owner, antes de activar la exigencia. Ojo: el
comentario de `config.jsonc` dice que MFA es del plan Pro de Supabase. Para TOTP la
documentación actual dice que es gratis (ver `fuentes-externas.md`): verificarlo en el panel de
staging.

#### A5. Cadena de suministro — esfuerzo bajo

**Archivos exclusivos:** `.github/dependabot.yml` (nuevo) y `.github/workflows/ci.yml` (solo el
job de `gitleaks`).

Revisar también `bun audit` (verificar si la versión instalada lo trae).

## Parte B. Datos sensibles

### Decisiones

1. **Cifrado a nivel de aplicación, en el Worker** (AES-256-GCM), de `document_number`, `cuil`,
   `tax_id`, `bank_account`, `bank_alias`, `emergency_contacts` y de los datos sensibles que
   guarde el preboarding.
   - **Jerarquía de claves:** una clave maestra (KEK) envuelve una clave de datos (DEK) por
     empresa, guardada envuelta en `org_keys`.
   - **Cada valor cifrado** lleva la versión de la clave.
   - **La validación de formato** (dígito verificador del CUIL, largo del CBU) pasa a zod antes
     de cifrar. Las checks de la base pasan a validar el formato del texto cifrado.
2. **Índice ciego para el documento:** `document_hmac = HMAC-SHA256(clave de índice, documento
normalizado)`. Reemplaza la constraint única actual y permite buscar por documento.
3. **Dónde vive la clave maestra** (decisión tuya):
   - **(a) Secret del Worker.** Sin costo; la rotación es re-envolver las DEK.
   - **(b) KMS externo** (AWS o GCP). Agrega auditoría de uso y la posibilidad de revocar.
     Precio a verificar.

   **Recomendación:** (a) para el piloto, con el diseño listo para pasar a (b) sin tocar los
   datos (solo se re-envuelven las DEK).

4. **Hacerlo antes del primer cliente.** Hoy solo hay datos de demo: migrar después cuesta
   mucho más.
5. **Fin de contrato:** la promesa de "exportar al terminar y borrar en 90 días" se cumple con
   dos scripts:
   - `admin:export-org`: ZIP con CSVs y archivos;
   - `admin:delete-org`: con `--dry-run`, doble confirmación y un registro del borrado que
     queda fuera de la organización borrada.
6. **Acceso de soporte:** el texto legal dice que el equipo de HUMA entra solo con usuario
   identificado. La forma más simple de cumplirlo sin código nuevo: el owner del cliente invita
   a una cuenta de HUMA con un rol y la revoca al terminar. Un acceso con vencimiento automático
   queda como mejora.

### Tareas

| Tarea                                                                                                                                                                                                              | Esfuerzo        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------- |
| **B1. Contrato** (`docs/B10-ENCRYPTION.md`): campos, formato del texto cifrado, jerarquía y rotación de claves, cambios en las RPCs de B2 y B3, índice ciego, migración de los datos de demo.                      | alto            |
| **B2. Implementación:** `src/server/crypto/` (cifrar, descifrar, envolver, HMAC, con vectores de prueba fijos), cambios en las RPCs y servicios de datos sensibles, `org_keys` con RLS sin `select` para usuarios. | alto (no bajar) |
| **B3. Migración de datos existentes** (script idempotente) y verificación: ningún valor en claro en la base (consulta de control), búsquedas y unicidad por documento funcionando.                                 | alto            |
| **B4. Exportar y borrar una empresa:** los dos scripts, con tests en un stack privado y un ensayo en staging sobre una empresa de prueba.                                                                          | alto            |

## Parte C. Operación

### Decisiones

1. **Errores:**
   - prueba de concepto de Sentry con `@sentry/cloudflare` a mano, porque la guía oficial no
     cubre Nitro;
   - sin datos personales: `sendDefaultPii: false` y un filtro que borra cuerpos, cookies y
     parámetros;
   - si no anda o preferís no sumar un subencargado: Workers Logs + Logpush (Workers Paid) y
     una tabla propia de errores.

   Requiere B11 T5 (errores por request).

2. **Salud y monitoreo:** ruta `/healthz`, que prueba la base y no devuelve detalles, y un
   monitor externo gratuito que la llama cada minuto y te avisa por mail. El servicio a usar es
   decisión tuya (verificar su plan gratis).
3. **Backups:**
   - Supabase **Pro + PITR de 7 días** (unos USD 100/mes) antes del primer cliente;
   - ensayo de restauración cada trimestre, en un proyecto nuevo y con tiempos medidos;
   - **copia diaria de los archivos de Storage a R2** con bucket lock de 30 días, que es un job
     propio por cron con la API S3 de Supabase.

   El plazo de las copias tiene que ser menor que el plazo de borrado que promete el texto
   legal.

4. **Antivirus** (decisión 2026-12: no se activa hasta el primer cliente; después, un Cloudflare
   Container que duerme solo, unos USD 6 por mes; estimación en `PENDIENTES-USUARIO.md`, B10 C3):
   - primero una prueba de concepto de ClamAV en un contenedor (Cloudflare Containers si el plan
     lo permite, o una VM chica), detrás de un endpoint interno autenticado;
   - después de subir, el archivo queda `pending_scan`, y nadie puede descargarlo hasta que
     quede `clean`;
   - nunca usar servicios que compartan los archivos con terceros (por ejemplo, la API pública
     de VirusTotal).
5. **Runbooks** en `docs/RUNBOOKS.md`: incidente de seguridad (quién decide, cómo avisar a los
   clientes), restauración, rotación de claves y secrets, recuperación de MFA, acceso de
   soporte y baja de un cliente.

### Tareas

| Tarea                                                                                                                                  | Esfuerzo |
| -------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| **C1. Prueba de concepto de Sentry (sí/no)** en staging, con un error forzado que llega sin datos personales; si no, la alternativa.   | medio    |
| **C2. `/healthz` y monitor externo** (el monitor lo creás vos).                                                                        | bajo     |
| **C3. Prueba de concepto de antivirus (sí/no)** y su implementación en la capa de B3, con estado `pending_scan` y bloqueo de descarga. | alto     |
| **C4. Copia de Storage a R2** con bucket lock, por cron (B4), con verificación de conteos y un ensayo de recuperación de un archivo.   | alto     |
| **C5. Runbooks** y ensayo de restauración en staging (medir tiempos).                                                                  | medio    |

## Parte D. Lanzamiento (pasos tuyos y del coordinador)

Orden sugerido, cuando A, B y C estén mergeadas:

1. **Proyecto de Supabase de producción** (São Paulo, plan Pro, PITR). Cargar sus secrets en el
   environment `production` de GitHub: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`,
   `SUPABASE_SECRET_KEY`, `SUPABASE_DB_URL` y `SUPABASE_PROJECT_REF`, más los de B4 y B10. Los
   cargás vos.
2. **Configuración de Auth en producción:** SMTP propio, `site_url`, redirects, plantillas en
   español, TOTP habilitado.
3. **Primer deploy real:** `workflow_dispatch` con `target=production` (aplica las migraciones).
   Después, `admin:bootstrap --remote` para la organización HUMA con vos como owner, y la prueba
   de humo completa.
4. **Paquete legal con tu abogado** (no es tarea de agentes):
   - textos de privacidad, términos y seguridad;
   - **DPA** para clientes;
   - **lista de subencargados**: Cloudflare, Supabase (AWS São Paulo), el proveedor de mail, y
     Sentry, Mercado Pago o el proveedor de IA si se usan;
   - transferencias internacionales (Brasil y EE.UU.);
   - si hace falta inscribir bases ante la AAIP;
   - aviso de incidentes.

   El agente puede preparar borradores de la lista de subencargados y un esqueleto del DPA para
   que los revise tu abogado. Los bloques B14 a B21 suman temas a estos textos (portal del
   colaborador, recibos, PDFs con DNI y CUIL, pulsos identificados, ingreso con Google,
   Microsoft y passkeys): cada plan los lista en "Decisiones tuyas".

5. **Casillas del dominio propio** para soporte, ventas, legales y seguridad, y
   `/.well-known/security.txt` (RFC 9116) con el contacto de seguridad y su vencimiento.
6. **Revisión de seguridad completa antes de abrir** (dos agentes, esfuerzo alto): la app
   entera vista desde afuera, sin Access. Opcional y recomendable: un pentest externo antes del
   primer cliente, o como mínimo antes del portal público del ATS (B12).
7. **Sacar Cloudflare Access de producción** (dejarlo en staging, con bypass solo para la ruta
   de webhooks). No sirve sacarlo por partes: la app pública necesita `/`, `/auth/*`,
   `/preboarding/*`, `/s/*`, `/api/webhooks/*` y `/_serverFn/*`, y este último lo usan todas
   las server functions. La app ya tiene su propia autenticación. Hacerlo recién cuando los
   pasos 1 a 6 estén completos. Los bloques posteriores suman rutas públicas a esta lista y a
   los headers `no-referrer` de las páginas con token: `/sign/*` (B6), `/k/*` (B13 B),
   `/portal/*` y `/r/*` (B14; la aceptación del portal va bajo `/auth/*`), `/p/*` (B20),
   `/auth/callback` (B21, bajo `/auth/*`) y `/ics/*` (B8). Mientras siga Access, esas páginas
   solo se prueban con casillas autorizadas.

## Compliance: qué van a pedir los clientes y cuándo

Rescatado del PR #3 (evaluación de infraestructura del 2026-12-04). Lo marcado con (verificar)
hay que confirmarlo contra el proveedor o la norma vigente.

| Etapa                                    | Qué piden                                                        | Qué hacemos                                                                                     |
| ---------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Primeros clientes PyME (AR)              | Que los datos estén seguros; a veces un cuestionario corto       | DPA, lista pública de subencargados, políticas escritas, `security.txt`, MFA, backups probados  |
| Empresas medianas y grandes (AR/LatAm)   | Cuestionario (CAIQ o SIG Lite), pentest reciente, SSO, audit log | Pentest externo antes del ATS público (B12) y un cuestionario precompletado                     |
| Multinacionales o con casa matriz afuera | **SOC 2 Type II** (EE.UU.) o **ISO 27001** (Europa/LatAm)        | Recién cuando un deal lo exija: plataforma tipo Vanta o Drata + auditor; 6–12 meses (verificar) |

- **SLA:** ni Supabase Pro/Team ni Workers dan SLA fuera de Enterprise. A los clientes se les
  ofrece un SLO, o un SLA modesto con créditos acotados asumiendo el riesgo.
- **Residencia de datos:** la base queda en Brasil y los logs pueden salir de la región; se
  cubre por contrato (DPA y cláusulas de transferencia de la AAIP, verificar la resolución
  vigente).
- **Brasil:** si hay clientes allá, la **LGPD** exige notificar brechas en pocos días hábiles
  (verificar plazo).
- **GDPR / AI Act:** solo si hay empleados, candidatos o clientes en la UE.
- **Base de los proveedores:** Cloudflare y Supabase tienen SOC 2 Type II (el reporte de
  Supabase se pide desde el plan Team, verificar). No declarar ISO 27001 de Supabase sin
  confirmarla.

## Costos mensuales estimados al lanzar

| Concepto                            | Costo                                     |
| ----------------------------------- | ----------------------------------------- |
| Supabase Pro (incluye 1 Micro)      | desde USD 25                              |
| PITR 7 días                         | unos USD 100                              |
| Workers Paid                        | verificar (necesario para cron y Logpush) |
| Mail (Resend)                       | USD 0 hasta 3.000 mails; USD 20 hasta 50k |
| R2 (copia de archivos)              | centavos al principio (10 GB gratis)      |
| Turnstile, Dependabot, gitleaks     | USD 0                                     |
| Sentry                              | USD 0 en el plan gratis (5k errores)      |
| KMS externo (si elegís la opción b) | verificar                                 |
| Pentest externo (una vez)           | cotizar                                   |

El proyecto de staging puede quedar en Free mientras no tenga datos reales.

## Decisiones tuyas

| Decisión                                                      | Para                    |
| ------------------------------------------------------------- | ----------------------- |
| Supabase Pro + PITR en producción                             | Parte D                 |
| Dónde vive la clave maestra (secret del Worker o KMS externo) | B1                      |
| Sentry sí o no                                                | C1                      |
| Servicio de monitoreo externo                                 | C2                      |
| Textos legales, DPA, subencargados, AAIP (con tu abogado)     | Parte D                 |
| Pentest externo: cuándo y con quién                           | Antes de abrir o de B12 |
| Plazo de gracia de MFA para empresas existentes               | A4 (por defecto 7 días) |
