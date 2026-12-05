# Plan de ejecución detallado (de B3 al lanzamiento)

Fecha: 2026-12-05. Reemplaza las secciones 5 a 7 de `docs/ANALISIS-Y-PLAN.md`, que describen
el proyecto antes de tener backend y quedan como referencia histórica.

## Dónde estamos

| Bloque                              | Estado                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| B0. Pipeline propio y CI            | Hecho. GitHub Actions, `main` protegida, staging automático, producción manual.                               |
| B1. Auth, organizaciones y permisos | Hecho. Falta MFA (pasa a B10) y la pantalla de permisos por módulo (pasa a B9).                               |
| B2. Personas y ciclo de vida en DB  | Hecho y en staging. Falta el cifrado de datos sensibles (pasa a B10).                                         |
| B3. Archivos y preboarding real     | **En curso**: código casi completo en la rama `feat/b3-files-preboarding`, sin commitear. Ver `B3-cierre.md`. |
| Extras ya en `main`                 | #8 (tolera `SUPABASE_URL` con `/rest/v1/`) y #9 (selector de empresa).                                        |

## Cómo usar este plan

1. Cada bloque tiene su archivo con: objetivo, estado actual, decisiones, modelo de datos,
   tareas para agentes, verificación y pendientes.
2. Para lanzar una tarea: pegá **[`00-brief-agentes.md`](./00-brief-agentes.md)** y después el
   texto de la tarea (incluido el encabezado del bloque si la tarea lo referencia).
3. Respetá el esfuerzo sugerido. Las tareas de migraciones con RLS, flujos públicos, webhooks,
   cobros, cifrado y revisión de seguridad van con esfuerzo **alto**: no las bajes.
4. Las tareas marcadas "en paralelo" se pueden lanzar a la vez porque tienen archivos
   exclusivos. El resto va en orden.
5. Los bloques lejanos (B5 en adelante) empiezan con una tarea de **contrato** que fija los
   archivos y nombres exactos, porque el código va a cambiar antes. Lo que nunca se probó en
   este repo (cron en Workers, rate limiting de Cloudflare, nonces de CSP, Sentry con Nitro)
   entra como **prueba de concepto** con resultado sí/no antes de construir encima.
6. Los datos de proveedores (precios, APIs, límites) llevan la fuente. Lo que dice "verificar"
   hay que confirmarlo antes de usarlo. Los temas legales son decisiones tuyas con tu abogado,
   no tareas para agentes.

## Bloques

| Bloque | Archivo                                                              | Qué resuelve                                                                                        | Depende de              |
| ------ | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------- |
| B3     | [`B3-cierre.md`](./B3-cierre.md)                                     | Terminar, verificar y mergear archivos, documentos y preboarding.                                   | —                       |
| B9     | [`B9-administracion.md`](./B9-administracion.md)                     | Pantalla real de permisos por módulo, áreas y sedes, datos de la empresa en la base.                | B3                      |
| B4     | [`B4-mail.md`](./B4-mail.md)                                         | Mail transaccional con dominio propio, cron, invitaciones y "olvidé mi contraseña" por mail.        | B3 (B9 recomendado)     |
| B10    | [`B10-seguridad-y-lanzamiento.md`](./B10-seguridad-y-lanzamiento.md) | MFA, cifrado de datos sensibles, headers, rate limit, backups, observabilidad, producción, legales. | B4 (parte en paralelo)  |
| B5     | [`B5-encuestas.md`](./B5-encuestas.md)                               | Encuestas reales con link público, anonimato y resultados en el servidor.                           | B4                      |
| B6     | [`B6-firma.md`](./B6-firma.md)                                       | Firma electrónica con proveedor y webhook.                                                          | B3, B4, decisión legal  |
| B7     | [`B7-cobros.md`](./B7-cobros.md)                                     | Planes aplicados en el servidor, cobro recurrente, facturación.                                     | B9, decisiones fiscales |
| B8     | [`B8-integraciones.md`](./B8-integraciones.md)                       | Calendarios, feriados, revocación de accesos, Humi con IA.                                          | B4, B9                  |
| B11    | [`B11-calidad.md`](./B11-calidad.md)                                 | Deuda técnica, herramientas para agentes, E2E en CI.                                                | Continuo                |
| B12    | [`B12-ats.md`](./B12-ats.md)                                         | Módulo de reclutamiento: esquema y preguntas abiertas.                                              | B4, B10, B8             |

## Orden recomendado

1. **B3 cierre** (ahora).
2. **B9 Administración**: sin la pantalla de permisos, cada miembro nuevo que no sea admin
   necesita que alguien edite la base a mano. Además, el nombre y el logo de la empresa se
   necesitan en los mails (B4) y en las facturas (B7).
3. **B4 Mail**: destraba invitaciones por mail, "olvidé mi contraseña", recordatorios,
   encuestas (B5), avisos de firma (B6) y el ATS.
4. **B10 Seguridad y lanzamiento**: las partes independientes (headers, MFA, Sentry,
   Dependabot) pueden ir en paralelo con B4. El resto (proyecto de producción, backups,
   textos legales, sacar Access) va justo antes del primer cliente.
5. **Primer cliente piloto** posible acá: B3 + B9 + B4 + B10. El cobro puede ser manual
   (factura de ARCA hecha a mano) hasta B7.
6. **B5 Encuestas**, **B6 Firma**, **B7 Cobros**, **B8 Integraciones**, en ese orden o según
   lo que pidan los pilotos.
7. **B12 ATS** cuando el núcleo esté estable.
8. **B11** se intercala: su primera tarea (script de stack privado y guard del bootstrap)
   conviene hacerla antes de B9.

## Decisiones que tenés que tomar (y para cuándo)

Se completan en cada bloque; este es el resumen.

| Decisión                                                                                | Para    |
| --------------------------------------------------------------------------------------- | ------- |
| Proveedor de mail (Resend o Postmark) y dominio desde el que salen los mails            | B4      |
| ¿Comprar un dominio de marca para HUMA antes de B4/B10, o seguir con `sekai.com.ar`?    | B4      |
| Pasar Supabase a Pro y contratar PITR (backups a un punto en el tiempo)                 | B10     |
| Proveedor de KMS para cifrar datos sensibles (AWS o GCP)                                | B10     |
| Sentry sí o no (es un subencargado con datos fuera de la región)                        | B10     |
| Textos legales, DPA y lista de subencargados, con tu abogado                            | B10     |
| Proveedor de firma y qué documentos se firman con qué tipo de firma (abogado)           | B6      |
| Entidad que cobra, condición fiscal, Mercado Pago y facturación ARCA                    | B7      |
| Fuente de feriados y apps de Google/Microsoft (la verificación de Google tarda semanas) | B8      |
| Proveedor de IA para Humi y el ATS                                                      | B8, B12 |
| Alcance del ATS (portal público, banco de candidatos por empresa, IA)                   | B12     |
