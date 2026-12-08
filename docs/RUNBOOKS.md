# Runbooks de operación

Procedimientos para el equipo de HUMA. Cada uno dice cuándo se usa, quién lo puede hacer y qué
queda registrado.

## MFA: dispositivo perdido (B10 A4)

**Cuándo:** un usuario (típicamente owner o admin, para quienes MFA es obligatorio) perdió el
teléfono o borró la app de autenticación y no puede completar el segundo paso del login.

**Quién:** solo una persona del equipo de HUMA con acceso al panel de Supabase del entorno
(staging o producción). Nunca a pedido de un tercero por mail o chat sin verificar identidad.

### 1. Verificar la identidad

No alcanza con que escriban desde el mail de la cuenta (puede estar comprometido). Hacer **dos**
de estas:

- videollamada con la persona, con documento a la vista, comparando con el nombre del legajo;
- confirmación por otro owner o admin de la misma empresa (por un canal distinto del pedido);
- llamada al teléfono que figura en el contrato o en el legajo de la empresa (no al que viene en
  el pedido).

Si la persona es el **único owner** de la empresa, exigir siempre la videollamada con documento.
Ante cualquier duda, no seguir.

### 2. Borrar el factor

Opción A, panel: Supabase → Authentication → Users → buscar el mail → sección "MFA factors" →
borrar el factor TOTP.

Opción B, script (con el `.env` de staging/producción **fuera del repo**):

```ts
// bun -e, con SUPABASE_URL y SUPABASE_SECRET_KEY del entorno en la shell
import { createClient } from "@supabase/supabase-js";
const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { persistSession: false },
});
const { data } = await admin.auth.admin.mfa.listFactors({ userId: "<user-id>" });
for (const f of data?.factors ?? []) {
  await admin.auth.admin.mfa.deleteFactor({ userId: "<user-id>", id: f.id });
}
```

### 3. Cerrar sus sesiones

Supabase → Authentication → Users → el usuario → "Sign out user" (o
`admin.auth.admin.signOut(<access token>, "global")` si se tiene uno). Así una sesión robada no
sigue viva.

### 4. Registrar en la auditoría

En el SQL editor del entorno (corre como `postgres`, que la función trata como confiable):

```sql
select private.write_audit(
  '<organization-id>',
  'mfa.factor_reset_by_support',
  'user', '<user-id>',
  jsonb_build_object('ticket', '<id del pedido>', 'verified_by', '<quién verificó>',
                     'method', '<videollamada / otro owner / teléfono>'),
  null,
  null
);
```

Una fila por empresa en la que el usuario sea owner o admin.

### 5. Qué pasa después

En el próximo login la persona entra con su contraseña y, si la empresa exige MFA para su rol,
la pantalla de login le pide configurar un factor nuevo antes de dejarla pasar. Avisarle por el
mismo canal verificado.

## MFA: activar la exigencia en una empresa

1. El owner activa su propio factor en **Mi cuenta** (menú superior).
2. En la misma pantalla, "Exigir" deja guardada la fecha `now() + 7 días`
   (`organizations.mfa_enforced_at`). Durante esos 7 días owners y admins ven el aviso y pueden
   activar su factor; después, sin factor no pueden usar la app (la pantalla de login les pide
   configurarlo) y la base les niega los permisos de owner/admin.
3. "Dejar de exigir" lo apaga (solo el owner, desde una sesión verificada con MFA). Los dos
   cambios quedan en `audit_log` (`mfa.enforcement_enabled` / `mfa.enforcement_disabled`).

## Ingreso y SSO (B21)

**Quién:** solo el equipo de HUMA, con la clave secreta del entorno. Antes de actuar, verificá la identidad por fuera de HUMA (llamada al número del contrato o mail desde el dominio de la empresa). Todo lo que hace `admin:auth-support` queda en `audit_log` sin empresa, solo con ids y cantidades.

