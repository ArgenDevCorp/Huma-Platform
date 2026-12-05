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
