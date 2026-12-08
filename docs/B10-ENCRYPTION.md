# B10 parte B. Cifrado de datos sensibles (contrato)

Contrato de diseño de la tarea B1 de `docs/plan/B10-seguridad-y-lanzamiento.md`. Las tareas B2
(implementación), B3 (migración de datos existentes) y B4 (exportar y borrar una empresa)
implementan **exactamente** esto. Si una tarea necesita desviarse, lo documenta en su reporte y
actualiza este archivo en el mismo PR.

Decisión tomada (recomendación del plan, sin costo): **la clave maestra es un secret del
Worker** (opción a). El diseño permite pasar a un KMS externo (opción b) re-envolviendo las
claves de datos, sin tocar los datos (sección 4.4).

## 0. Resumen

- Cifrado a nivel de aplicación, **en el Worker**, con AES-256-GCM (WebCrypto,
  `crypto.subtle`; sin dependencias nuevas).
- Jerarquía: clave maestra (KEK, secret `DATA_MASTER_KEY`) → por empresa, una clave de datos
  (DEK) y una clave de índice (IK), guardadas **envueltas** en `public.org_keys`.
- Postgres nunca ve un valor en claro ni una clave sin envolver: recibe texto cifrado y un HMAC.
- Índice ciego `document_hmac` para unicidad y búsqueda por documento.
- Sin `DATA_MASTER_KEY` el Worker arranca y todo funciona **salvo** leer o escribir datos
  sensibles, que fallan cerrados con `encryption_unavailable`.

### Qué protege y qué no

| Protege contra                                                                 | No protege contra                                                |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| Volcados y backups de la base (incluidos los de Supabase y PITR)               | Un Worker comprometido o la filtración de `DATA_MASTER_KEY`      |
| Quien navega la base con el panel de Supabase, SQL o la clave service role     | Un usuario legítimo con `records:edit` (ve los datos por diseño) |
| Logs, `audit_log`, eventos o errores de Postgres que incluyan valores de filas | Archivos subidos (Storage; fuera de alcance, ver sección 9)      |
| Mover texto cifrado entre filas, columnas o empresas (AAD, sección 2.2)        | Inferir **si** un campo tiene valor (`null` sigue siendo `null`) |

## 1. Campos

### 1.1 `public.employee_sensitive`

| Columna              | Hoy                               | Después                                                                 |
| -------------------- | --------------------------------- | ----------------------------------------------------------------------- |
| `document_type`      | enum, en claro                    | **sin cambios** (en claro; hace falta para el índice y no identifica)   |
| `document_number`    | `text` con regex de formato       | `text` cifrado (sobre `v1`)                                             |
| `document_hmac`      | (no existe)                       | `text` nuevo, `^[0-9a-f]{64}$`, índice ciego (sección 3)                |
| `cuil`               | `text` con regex                  | `text` cifrado                                                          |
| `tax_id`             | `text` ≤ 30                       | `text` cifrado                                                          |
| `bank_name`          | `text` ≤ 80                       | **sin cambios** (en claro; el nombre del banco no identifica)           |
| `bank_account` (CBU) | `text` `^\d{22}$`                 | `text` cifrado                                                          |
| `bank_alias`         | `text` con regex                  | `text` cifrado                                                          |
| `emergency_contacts` | `jsonb` array ≤ 5, default `'[]'` | `text` cifrado del JSON del array; `null` = sin contactos (sección 1.3) |

Un valor vacío se guarda como `null`, nunca como cifrado de `""` ni de `[]`.

### 1.2 Borradores (`public.employee_drafts.payload`)

Hoy el payload guarda en claro `docNumber`, `cuil` y `emergency` (las claves de
`SENSITIVE_DRAFT_KEYS` / `private.sensitive_draft_keys()`). Pasan a guardarse como sobres `v1`
dentro del JSON (el valor de la clave es el string del sobre; `emergency` se cifra como JSON).
`docType` queda en claro, igual que en la tabla. Las RPCs de borradores no cambian: solo
mueven claves, nunca miran valores. El Worker cifra al guardar (`saveDraft`) y descifra al
retomar un borrador (`getDraft`, uno por vez y auditado con `employee_draft.viewed`) solo para
quien tiene `records:edit` (el RPC ya saca esas claves para el resto). Desde los arreglos de
seguridad de B22, `listDrafts` ya no descifra: devuelve solo nombre y puesto.

### 1.3 Validación

