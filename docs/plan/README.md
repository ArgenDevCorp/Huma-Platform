# Plan de ejecución detallado (de B3 al lanzamiento)

Fecha: 2026-12-05. Reemplaza las secciones 5 a 7 de `docs/ANALISIS-Y-PLAN.md`, que describen
el proyecto antes de tener backend y quedan como referencia histórica.

## Dónde estamos

| Bloque                              | Estado                                                                                                                                                                                               |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B0. Pipeline propio y CI            | Hecho. GitHub Actions, `main` protegida, staging automático, producción manual.                                                                                                                      |
| B1. Auth, organizaciones y permisos | Hecho. Falta MFA (pasa a B10) y la pantalla de permisos por módulo (pasa a B9).                                                                                                                      |
| B2. Personas y ciclo de vida en DB  | Hecho y en staging. Falta el cifrado de datos sensibles (pasa a B10).                                                                                                                                |
| B3. Archivos y preboarding real     | **En curso.** El código está casi completo en la rama `feat/b3-files-preboarding`, sin commitear. El workflow que lo verificaba se cortó con la sesión anterior y no se relanzó. Ver `B3-cierre.md`. |
| Extras ya en `main`                 | #8 (tolera `SUPABASE_URL` con `/rest/v1/`) y #9 (selector de empresa).                                                                                                                               |

## Cómo usar este plan

1. Cada bloque tiene su archivo con: objetivo, estado actual, decisiones, modelo de datos,
   tareas para agentes, verificación y pendientes.
2. Para lanzar una tarea, el mensaje al agente es: "Leé `docs/plan/00-brief-agentes.md` y
   `docs/plan/<archivo del bloque>.md` completos, y hacé la tarea Tx". Así el agente tiene las
   reglas, las decisiones y el contrato del bloque, y no solo el texto de la tarea.
3. Respetá el esfuerzo sugerido. Las tareas de migraciones con RLS, flujos públicos, webhooks,
   cobros, cifrado y revisión de seguridad van con esfuerzo **alto**: no las bajes.
4. Las tareas marcadas "en paralelo" se pueden lanzar a la vez porque tienen archivos
   exclusivos. El resto va en orden.
5. Algunas tareas son de **contrato**: fijan los archivos y nombres exactos antes de
   construir, porque el código va a cambiar antes. Son B4 T0, B10 B1, y la primera tarea de
   B5, B6, B7, B8 (cada parte) y B12.
   - **Con archivos por tarea:** B3 cierre, B9, B11, B4 (su T0 los confirma) y la parte A de
     B10.
   - **A nivel de decisiones, modelo de datos y tareas:** B5 a B8, B12 y las partes B a D de
     B10. Los archivos exclusivos los escribe su contrato o el coordinador al lanzarlas.

   Lo que nunca se probó en
   este repo (cron en Workers, nonces de CSP, Sentry con Nitro, antivirus, cambio de monto en
   Mercado Pago) entra como **prueba de concepto** con resultado sí/no antes de construir encima.

6. Los datos de proveedores (precios, APIs, límites) están con su link en
   **[`fuentes-externas.md`](./fuentes-externas.md)**. Lo que dice "verificar" hay que
   confirmarlo antes de usarlo. Los temas legales son decisiones tuyas con tu abogado o
   contador, no tareas para agentes.

## Bloques

| Bloque | Archivo                                                              | Qué resuelve                                                                                               | Depende de                   |
| ------ | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------- |
| B3     | [`B3-cierre.md`](./B3-cierre.md)                                     | Terminar, verificar y mergear archivos, documentos y preboarding.                                          | —                            |
| B11    | [`B11-calidad.md`](./B11-calidad.md)                                 | Herramientas para agentes, test de seguridad de la base, deuda técnica, prueba de humo en el CI.           | Continuo                     |
| B9     | [`B9-administracion.md`](./B9-administracion.md)                     | Pantalla real de permisos por módulo, áreas y sedes, datos e imagen de la empresa en la base.              | B3                           |
| B4     | [`B4-mail.md`](./B4-mail.md)                                         | Mail con dominio propio, cola de envíos, cron, invitaciones y "olvidé mi contraseña" por mail, contacto.   | B3 (B9 recomendado)          |
| B10    | [`B10-seguridad-y-lanzamiento.md`](./B10-seguridad-y-lanzamiento.md) | MFA, cifrado, headers, límites, backups, antivirus, observabilidad, producción, salida de Access, legales. | B4 (A1, A2 y A5 en paralelo) |
| B5     | [`B5-encuestas.md`](./B5-encuestas.md)                               | Encuestas reales con link personal, anonimato y resultados calculados en el servidor.                      | B4                           |
| B6     | [`B6-firma.md`](./B6-firma.md)                                       | Firma electrónica con proveedor y webhook verificado.                                                      | B3, B4, decisión legal       |
| B7     | [`B7-cobros.md`](./B7-cobros.md)                                     | Planes aplicados en el servidor, cobro recurrente con Mercado Pago, factura de ARCA.                       | B9, decisiones fiscales      |
| B8     | [`B8-integraciones.md`](./B8-integraciones.md)                       | Calendario en la base, feriados, feed ICS, revocación de accesos, Humi con IA.                             | B4, B9 (C: B10)              |
| B12    | [`B12-ats.md`](./B12-ats.md)                                         | Módulo de reclutamiento: esquema, fases y preguntas abiertas.                                              | B4, B9, B10 (B8)             |

