# Infraestructura y seguridad: ¿alcanza el stack?

Fecha: 2026-12-04. Alcance: la app actual, lo que promete la web (landing, pricing, legales) y un futuro módulo ATS.
Lo marcado con (verificar) hay que confirmarlo contra la documentación o el precio vigente del proveedor.

## Veredicto

**Sí, el stack alcanza:** Cloudflare Workers + Supabase (Postgres, Auth, Storage en São Paulo). No hace falta cambiarlo para la app, los módulos especificados ni el ATS. Lo que falta no es otro hosting, sino **servicios satélite y controles propios**:

| Necesidad                                                              | Solución                                                                        | Notas                                                                                                             |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Mail transaccional (login, invitaciones, cumpleaños, encuestas, ATS)   | Resend o Postmark, con dominio propio (SPF/DKIM/DMARC)                          | **Desde el día 1**: el SMTP por defecto de Supabase no sirve para clientes                                        |
| Jobs y cron (alertas, recordatorios, borrado a 90 días, importaciones) | Cloudflare Cron Triggers + Queues + Workflows                                   | Los crons corren en UTC; los jobs tienen que respetar la zona horaria de cada empresa                             |
| Archivos (legajos, recibos, CVs)                                       | Supabase Storage privado + URLs firmadas + **copia a R2 con versionado y lock** | Los backups de Supabase **no incluyen los archivos**                                                              |
| Antivirus de archivos subidos (preboarding, CVs públicos)              | ClamAV en un contenedor o VM chica, o un servicio externo                       | Imprescindible antes del portal público del ATS                                                                   |
| Búsqueda de candidatos y colaboradores                                 | Postgres FTS + `pg_trgm`, después `pgvector`                                    | Sin motor externo hasta tener volumen                                                                             |
| IA (insights de encuestas, parseo de CV, Humi)                         | API de LLM con PII minimizada                                                   | Declararlo como subencargado (transferencia a EE.UU.)                                                             |
| PDF (certificado art. 80, reportes)                                    | `pdf-lib` en el Worker; Browser Rendering si hace falta HTML a PDF              |                                                                                                                   |
| Firma de documentos                                                    | Firma **electrónica** (contratos, políticas): proveedor externo                 | Recibos de sueldo: requieren **firma digital** del empleador con un certificador licenciado (verificar normativa) |
| Cobros                                                                 | **Mercado Pago Suscripciones** (ARS) + dLocal o similar para LatAm              | Stripe no abre cuentas a empresas argentinas sin una entidad en el exterior                                       |
| Factura electrónica ARCA                                               | Intermediario (TusFacturas, Facturante, etc.)                                   | WSFEv1 por SOAP es incómodo desde Workers                                                                         |
| Cifrado de campos sensibles (CUIL, CBU, salud)                         | Cifrado de sobre con **KMS externo** (AWS/GCP KMS) + HMAC para buscar           | Unos USD 1–2/mes. pgsodium está deprecado                                                                         |
| Observabilidad                                                         | Workers Logs/Logpush + Sentry, con scrub de PII                                 | Ambos son subencargados con datos fuera de la región                                                              |

**Lo que el stack no da en planes bajos (y por qué importa):**

- **SLA contractual:** ni Supabase Pro/Team ni Workers ofrecen SLA fuera de Enterprise. Se puede ofrecer un SLO, o un SLA modesto con créditos acotados, asumiendo el riesgo.
- **Residencia de datos en Argentina:** la base queda en Brasil y los logs fuera de la región. Hay que cubrirlo por contrato (DPA y cláusulas de transferencia).
- **SCIM** (alta y baja automática de usuarios desde el directorio del cliente): Supabase no lo tiene. Lo resuelve WorkOS o un desarrollo propio, cuando un cliente lo pida.
- **Riesgo de plataforma:** Nitro 3 está en beta. Hay que tener documentado y probado una vez un plan B: preset Node en Fly o Railway.

## Decisiones técnicas que salen de esto (para B1)