- Toda la validación de formato pasa a **zod, antes de cifrar** (ya existe en
  `sensitivePatch`, `src/lib/people/schemas.ts`). B2 agrega:
  - CUIL: dígito verificador (módulo 11) además del regex. Se guarda **normalizado** sin
    guiones (`20123456789`); la UI lo muestra con guiones.
  - CBU: 22 dígitos **y** los dos dígitos verificadores (bloques de 8 y 14).
  - `emergencyContacts`: `max(5)` (hoy lo aseguraba la check de la base).
- Las checks de la base pasan a validar el **formato del sobre** (sección 2.1) y que
  `document_hmac` esté si y solo si `document_number` está.

## 2. Formato del texto cifrado (sobre `v1`)

### 2.1 Forma

```
v1.<dek_version>.<iv>.<ciphertext>
```

- `v1`: versión del formato (algoritmo AES-256-GCM, IV de 12 bytes, tag de 16 bytes, AAD de
  la sección 2.2). Un formato nuevo usa otro prefijo; los lectores rechazan prefijos
  desconocidos.
- `dek_version`: entero decimal ≥ 1, la versión de la DEK de la empresa con la que se cifró
  (columna `version` de `org_keys`). Así cada valor lleva la versión de su clave.
- `iv`: 12 bytes aleatorios (`crypto.getRandomValues`), base64url sin padding (16 caracteres).
  Nunca se reusa un IV con la misma clave: siempre aleatorio, nunca derivado.
- `ciphertext`: texto cifrado con el tag de 16 bytes al final (lo que devuelve
  `crypto.subtle.encrypt`), base64url sin padding.
- Texto plano: UTF-8 del valor ya normalizado (para `emergency_contacts`, `JSON.stringify` del
  array validado).

Check de la base (la misma para todas las columnas cifradas):

```sql
check (col ~ '^v1\.[1-9][0-9]{0,8}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$')
```

`22` es el mínimo de 1 byte de texto + 16 de tag. Más un límite de largo por columna
(`length(col) <= 512`; `emergency_contacts` `<= 4096`) para que nadie use la columna como
almacenamiento libre.

### 2.2 Datos asociados (AAD)

Cada cifrado se ata a su lugar con AAD (UTF-8):

```
huma:v1:<organization_id>:<table>.<column>:<row_key>
```

- `employee_sensitive`: `<row_key>` = `employee_id`. Ej.:
  `huma:v1:3f…:employee_sensitive.cuil:9a…`.
- Borradores: `<table>.<column>` = `employee_drafts.<clave del payload>` y `<row_key>` = `draft`
  (el id del borrador no se conoce en el primer guardado; el borrador ya es por empresa).
- Las DEK/IK envueltas usan su propio AAD (sección 4.2).

Consecuencia: copiar un valor cifrado a otro empleado, otra columna u otra empresa hace que el
descifrado falle (tag inválido) en vez de mostrar un dato ajeno.

## 3. Índice ciego del documento

```
document_hmac = hex(HMAC-SHA256(IK_org, "doc:v1:" || document_type || ":" || normalize(document_number)))
```

- `normalize`: mayúsculas, quitar `.`, `-` y espacios. Así `12.345.678` y `12345678` son el
  mismo documento (hoy la constraint los considera distintos: es un endurecimiento buscado).
- `IK_org`: clave de índice **por empresa** (32 bytes aleatorios, envuelta en `org_keys` con
  `purpose = 'index'`). Por empresa para que el mismo DNI no sea correlacionable entre empresas.
- Constraint nueva, reemplaza a `employee_sensitive_org_document_key`:

  ```sql
  constraint employee_sensitive_org_document_hmac_key unique (organization_id, document_hmac)
  ```

  (`null` no choca, igual que hoy). `src/server/people/errors.ts` y `src/server/files/errors.ts`
  mapean **los dos** nombres a `duplicate_document` mientras dure la transición.

- Búsqueda por documento (nueva, opcional para B2): el Worker normaliza lo que escribe el
  usuario, calcula el HMAC para cada `document_type` y filtra
  `document_hmac = any($hashes)`. Solo coincidencia exacta; nunca búsqueda parcial.
- La IK **no se rota** con la DEK: rotarla obliga a recalcular todos los HMAC (script, sección
  4.3). El CUIL no lleva índice en esta versión.

## 4. Claves

### 4.1 Clave maestra (KEK)

- Secret del Worker `DATA_MASTER_KEY`: 32 bytes aleatorios en base64 (estándar o url).
  Generarla con `openssl rand -base64 32`.