Uso común: `bun run admin:auth-support -- --email <mail> <acción> [--remote --env-file <archivo>]`. Imprime `target:` y pide volver a escribir el mail antes de escribir.

### Passkey perdida o comprometida

1. `--list-identities` para ver cuántas passkeys tiene.
2. `--delete-passkeys`: borra todas. La persona entra con contraseña o con el proveedor y registra una nueva.
3. Si sospechás que la usaron: seguí también con "Incidente: cerrar todas las sesiones".

### Persona sin acceso por SSO (el IdP está caído)

El owner nunca queda afuera: está exento y entra con contraseña y TOTP. Le pedimos que, en Administración → Ingreso corporativo, toque "Dejar de exigir". La base devuelve el acceso en el acto. Cuando el IdP vuelve, lo exige de nuevo con "Exigir ahora".

### Owner sin acceso con SSO exigido (perdió contraseña y TOTP)

1. Verificá la identidad por fuera de HUMA (dos canales).
2. Si perdió el TOTP, seguí "MFA: dispositivo perdido".
3. Si además hay que apagar la exigencia, en el SQL editor del entorno (con la clave secreta):
   `update public.organizations set sso_required_at = null where id = '<org>';`
   Registrá a mano en `audit_log` (`action = 'sso.enforcement_disabled'`, metadata con `source: 'support'` y el ticket).

### TOTP desconocido después de vincular Google o Microsoft (decisión 21 bis)

Vincular una cuenta nueva desde el login borra contraseña y passkeys, pero no el TOTP. Si la persona no reconoce el factor: verificá la identidad y borrá el factor como en "MFA: dispositivo perdido" (`auth.admin.mfa.deleteFactor`). Después cerrá sus sesiones.

### Reiniciar el vínculo SSO de una persona

Lo hace el owner en Administración → Ingreso corporativo → Estado del equipo → "Desvincular" (RPC `reset_sso_identity`, audita). Sirve cuando cambió de cuenta en el IdP: el próximo ingreso la vincula de nuevo.

### Incidente: cerrar todas las sesiones de un usuario

`--revoke-sessions` borra todas sus filas de `auth.sessions` (RPC `auth_support_revoke_sessions`) y sus pruebas SSO. El refresh deja de funcionar y Supabase Auth rechaza el token (`session_not_found`). En la Data API, los datos de la empresa y del portal se cortan en el próximo request, porque los helpers de acceso (`is_member`, `has_role`, `can_access`, `can_view_people`, `shares_org`, `current_employee`, las RPC de sesiones propias) exigen que la sesión del JWT exista (`private.session_alive`). Lo que solo se filtra por `auth.uid()` (las filas propias de `profiles`, `employee_accounts`, `org_notification_states` y las suscripciones propias de resúmenes) sigue legible con el access token robado hasta que vence (`jwt_expiry`, 1 hora).

Las IP de las filas de auditoría que escriben RPC llamadas con el token del usuario (`revoke_my_session` y las RPC de SSO del owner, `p_ip`) las informa quien llama: el Worker pasa la IP del request, pero alguien que llame la Data API directo puede poner cualquier valor. Para un incidente, tomá esas IP como declaradas, no como prueba.

### Rotación de secrets de Google y Microsoft

- **Google:** generá un client secret nuevo en Google Cloud, cargalo en Supabase (Auth → Providers → Google) y recién después borrá el viejo.
- **Microsoft Entra:** el secret vence. Agendá una alerta un mes antes del vencimiento, creá uno nuevo en el App registration, cargalo en Supabase (Azure) y borrá el viejo.

### Apagar un método en caliente

1. **Primero en el panel de Supabase:** desactivar el proveedor, las passkeys o el email OTP. Eso cierra el endpoint.
2. **Después** sacarlo de `AUTH_METHODS` en el Worker, para esconder el botón. Sacarlo solo de la variable no alcanza (decisión 3).