1. **Conexión a la base:** Hyperdrive apuntado al _session pooler_ (puerto 5432), **sin caché**. Cada request abre una transacción con `SET LOCAL ROLE authenticated` y los claims del JWT. Nunca un `SET` de sesión, porque se filtra entre tenants. El rol de la app no es dueño de las tablas, y todas las tablas llevan `FORCE ROW LEVEL SECURITY`.
2. **Test de aislamiento entre tenants en CI:** dos empresas, el pool reutilizado, y que ninguna lea datos de la otra. Corre en cada PR.
3. **Audit log append-only:** quién hizo qué y cuándo, incluido el acceso del equipo de HUMA para soporte. Se exporta a R2 con lock.
4. **Backups:** Supabase Pro + PITR (unos USD 100/mes) + copia de los archivos a R2. **Restauración probada** y documentada cada trimestre.
5. **Auth:**
   - Supabase Auth solo por invitación, con SMTP propio y MFA obligatorio para admins.
   - SSO SAML cuando un cliente lo pida: está en Pro con costo por usuario (verificar).
   - Cloudflare Access queda solo para staging y para el equipo de HUMA. Al lanzar, se saca de la app de clientes: el plan gratis llega a 50 usuarios y no es el login del producto.
6. **Datos de salud:** no guardar diagnósticos. Solo tipo de licencia, fechas y certificado en un storage restringido.
7. **ATS y rol legal:** si HUMA arma un talent pool propio o compartido entre clientes, pasa de _encargado_ a _responsable_ del tratamiento, con obligaciones distintas. **Mantener los candidatos dentro de cada empresa cliente** salvo una decisión explícita.

## Compliance: qué piden los clientes y cuándo

| Etapa                                             | Qué piden                                                                                     | Qué hacemos                                                                                                              |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Primeros clientes PyME (AR)                       | Que los datos estén seguros; a veces un cuestionario corto                                    | DPA plantilla, lista pública de subencargados, políticas escritas, `security.txt`, MFA, backups probados                 |
| Empresas medianas y grandes (AR/LatAm)            | Cuestionario de seguridad (CAIQ/SIG Lite), pentest reciente, SSO, audit log, export y borrado | Pentest externo (USD 4–15k) antes del ATS público; cuestionario precompletado                                            |
| Multinacionales o clientes con casa matriz afuera | **SOC 2 Type II** (EE.UU.) o **ISO 27001** (Europa/LatAm)                                     | Recién cuando un deal lo exija: Vanta, Drata u Oneleet + auditor. Unos 6–12 meses y USD 20–50k el primer año (verificar) |

**Marco legal aplicable (Argentina):**

- **Ley 25.326 (art. 9, seguridad).** HUMA es _encargado_ de los datos de empleados. El cliente es el _responsable_ y es quien inscribe su base ante la AAIP. HUMA inscribe solo sus propias bases: clientes, leads y usuarios.
- **Convenio 108/108+** (Leyes 27.483 y 27.699).
- **Transferencias a Brasil:** cláusulas modelo de la AAIP (verificar Res. 198/2023).
- **Brasil:** si hay clientes allá, la **LGPD** obliga a notificar brechas en 3 días hábiles.
- **GDPR / AI Act:** solo si hay empleados, candidatos o clientes en la UE.

**Lo que no se puede diferir (aparece en todos los cuestionarios):** MFA, SSO SAML, audit log, aislamiento por tenant verificable, backups con restauración probada, export y borrado por empresa, cifrado de campos sensibles, gestión de vulnerabilidades (Dependabot y secret scanning).

**Base que ya tienen los proveedores:**

- Cloudflare y Supabase tienen SOC 2 Type II.
- El reporte SOC 2 de Supabase se obtiene en el plan Team (verificar).
- Supabase no tiene ISO 27001 (verificar); no hay que declararla en los cuestionarios.

## Urgente, antes de cualquier cliente real

Corregir **`src/routes/seguridad.tsx` y `src/routes/privacidad.tsx`**: hoy afirman controles que no existen (separación por empresa, backups, permisos por persona, borrado a 90 días, k-anonimato en el servidor). Es el riesgo legal más inmediato. Y cambiar el mail de privacidad `opsbyhuma@gmail.com` por uno del dominio propio.

## Costo estimado del piloto (unas 10 empresas)

| Ítem                         | USD/mes      |
| ---------------------------- | ------------ |
| Supabase Pro + compute Small | ~40          |
| PITR 7 días                  | ~100         |
| Workers Paid                 | 5            |
| Mail (Resend o Postmark)     | 15–20        |
| KMS                          | ~2           |
| Sentry                       | 0–26         |
| **Total**                    | **~160–200** |

A esto se suma, por única vez, un pentest antes de abrir el ATS público.