- Secret `DATA_MASTER_KEY_ID`: identificador corto (`^[a-z0-9-]{1,32}$`, ej. `k2026a`) que se
  guarda en `org_keys.kek_id`. Si falta, vale `k1`.
- Rotación: `DATA_MASTER_KEY_PREVIOUS` + `DATA_MASTER_KEY_PREVIOUS_ID` (opcionales) mientras
  dura el re-envoltorio.
- **Distinta en cada ambiente** (local, staging, producción). Si se pierde la de producción,
  los datos sensibles son irrecuperables: guardar una copia fuera de Cloudflare (gestor de
  contraseñas del dueño) es obligatorio antes del primer cliente.
- En `serverEnv` (`src/server/env.ts`) es un getter **opcional**: valida largo (exactamente 32
  bytes decodificados) y devuelve `undefined` si falta. Nunca se loguea ni se devuelve en
  errores.

### 4.2 Claves por empresa: `public.org_keys`

```sql
create type public.org_key_purpose as enum ('data', 'index');

create table public.org_keys (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  purpose public.org_key_purpose not null,
  version integer not null check (version >= 1),
  kek_id text not null check (kek_id ~ '^[a-z0-9:-]{1,64}$'),
  wrapped_key text not null check (wrapped_key ~ '^[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{64}$'),
  status text not null default 'active' check (status in ('active', 'retired')),
  created_at timestamptz not null default now(),
  retired_at timestamptz,
  primary key (organization_id, purpose, version)
);
create unique index org_keys_one_active on public.org_keys (organization_id, purpose) where status = 'active';
alter table public.org_keys enable row level security;
alter table public.org_keys force row level security;
-- sin políticas y sin grants para anon/authenticated; service_role: select, insert, update
```

- `wrapped_key` = `<iv>.<ciphertext+tag>` (base64url): la clave de 32 bytes cifrada con la KEK
  en AES-256-GCM, AAD `huma:key:v1:<organization_id>:<purpose>:<version>`. Con GCM (y no
  AES-KW) para usar una sola primitiva y tener AAD.
- `kek_id` dice con qué KEK está envuelta; con un KMS (opción b) pasa a ser `kms:<id>`.
- **Los usuarios no tienen `select`** (lo pide el plan). El Worker las lee con la clave
  secreta (service role), **siempre después** de verificar el permiso:
  - en `getEmployeeDetail` / `hire` / `updateSensitive` / borradores: después de
    `meets(ctx.access, ["records"], "edit")` (y la RPC vuelve a verificar al escribir);
  - en preboarding: después de que la base validó el token (sección 5.3).
    Esto suma la lectura de `org_keys` a la lista de usos permitidos de la clave secreta del brief
    (sección 1, "Acceso a datos"); B2 actualiza `docs/AUTH.md`.
- Creación perezosa e idempotente: en la primera escritura sensible de la empresa, el Worker
  genera DEK e IK (`getRandomValues(32)`), las envuelve y llama a
  `public.create_org_keys(p_org, p_data_wrapped, p_index_wrapped, p_kek_id)` (`security
definer`, `execute` solo para `service_role`): inserta la versión 1 de cada una `on conflict do
nothing` y devuelve las filas activas. Si dos Workers compiten, gana el primero y el segundo usa
  lo que devuelve la función (nunca su propia clave). Escribe `audit_log` `org_keys.created`
  (sin valores).
- Caché: las claves desenvueltas viven en memoria del isolate como `CryptoKey` **no
  exportables**, en un `Map` por `(org, purpose, version)` con TTL de 5 minutos. Nunca en KV,
  cookies, logs ni respuestas.

### 4.3 Rotación

| Qué           | Cuándo                                   | Cómo                                                                                                                                                                                                                                                                                                                                                          |
| ------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| KEK           | Anual, o ya si se sospecha filtración    | 1) `DATA_MASTER_KEY_PREVIOUS[_ID]` = la actual; 2) `DATA_MASTER_KEY[_ID]` = la nueva; 3) `admin:rewrap-org-keys` re-envuelve cada fila con `kek_id` viejo (descifra con la anterior, cifra con la nueva, `update` de `wrapped_key` y `kek_id`); 4) control: ninguna fila con el `kek_id` viejo; 5) borrar los secrets `_PREVIOUS`. **Los datos no se tocan.** |
| DEK (empresa) | Si se sospecha filtración de una empresa | `admin:rotate-org-key --org <id>`: crea la versión n+1 activa y pasa la n a `retired` (en una transacción); las escrituras nuevas usan n+1; el script re-cifra las filas cuyo sobre empieza con `v1.<n>.`; cuando no queda ninguna, borra la fila n.                                                                                                          |
| IK (empresa)  | Solo si se filtró                        | Mismo script con `--purpose index`: recalcula `document_hmac` de todas las filas descifrando el documento.                                                                                                                                                                                                                                                    |