### Alta de SAML (v2, T12)

Todavía no está implementado: solo existe el diseño en `docs/plan/B21-passkeys-sso.md` (parte D). Cuando se haga, el alta será en Supabase (SAML SSO, plan Pro) más una conexión `saml` en `org_sso_connections`.

## Incidente de seguridad (B10 C5)

**Cuándo:** sospecha o confirmación de acceso no autorizado a datos de clientes, filtración de
un secret, cuenta de owner/admin comprometida, archivo malicioso distribuido, o un aviso externo
(investigador, proveedor, cliente).

**Quién decide:** el responsable de seguridad de HUMA (hoy, el dueño del proyecto). Si no
responde en 1 hora, quien detectó el incidente aplica la contención (paso 2) sin esperar. Las
decisiones de aviso a clientes y a la autoridad las toma el dueño, con el abogado.

1. **Abrir el registro** (documento privado, no un chat): hora de detección, quién avisó, qué
   se vio. Anotar cada acción con hora. No borrar logs ni filas de `audit_log`.
2. **Contener** (lo que aplique, en este orden):
   - secret filtrado: rotarlo ya (ver "Rotación de claves y secrets");
   - cuenta comprometida: Supabase → Authentication → Users → "Sign out user" y bloquear (ban)
     el usuario; si es owner, avisar a otro owner de la empresa;
   - abuso en curso desde la app pública: volver a activar Cloudflare Access en producción
     (Zero Trust → Access → Applications) o una regla WAF que bloquee la IP o la ruta;
   - archivo malicioso: dejarlo no descargable (estado de escaneo, B10 C3) y borrarlo desde la
     app.
3. **Evaluar el alcance:** `audit_log` filtrado por organización y rango de horas, logs del
   Worker (Workers Logs), logs de Auth y de la API en el panel de Supabase. Determinar qué
   empresas, qué personas y qué tipo de datos. Los campos cifrados de B10 B no son legibles sin
   la `DATA_MASTER_KEY`: anotar si la clave pudo quedar expuesta (si sí, rotarla).
4. **Avisar a los clientes afectados** dentro de las 72 h desde la confirmación (o el plazo del
   DPA firmado, si es menor): mail al owner de cada empresa afectada desde la casilla de
   seguridad, con qué pasó, qué datos, desde cuándo, qué hicimos y qué tienen que hacer ellos.
   Texto revisado por el abogado. Nunca mencionar datos de otras empresas.
5. **Autoridad:** el abogado decide si corresponde notificar a la AAIP (Ley 25.326) u otra
   autoridad según el país del cliente.
6. **Cerrar:** causa raíz, cambio que la evita, test o alerta nueva, y nota final en el
   registro. Corregir este runbook si algo no funcionó.

## Restauración de la base (B10 C5)

**Cuándo:** pérdida o corrupción de datos (borrado por error, migración mala) o ensayo
trimestral. **Quién:** el dueño del proyecto o alguien con acceso al panel de Supabase del
entorno. Los archivos de Storage **no** están en los backups de la base: se recuperan desde la
copia en R2 (`bun run admin:backup-files -- --restore ...`, ver `docs/plan/PENDIENTES-USUARIO.md`,
B10 C4).

### Opción A: PITR (producción con plan Pro + PITR)

1. Decidir el instante exacto anterior al daño (UTC), con `audit_log` y los logs.
2. Preferido: restaurar **a un proyecto nuevo** (Dashboard → Database → Backups → Restore to a
   new project), validar ahí y recién después decidir si se apunta la app al proyecto nuevo o
   se copian a mano solo las filas perdidas. Restaurar sobre el mismo proyecto pisa todo lo
   escrito después de ese instante.