## Orden recomendado

1. **B3 cierre** (ahora). Ojo con el riesgo del CI que describe su T0, paso 6.
2. **B11, tareas T1 a T3** (stack privado para agentes, guarda del bootstrap, test de
   seguridad de la base y pgTAP sin base vacía): son chicas y hacen más seguro todo lo que
   sigue.
3. **B9 Administración:** sin la pantalla de permisos, cada miembro nuevo que no sea admin
   necesita que alguien edite la base a mano. Además, el nombre y el logo de la empresa se
   necesitan en los mails (B4) y en las facturas (B7).
4. **B4 Mail**, y en paralelo **B10 A1, A2 y A5** (CSP, headers, cadena de suministro). Los
   límites y el MFA (A3 y A4) arrancan cuando B4 T3 y T7 estén en `main`. B4 se mergea por
   partes (ver su archivo).
5. **B10 partes B y C** (cifrado **antes** de tener datos reales, backups, antivirus,
   observabilidad), y después la **parte D** (producción, legales, salida de Access).
6. **Primer cliente piloto** posible acá: B3 + B9 + B4 + B10. El cobro puede ser manual
   (factura de ARCA hecha a mano) hasta B7.
7. **B5 Encuestas**, **B6 Firma**, **B7 Cobros** y **B8 Integraciones**, en ese orden o según
   lo que pidan los pilotos.
8. **B12 ATS** cuando el núcleo esté estable. Su portal público espera a B10 y a un pentest.
9. El resto de **B11** se intercala cuando haya lugar (T4 antes de abrir a clientes).

## Decisiones que tenés que tomar (y para cuándo)

Cada bloque las detalla; este es el resumen.

| Decisión                                                                                                                                                | Para      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| Mover tus credenciales de staging fuera del repo y usar `--env-file` (después de B11 T1; no renombrarlo a `.dev.vars.staging`, que wrangler carga solo) | B11 T1    |
| Proveedor de mail: **recomendado Resend** (webhooks firmados, idempotencia, gratis hasta 3.000/mes)                                                     | B4        |
| ¿Dominio de marca para HUMA o seguir con `sekai.com.ar`? (cambiarlo después cuesta reputación de mail)                                                  | B4        |
| Casillas propias para soporte, ventas, legales y seguridad (reemplazan `opsbyhuma@gmail.com`)                                                           | B4 / B10  |
| Workers Paid en Cloudflare (cron con más CPU, Logpush)                                                                                                  | B4        |
| Supabase Pro + PITR de 7 días en producción (desde USD 25 + unos USD 100 por mes)                                                                       | B10       |
| Clave maestra del cifrado: secret del Worker (recomendado para el piloto) o KMS externo                                                                 | B10       |
| Sentry sí o no; servicio de monitoreo externo                                                                                                           | B10       |
| Textos legales, DPA, subencargados, transferencias internacionales y AAIP, con tu abogado                                                               | B10       |
| Pentest externo: cuándo y con quién                                                                                                                     | B10 / B12 |
| Texto de anonimato de encuestas (con tu abogado) y la palabra "IA" en landing y precios                                                                 | B5        |
| Tipos de firma por documento y recibos de sueldo firmados (con tu abogado); proveedor de firma                                                          | B6        |
| Quién factura, condición frente al IVA, moneda de cobro, qué es "empleado activo", mora (con tu contador)                                               | B7        |
| Revocación de accesos de Google y Microsoft (trámite de publisher verification de Microsoft)                                                            | B8        |
| IA en Humi y en el ATS: sí o no, modelo y arquitectura                                                                                                  | B8 / B12  |
| Alcance del ATS (10 preguntas en su archivo)                                                                                                            | B12       |