Los lectores aceptan **cualquier** versión presente en `org_keys` (activa o retirada); los
escritores usan **solo** la activa. Los scripts son idempotentes y se pueden cortar y relanzar.
Los tres scripts los hace B3 (o la tarea que el coordinador indique); B2 deja las funciones de
`src/server/crypto/` que necesitan.

### 4.4 Pasar a KMS (opción b), sin tocar datos

`src/server/crypto/` define una interfaz:

```ts
interface KeyWrapper {
  id: string; // valor de org_keys.kek_id
  wrap(raw: Uint8Array, aad: string): Promise<string>;
  unwrap(wrapped: string, aad: string): Promise<CryptoKey>;
}
```

Hoy hay una implementación (`secretKeyWrapper`, con la KEK del secret). Un KMS agrega otra
(`kms:<id>`) y la rotación de KEK de la sección 4.3 migra las filas. Ningún sobre de datos
cambia.

## 5. Cambios en las RPCs (B2 y B3)

Regla general: **las RPCs reciben texto cifrado y HMAC ya calculados por el Worker** y siguen
haciendo permisos, lectura de la fila dentro de la empresa, escritura, evento y `audit_log` en
la misma transacción. Los eventos y la auditoría siguen llevando solo nombres de campo.

### 5.1 Claves aceptadas

`private.patch_to_columns` sigue mapeando camelCase → columnas. La lista permitida de
`hire_employee`, `update_employee_sensitive` y `apply_sensitive_patch` suma `document_hmac`
(`documentHmac`). Validaciones nuevas en la base:

- si el patch trae `document_number` no nulo, tiene que traer `document_hmac` no nulo (y al
  revés), si no `22023`;
- si trae `document_number = null`, `document_hmac` también pasa a `null`;
- las checks de columna (sección 2.1) rechazan cualquier valor en claro.

### 5.2 Detección de cambios

Con IV aleatorio, el mismo valor da otro texto cifrado: el `is distinct from` de
`apply_sensitive_patch` marcaría siempre todo como cambiado. Por eso:

- el **Worker** decide qué cambió: lee la fila actual (ya la lee para mostrarla), descifra,
  compara con el patch validado y manda **solo los campos distintos** (y `document_hmac` cuando
  cambia el documento o el tipo);
- la **RPC** considera cambiado todo campo cifrado que recibe, y sigue comparando los campos en
  claro (`document_type`, `bank_name`) como hoy. Patch vacío = no hace nada (como hoy).

Una carrera entre dos editores solo puede producir un nombre de campo de más en el evento: no
afecta datos ni permisos.

### 5.3 Preboarding

Hoy `preboarding_submit` recibe el patch en claro con el token. Para cifrar, el Worker necesita
la empresa y el empleado **antes** de escribir:

1. `preboarding_resolve` (ya existe y valida token, vencimiento, revocación y rate limits)
   devuelve además `organizationId`, `employeeId` y `collectSensitive` **solo a la clave
   service role** (el servicio ya la usa; no se agrega nada a lo que ve el navegador).
2. Si el envío trae datos sensibles: el Worker valida con zod, obtiene/crea las claves de esa
   empresa (sección 4.2), cifra con AAD de ese empleado y calcula el HMAC.
3. `preboarding_submit` recibe el patch cifrado. Vuelve a validar el token y que el link tenga
   `collect_sensitive` (como hoy). No puede verificar que el texto cifrado sea "de" ese empleado
   (no tiene la clave), pero el AAD lo garantiza: un texto cifrado para otro empleado no se
   puede descifrar en el lugar equivocado, y el atacante necesitaría la DEK para fabricarlo.
4. Detección de cambios: en preboarding se mandan todos los campos que llenó la persona (el
   formulario no muestra los valores actuales); el evento lista esos campos, como hoy.

### 5.4 Lecturas

- `getEmployeeDetail` (`src/server/people/service.ts`): igual que hoy (`select` con el token
  del usuario, RLS + `records:edit`, auditoría `employee_sensitive.viewed`), y después descifra
  en el Worker. `toSensitive` recibe los valores ya descifrados.