3. Si se cambia de proyecto: cargar en el environment de GitHub y en el Worker los secrets
   nuevos (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`,
   `SUPABASE_DB_URL`, `SUPABASE_PROJECT_REF`), reconfigurar Auth (SMTP, `site_url`, redirects,
   plantillas, TOTP), recrear las claves S3 de la copia de archivos y desplegar. **Los secrets
   de la app no cambian** (`DATA_MASTER_KEY[_ID]`, `LINK_SIGNING_SECRET`, etc.): sin la misma
   `DATA_MASTER_KEY` los datos cifrados quedan ilegibles.

### Opción B: desde un dump lógico (sin PITR, o para mover a otro proyecto)

Ensayado en local (ver "Ensayo" abajo). Con la URL de conexión del proyecto **origen** en una
variable de la shell (nunca en el repo):

```bash
supabase db dump --db-url "$SRC_DB_URL" --role-only -f roles.sql
supabase db dump --db-url "$SRC_DB_URL" -f schema.sql
supabase db dump --db-url "$SRC_DB_URL" --data-only --use-copy -f data.sql
# la historia de migraciones no viaja en el dump:
psql "$SRC_DB_URL" -c "\copy supabase_migrations.schema_migrations to 'migrations.csv' csv"
```

Sobre el proyecto **destino** vacío (recién creado, sin migraciones aplicadas):

```bash
psql "$DST_DB_URL" --single-transaction -v ON_ERROR_STOP=1 \
  -f roles.sql -f schema.sql -c 'SET session_replication_role = replica' -f data.sql
```

- Hace falta un rol con permisos sobre `storage.*`: en local, `supabase_admin`; con `postgres`
  falla con `permission denied for table buckets_vectors`. En un proyecto hospedado, si aparece
  el mismo error, restaurar `data.sql` sin los `COPY "storage"...` (los objetos se recuperan de
  R2 igual) y recrear el bucket `org-files` por migración.
- Después: `supabase migration repair --status applied <versión>` por cada migración (o cargar
  `migrations.csv`), para que el próximo `supabase db push` del deploy no intente
  re-aplicarlas.
- Controles: conteo de filas por tabla igual en origen y destino; mismas políticas
  (`pg_policies`) y mismas tablas con RLS forzado; la API con la clave publicable y sin sesión
  devuelve `[]`; login de un owner de prueba y apertura de un legajo con datos sensibles (eso
  prueba que la `DATA_MASTER_KEY` es la correcta).
- Los dumps tienen datos personales: generarlos en una máquina de confianza, fuera del repo, y
  borrarlos al terminar.

### Ensayo (cada trimestre, con tiempos medidos)

| Fecha      | Dónde                                         | Datos                                       | Dump (3 archivos) | Restauración | Resultado                                  |
| ---------- | --------------------------------------------- | ------------------------------------------- | ----------------- | ------------ | ------------------------------------------ |
| 2026-12-05 | Local: stack privado → otro stack vacío (CLI) | 1 empresa demo, 329 legajos, ~0,6 MB de SQL | ~10 s             | ~1,2 s       | 72 tablas con conteos idénticos; RLS 32/32 |

Hallazgos del ensayo local: hace falta `supabase_admin` (o equivalente) para las tablas de
`storage`, y la historia de migraciones no viaja en el dump. **Pendiente:** el ensayo sobre un
proyecto hospedado (staging → proyecto nuevo, o PITR en producción) no se hizo; lo hace el
dueño del proyecto y suma una fila a esta tabla (ver `docs/plan/PENDIENTES-USUARIO.md`).

## Rotación de claves y secrets (B10 C5)

**Cuándo:** anual para las claves de cifrado, de inmediato si se sospecha filtración, y cuando
se va alguien con acceso. Cada rotación se anota en el registro de operaciones (fecha, quién,
qué secret, motivo). Nunca pegar un secret en un issue, PR, chat o en el `.dev.vars` del repo.

- **`DATA_MASTER_KEY` / `_ID` (KEK, secret del Worker):** `_PREVIOUS[_ID]` = la actual, cargar
  la nueva, `bun run admin:rewrap-org-keys`, controlar que no quede ningún `kek_id` viejo,
  borrar `_PREVIOUS`. Detalle en `docs/B10-ENCRYPTION.md`.
- **Clave de datos de una empresa (DEK, en `org_keys`):** `bun run admin:rotate-org-key` (ver
  `docs/B10-ENCRYPTION.md`).
- **`SUPABASE_SECRET_KEY` (Worker y environment de GitHub):** Supabase → Settings → API keys →
  crear una nueva, cargarla en GitHub y en el Worker (`wrangler secret put`), desplegar, y
  recién después borrar la vieja.
- **Contraseña de la base (`SUPABASE_DB_URL`, GitHub):** Supabase → Database → Reset password;
  actualizar el secret.
- **JWT signing key de Supabase:** Settings → JWT Keys → rotar. Cierra todas las sesiones:
  avisar.
- **`LINK_SIGNING_SECRET` (Worker):** el nuevo invalida los links enviados por mail que no se
  usaron; rotar fuera de horario y reenviar las invitaciones pendientes.
- **`EMAIL_API_KEY` (Worker):** crear la nueva en el proveedor, cargarla, mandar un mail de
  prueba, revocar la vieja.
- **`TURNSTILE_SECRET_KEY` (Worker):** Cloudflare → Turnstile → rotar; cargar la nueva.
- **`AV_SCANNER_TOKEN` (Worker y servicio de antivirus):** cambiar los dos lados casi a la vez;
  lo subido en el medio queda pendiente y se reintenta.
- **Claves S3 de Supabase y token de R2 (copia de archivos, Worker):** crear las nuevas,
  cargarlas, esperar una pasada con `verified: true`, revocar las viejas.
- **`CLOUDFLARE_API_TOKEN` (GitHub):** token nuevo con los mismos permisos, actualizar el
  secret, correr un deploy de staging, revocar el viejo.

## Acceso de soporte (B10 C5)

El texto legal promete que HUMA entra a los datos de un cliente solo con un usuario
identificado.

1. El cliente pide soporte por un canal verificado y **el owner** invita a la cuenta nominal de
   la persona de HUMA (mail del dominio propio, nunca una cuenta compartida) con el rol mínimo
   (`member` con `view` en los módulos necesarios; `admin` solo si hay que configurar).
2. La persona de HUMA entra con su cuenta y MFA. Todo queda en `audit_log` con su `user_id`.
3. Al terminar, el owner revoca el acceso desde la administración de usuarios. Si no lo hace en
   7 días, se le recuerda; HUMA no se quita el acceso por su cuenta salvo pedido escrito.
4. Nunca usar la clave secreta ni el SQL editor para mirar datos de un cliente "para ayudar":
   solo en un incidente o una restauración, y anotándolo en el registro.

## Baja de un cliente (B10 C5)

1. Confirmar por escrito con el owner la fecha de fin y si quiere la exportación.
2. Exportar: `bun run admin:export-org -- --org <uuid> --out <ruta fuera del repo>/<slug>.zip`,
   con las credenciales del entorno en un archivo fuera del repo (`--env-file <ruta> --remote`).
   Entregar el ZIP por un medio seguro (link con vencimiento) y borrar la copia local cuando el
   cliente confirme que lo recibió.
3. Dentro de los 90 días que promete el texto legal: primero
   `bun run admin:delete-org -- --org <uuid> --dry-run`, revisar, y después con la doble
   confirmación (`--confirm-slug`, `--confirm-name`, `--operator`, `--reason contract_end`). El
   registro del borrado queda fuera de la organización.
4. Las copias de archivos en R2 se eliminan a los 35 días (lock de 30) y los backups de la base
   (PITR 7 días) vencen solos: los dos quedan por debajo de los 90 días prometidos.
5. Anotar en el registro de operaciones: fecha de export, fecha de borrado y quién lo hizo.