- Si un valor no se puede descifrar (tag inválido, versión inexistente): se registra
  `console.error("sensitive_decrypt_failed", { employeeId, column })` (sin valores) y la
  respuesta lleva ese campo en `null` más `sensitiveErrors: [column]`. No se rompe la ficha.
- Transición (solo entre la fase 1 y la fase 2 de la sección 7): un valor que no tiene forma de
  sobre se trata como texto plano heredado. Después de la fase 2 la base no lo permite.

### 5.5 Funciones afectadas

| Función / archivo                                                    | Cambio                                                         |
| -------------------------------------------------------------------- | -------------------------------------------------------------- |
| `public.hire_employee`                                               | acepta `document_hmac`; inserta cifrado tal cual               |
| `public.update_employee_sensitive` / `private.apply_sensitive_patch` | acepta `document_hmac`; detección de cambios de la sección 5.2 |
| `public.preboarding_resolve`                                         | devuelve ids a service role (5.3)                              |
| `public.preboarding_submit`                                          | allowlist con `document_hmac`; sin otro cambio                 |
| `public.create_org_keys` (nueva)                                     | sección 4.2                                                    |
| `public.employee_roster` / `search_text`                             | sin cambios (no incluye datos sensibles; verificado)           |
| `src/server/people/service.ts` (hire, update, detail, drafts)        | cifrar/descifrar con `src/server/crypto/`                      |
| `src/server/preboarding/service.ts` (`submitPreboarding`)            | pasos 1–3 de 5.3                                               |
| `src/server/people/errors.ts`, `src/server/files/errors.ts`          | nuevo nombre de constraint; `encryption_unavailable`           |
| `src/server/env.ts`                                                  | getters opcionales de la sección 4.1                           |

## 6. Sin clave maestra: fallar cerrado solo donde hace falta

- El deploy **no** exige `DATA_MASTER_KEY`: staging puede no tenerla y el Worker arranca igual.
- Sin la clave (o con un valor inválido), `src/server/crypto/` lanza
  `EncryptionUnavailableError`, mapeado a `PeopleError("encryption_unavailable")` (HTTP 503 en
  las server functions, mensaje i18n nuevo en `people`).
- Fallan **solo**: leer la sección sensible de la ficha (la ficha se ve, sin esa sección y con
  el aviso), contratar con datos sensibles (contratar sin ellos funciona), editar datos
  sensibles, guardar/leer las claves sensibles de un borrador (el resto del borrador se guarda),
  y enviar un preboarding **con** datos sensibles (sin ellos funciona). Emitir un link con
  `collect_sensitive` también falla (si no se podría completar).
- `/api/health` (o el chequeo que exista) informa `encryption: "ok" | "missing"` sin revelar
  nada más, para que el smoke test de staging lo vea.
- Local: igual que staging. Para desarrollar, exportar una clave **local** en la shell
  (`export DATA_MASTER_KEY=$(openssl rand -base64 32)`) o ponerla en el `.dev.vars` propio;
  nunca reutilizar la de staging o producción. Los tests de vitest usan claves fijas de prueba
  dentro del propio test. Los tests pgTAP no necesitan clave (usan sobres de ejemplo con formato
  válido).

## 7. Migración (datos de demo)

Hoy solo hay datos de demo (`seed-demo` no crea datos sensibles; los que haya los cargó alguien
a mano en staging). Se hace en dos fases para que ningún deploy deje la app rota:

**Fase 1 (migración de B2, `YYYYMMDD_encryption.sql`)**

1. `org_keys`, `create_org_keys`, `org_key_purpose`.
2. `employee_sensitive`: agregar `document_hmac`; cambiar `emergency_contacts` a `text`
   (`using case when emergency_contacts = '[]'::jsonb then null else emergency_contacts::text end`,
   sin default); reemplazar las checks de formato por **"sobre `v1` o el formato viejo"**
   (transitorio); borrar `employee_sensitive_org_document_key`; crear
   `employee_sensitive_org_document_hmac_key`.
3. RPCs de la sección 5.
4. El Worker nuevo ya escribe solo cifrado y lee ambos formatos (5.4).

**Script (B3): `bun run admin:encrypt-sensitive [--org <id>] [--dry-run]`**

- Mismo patrón que los `admin:*` existentes (imprime `target:`, rechaza URL no local sin
  `--remote`, credenciales remotas con `--env-file` fuera del repo), más `DATA_MASTER_KEY` del
  ambiente correspondiente.
- Por empresa: crea las claves si faltan; recorre `employee_sensitive` y los borradores; cifra
  todo valor que no tenga forma de sobre y calcula `document_hmac`; escribe con una RPC de
  servicio (`private`/`service_role`) por fila, que registra `audit_log`
  `employee_sensitive.encrypted` sin valores. Idempotente: un valor ya cifrado se saltea.
- Si dos filas de la misma empresa normalizan al mismo documento, el script **no** las pisa: las
  lista (ids de empleado) y termina con código 1 para resolverlas a mano.
- Consulta de control (al final del script y en el reporte de B3), tiene que dar 0:

  ```sql
  select count(*) from public.employee_sensitive
  where (document_number is not null and document_number !~ '^v1\.')
     or (cuil is not null and cuil !~ '^v1\.') or (tax_id is not null and tax_id !~ '^v1\.')
     or (bank_account is not null and bank_account !~ '^v1\.')
     or (bank_alias is not null and bank_alias !~ '^v1\.')
     or (emergency_contacts is not null and emergency_contacts !~ '^v1\.')
     or ((document_number is null) <> (document_hmac is null));
  ```

  y la equivalente sobre `employee_drafts.payload ->> 'docNumber' | 'cuil' | 'emergency'`.

**Fase 2 (migración de B3, después de correr el script en staging y en producción)**

- Checks definitivas: solo sobre `v1`, largos máximos, `(document_number is null) =
(document_hmac is null)`. La migración **falla** si queda algún valor en claro (la consulta de
  control como guarda dentro de la migración, con un mensaje claro), para que nunca se aplique
  antes del script.
- El Worker deja de aceptar texto plano heredado (se borra esa rama de 5.4).

Alternativa aceptable si en staging no hay datos sensibles que valga la pena conservar: en vez
del script, la fase 1 pone en `null` los valores en claro (y `'[]'` → `null`). B3 decide con la
consulta de control y lo deja escrito en su reporte.

## 8. Pruebas exigidas

- **vitest (`src/server/crypto/*.test.ts`)**: vectores fijos (clave, IV y AAD fijos → sobre
  exacto esperado; el IV solo se puede inyectar desde los tests); ida y vuelta; tag alterado,
  AAD de otra fila/columna/empresa, versión inexistente y prefijo desconocido fallan; HMAC con
  vector fijo y normalización (`12.345.678` = `12345678`); envolver/desenvolver con KEK actual y
  anterior; sin KEK → `EncryptionUnavailableError`; el regex del sobre en TS es idéntico al de la
  check SQL (un test que lee la migración o una constante compartida).
- **pgTAP**: `org_keys` sin `select` para `authenticated`/`anon` y con RLS forzado; las checks
  rechazan texto plano (después de la fase 2) y aceptan un sobre válido; documento sin HMAC →
  `22023`; dos HMAC iguales en la misma empresa → violación de unicidad; en distintas empresas
  no; `create_org_keys` no ejecutable por `authenticated`; los eventos/auditoría no contienen
  valores.
- **De punta a punta (navegador, stack privado)**: contratar con DNI/CUIL/CBU, ver la ficha,
  editar, repetir el DNI en otro empleado (→ "documento duplicado"), preboarding con datos
  sensibles, y confirmar en la base que todo quedó como sobres; sin `DATA_MASTER_KEY`: la ficha
  abre sin la sección sensible y contratar sin datos sensibles funciona.

## 9. Fuera de alcance (documentado)

- **Archivos de Storage** (DNI escaneado, etc.): quedan con el cifrado en reposo de Supabase.
  Cifrarlos en el Worker rompería las URLs firmadas de B3; se revisa si un cliente lo exige.
- **CUIL con índice ciego**, búsqueda parcial por documento: no.
- **Datos de salud**: no se guardan (sin cambios).
- **Exportar y borrar empresa** (tarea B4): usan `src/server/crypto/` para descifrar al exportar.
  Al borrar la empresa, `org_keys` se borra en cascada; los backups siguen teniendo DEK
  envueltas y datos cifrados hasta que vencen, y se descifran con la KEK, así que el borrado de
  la empresa **no** es "crypto-shredding" de los backups: el texto legal no debe prometerlo.

## 10. Ajustes de la implementación (B2)

Desvíos y precisiones respecto de las secciones anteriores, decididos al implementar:

- **Contratar con datos sensibles:** el AAD necesita el `employee_id` antes de que exista la
  fila. El Worker genera el UUID y lo manda como `id` dentro de `p_employee`;
  `hire_employee` (misma firma) lo usa si viene y si no, `gen_random_uuid()`. La contratación
  sigue siendo una sola transacción.
- **`KeyWrapper.unwrap(wrapped, aad, purpose)`** recibe el propósito (la DEK se importa para
  AES-GCM y la IK para HMAC) y hay un `unwrapRaw` (bytes crudos) solo para los scripts de
  re-envoltorio/rotación de B3: las claves no exportables no se pueden re-envolver.
- **Índice ciego sin tipo:** si el documento no tiene tipo (el preboarding lo permite), el
  HMAC usa el tipo vacío (`doc:v1::<número>`).
- **Cambio de tipo:** la RPC rechaza (`22023`) cambiar `document_type` de una fila con
  documento si no llega `document_hmac`; para eso el Worker re-envía el número (re-cifrado),
  así que el evento lista también `document_number`.
- **`document_hmac` nunca aparece** en los `fields` de eventos, auditoría,
  `fields_submitted` ni en el conteo de la notificación del preboarding.
- **Checks de fase 1:** además de "sobre o formato viejo", la check
  `employee_sensitive_document_hmac_pair` exige el HMAC para todo documento cifrado y prohíbe un
  HMAC sin documento (la versión estricta `(document_number is null) = (document_hmac is null)`
  queda para la fase 2). `emergency_contacts` heredado se acepta si empieza con `[`.
- **Links de preboarding sin clave maestra:** en vez de fallar (el asistente de alta siempre pide
  `collectSensitive: true` a un editor de legajos, y eso rompería el alta en staging), el link
  se emite **sin** datos sensibles y la respuesta lo dice (`collectSensitive: false`).
- **Borradores sin clave:** se guardan sin las claves cifrables (`docNumber`, `cuil`,
  `emergency`); al listar, una clave con sobre que no se puede abrir se descarta (nunca llega un
  sobre al navegador).
- **`/api/health`:** `encryption` va fuera de `checks`, así su falta no vuelve el chequeo 503.
- **CUIL:** el dígito verificador exige 11 dígitos (antes se aceptaban 10).
- `admin:encrypt-sensitive`, `admin:rewrap-org-keys`, `admin:rotate-org-key`, la fase 2 y la
  búsqueda por documento quedan para B3 (las funciones de `src/server/crypto/` que usan ya
  existen: `getOrgKeyring(..., { wrappers })`, `keyringFromRows`, `unwrapRaw`, `sealSensitive`,
  `openSensitiveRow`, `sealDraft`, `openDraft`).

## 11. Ajustes de la implementación (B3)

- **RPCs de servicio** (`20261214100000_encryption_maintenance.sql`, `execute` solo para
  `service_role`, en la lista de excepciones del check 6 de `00_security_lint`):
  - `reseal_sensitive_row(p_org, p_employee, p_expected, p_values, p_reason)` y
    `reseal_draft(...)`: escriben **solo sobres** (y `document_hmac`, siempre junto con
    `document_number`), por columna y como compare-and-swap contra lo que leyó el script
    (`p_expected`); una columna que cambió mientras tanto se saltea y el script la retoma en la
    siguiente corrida. `p_reason` ∈ `encrypted` / `rotated` / `reindexed` (borradores: los dos
    primeros) da la acción de auditoría `employee_sensitive.<reason>` o
    `employee_draft.<reason>`, con solo nombres de campo. No generan evento de ciclo de vida (no
    cambian el dato) ni tocan `updated_at` de los borradores.
  - `rotate_org_key(p_org, p_purpose, p_from_version, p_wrapped, p_kek_id)`: retira la versión
    activa y crea la siguiente en una transacción; falla `40001` si la activa ya no es
    `p_from_version`.
  - `rewrap_org_key(...)`: cambia `wrapped_key` y `kek_id` solo si la fila sigue con el
    `kek_id` viejo.
  - `delete_retired_org_key(p_org, p_purpose, p_version)`: solo versiones `retired`; para
    `data` la base verifica que no quede ningún sobre `v1.<n>.` en filas ni borradores
    (`55006` si queda). `service_role` sigue sin `delete` sobre `org_keys`.
- **Valores heredados:** el script no les aplica las reglas nuevas de zod (dígito verificador,
  largos): los cifra tal cual para que la consulta de control llegue a 0. La única
  normalización es quitar los guiones del CUIL (§1.3). Contactos de emergencia que no son un
  array JSON no vacío, o campos con solo espacios, no se cifran: se listan y el script sale con
  código 1 para corregirlos a mano.
- **Ida y vuelta antes de escribir:** cada fila se descifra con el mismo código del Worker y se
  compara con el valor original antes de llamar a la RPC.
- **`--dry-run`** no escribe nada, tampoco `org_keys`: para una empresa sin claves planifica con
  claves descartables.
- **Rotación de DEK/IK:** antes de borrar la versión retirada, el script espera
  `KEY_CACHE_TTL_MS` + 1 minuto desde `retired_at` (un Worker con la clave vieja en caché podría
  seguir escribiendo con ella) y vuelve a leer todo; si queda algo, pide relanzar. Relanzar
  continúa la rotación pendiente (hay una versión `retired`) en vez de empezar otra. La
  rotación de IK detecta las filas ya reindexadas comparando el HMAC.
- **Búsqueda por documento:** `findEmployeesByDocumentFn` (`src/lib/people-document.functions.ts`,
  POST, `records:edit`, 403 si no) → `src/server/people/document-search.ts`: HMAC con la IK
  activa para el tipo vacío y cada `document_type`, `document_hmac in (...)` con el cliente del
  usuario (RLS), auditoría `employee_sensitive.searched` con la cantidad de coincidencias. Sin
  UI todavía.
- **Fase 2 no aplicada:** queda en `supabase/pending/encryption_phase2.sql` (fuera de
  `migrations/`, para que el `db push` de cada merge no la aplique en staging antes de correr el
  script allí). Se promueve a migración cuando el control dio 0 en staging y en producción
  (pasos en `docs/plan/PENDIENTES-USUARIO.md`, sección B10 B3). Hasta entonces el Worker sigue
  leyendo texto plano heredado (§5.4).

## 12. Compensaciones (B19)

- **Columna:** `employee_compensations.amount` (texto, check con el mismo patrón de sobre `v1`).
  La base nunca ve montos: no hay sumas ni promedios en SQL.
- **Texto plano de ancho fijo:** 12 dígitos enteros con ceros a la izquierda, punto y 2
  decimales (`"000001500000.00"`, siempre 15 caracteres), así el largo del sobre no delata el
  orden de magnitud. `src/server/crypto/compensation.ts` (`normalizeAmount`, `sealAmount`,
  `openAmount`, `resealAmount`).
- **AAD:** `huma:v1:<org>:employee_compensations.amount:<id de la fila>`. El Worker genera el
  `id` antes de insertar (`record_compensation` recibe `p_id`).
- **Solo el Worker inserta montos** (arreglos de seguridad de B19,
  `20270117000000_b19_security_fixes.sql`): la base no puede verificar la etiqueta GCM de un
  sobre, y la fila es append-only, así que un sobre falso rompía para siempre el panel y la
  rotación. El Worker pasa primero `authorize_compensation_write(p_org)` con el JWT del usuario
  (payroll:edit, con MFA y SSO) y después llama `record_compensation(..., p_actor, p_ip)` con la
  clave secreta; la RPC vuelve a chequear al actor (`private.actor_can_access`) y rechaza un
  sobre cuya versión no existe en `org_keys` (`unknown_key`), con la fila de la clave bloqueada
  `FOR SHARE` contra `delete_retired_org_key`. El panel solo descifra filas vigentes (anular una
  fila ilegible lo recupera) y `admin:rotate-org-key` informa y saltea los montos que no se pueden
  abrir; la clave retirada no se borra mientras alguna fila la use.
- **Reseal:** `reseal_compensation_row(p_org, p_id, p_expected, p_amount, p_reason)`, solo
  `service_role`, compare-and-swap como `reseal_sensitive_row`; la guarda de la tabla solo deja
  cambiar `amount` con el flag de transacción `huma.compensation_reseal = 'on'` que pone esa
  función.
- **Rotación:** `admin:rotate-org-key --purpose data` re-cifra también los montos (incluidos
  los anulados) y `delete_retired_org_key` da `key_in_use` mientras quede un monto con la
  versión vieja.
- **Export:** `admin:export-org` descifra `amount`; un error de descifrado va a
  `decrypt_errors` y con `--without-sensitive` el monto sale nulo.
- **Auditoría:** `employee_compensation.recorded | voided | rotated | viewed`, nunca con el monto.
