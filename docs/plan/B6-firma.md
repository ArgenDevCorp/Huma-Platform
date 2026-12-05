# B6. Conformidad de documentos con firma electrónica propia de HUMA

**Objetivo:** que el empleado deje constancia de **recepción y conformidad** de un documento
que le manda la empresa (recibos ya firmados digitalmente por el sistema de liquidación del
cliente, políticas, contratos, anexos), con una **firma electrónica propia de HUMA**, sin
proveedor externo y sin costo. El estado "firmado" lo pone **solo** el servidor cuando la
persona firma con su link personal y el código que recibe por mail. La constancia en PDF queda
guardada en el legajo, al lado del documento.

**Depende de:** B3 (documentos, archivos, patrón de link público), B4 (cola de mails, links
derivados, cron) y B5 (patrón de página pública con token). No depende de B7.
**Rama:** `feat/b6-esignature`.
**Contrato:** [`docs/B6-DESIGN.md`](../B6-DESIGN.md) (T0, vinculante para T1 a T4).

## Decisión del usuario (diciembre 2026, vinculante)

- **No** es firma digital y **no** se integra un proveedor de firma. Es firma electrónica
  (Ley 25.506, art. 5) usada solo para la **conformidad del empleado**.
- Costo externo cero: sin certificador licenciado ni proveedor pago. El PDF de la constancia
  se genera dentro del Worker con `pdf-lib`.
- Los empleados en general **no** son usuarios de la plataforma: actúan con un link personal
  de un solo uso por documento (como preboarding y encuestas): token hasheado, vencimiento,
  rate limits (IPv6 por /64), `no-referrer`, `no-store`.
- Evidencia: posesión del mail (link) + **código de 6 dígitos por mail** al firmar, casilla de
  consentimiento con el texto exacto, nombre escrito, hora del servidor, IP, user agent,
  SHA-256 de los bytes exactos del documento (inmutable: una versión nueva es un envío nuevo),
  eventos append-only y la **constancia de conformidad** en PDF en el legajo.
- El empleado puede **rechazar** con motivo.
- Empresa (`documents:edit`): enviar a uno o muchos, ver el estado por firmante, recordar (con
  límite), cancelar, bajar el original y la constancia. `documents:view`: ver el estado.
- La marca manual queda solo como `signed_offline` (firmado en papel), con escaneo obligatorio
  y auditoría.
- Conservación: los firmados y las constancias no se borran con la baja del empleado; el
  borrado de empresa (B10) los incluye en el export.

## Estado actual (con B3 y B4)

- `documents` y `document_recipients` (B3) guardan el documento (PDF en el bucket privado),
  los destinatarios y su estado (`pending`, `signed`, `cancelled`).
- **Hoy se firma "a mano":** alguien con `documents:edit` marca el destinatario como firmado
  (`mark_document_signed`). No hay prueba de nada. B6 elimina esa función.
- El recordatorio ya manda un mail real (B4), pero el botón lleva a `/dashboard`, donde el
  empleado no puede entrar. B6 lo cambia por el link de firma.
- Los textos de precios y de la landing hablan de "firma digital": hay que cambiarlos por
  "conformidad con firma electrónica" (textos de marketing y legales, B10).

## Marco legal (notas para tu abogado; el diseño no depende de su respuesta)

- **Firma digital** (certificador licenciado, Ley 25.506): se presume auténtica e íntegra.
  **Firma electrónica** (lo que hace HUMA): si alguien la desconoce, quien la invoca tiene que
  probarla. Por eso B6 junta y guarda evidencia (ver `B6-DESIGN.md` §1) y lo dice con
  honestidad: el link y el código llegan a la misma casilla; el código prueba el control de esa
  casilla al momento de firmar, no es un segundo factor independiente.
- **Recibos de sueldo:**
  - La Res. 346/2019 permite recibos digitales **firmados digitalmente** por el empleador. En
    el modelo de B6 esa firma digital la pone el sistema de liquidación del cliente; HUMA solo
    registra la conformidad (o el rechazo) del empleado.
  - La Ley 27.802 (marzo 2026) admite firma "digital o electrónica" como constancia de entrega
    y fija la conservación en 2 años (laboral) y 10 años (previsional).
  - Cómo conviven las dos normas **no está confirmado**: pregunta para tu abogado antes de
    comunicar que la conformidad de HUMA reemplaza la firma del recibo en papel.
- Textos que tiene que revisar el abogado (quedan como BORRADOR en el código): el texto de
  consentimiento, el pie de la constancia y el aviso de datos de la página pública.
- Plazos de conservación y qué pasa con los firmados si la empresa se va (hoy: se exportan y
  no se borra nada automáticamente).

## Decisiones técnicas (vinculantes; detalle en `B6-DESIGN.md`)

1. **Sin proveedor.** Tablas propias: `signature_links` (token, mail y SHA-256 al emitir,
   código de un solo uso), `signature_events` (append-only) y `signature_consents` (texto
   exacto y nombre escrito). `document_recipients.status` es la única fuente de verdad
   (`pending | signed | declined | cancelled | signed_offline`).
2. **Solo el servidor marca "firmado"**, desde la RPC pública `signature_sign` (service role,
   token + código verificado + documento visto + SHA-256 igual). La marca manual solo como
   `signed_offline` con escaneo y dos permisos.
3. **Código de 6 dígitos derivado** (HMAC de un nonce con `LINK_SIGNING_SECRET`): nunca está
   en la cola de mails ni en claro en la base. 10 minutos, 5 intentos, límites por link e IP.
4. **Un GET nunca cambia nada** (escáneres de links tipo Outlook Safe Links): ver el
   documento, pedir el código, firmar y rechazar son POST con clic.
5. **Documento inmutable** desde el envío; el SHA-256 se compara en la misma transacción de
   la firma.
6. **Constancia** generada en el Worker con `pdf-lib` solo con datos de la base, guardada como
   archivo inmutable en el legajo; si falla, el cron la reintenta (idempotente). Verificar
   primero el CPU en Workers Free.
7. **Conservación:** sin borrado físico de empleados; estados terminales y eventos
   inmutables; export de B10 con eventos, consentimientos y archivos.

## Enfoque descartado: proveedor de firma (opción futura)

El plan anterior proponía un proveedor externo (DocuSign, Dropbox Sign, ZapSign, Signaturit,
Adobe Sign) con interfaz `SignatureProvider`, webhooks con "fetch to verify" y descarga del
PDF firmado y su audit trail. **Se descarta** por decisión del usuario (costo, dependencia y
porque alcanza con firma electrónica para la conformidad). Queda como opción futura, al igual
que la **firma digital** con un certificador licenciado (Encode, Lakaut, Box Custodia,
Digilogix: sin API pública documentada de firma remota; requeriría un acuerdo comercial). Si
se retoma, entra como otro método de firma (`B6-DESIGN.md` §13) con su propia tabla, la ruta
`/api/webhooks/esign/<proveedor>` y los secrets `ESIGN_*`; nada de eso se construye ahora.

## Tareas

| Tarea                                                                                                                                                                                                                                                      | Esfuerzo        |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| **T0. Contrato:** `docs/B6-DESIGN.md` y este archivo.                                                                                                                                                                                                      | alto            |
| **T1. Migración y pgTAP:** enums, cambios a `documents` / `document_recipients` / `employee_files` / `stored_files` / `email_outbox`, tablas nuevas, RPCs de empresa y públicas, render y automatización de B4, tests 34 a 36 y ajuste de 12 y 15.         | alto (no bajar) |
| **T2. Servidor y página pública `/sign/$token`:** server functions, código OTP, constancia PDF, mails, cron de constancias, export de B10.                                                                                                                 | alto            |
| **T3. Pantalla de Documentos:** "Enviar para conformidad", estado por firmante, eventos, recordar, reenviar link, cancelar, descargas, "Registrar firma en papel".                                                                                         | medio           |
| **T4. Prueba de punta a punta** con stack privado y Mailpit: dos firmantes (uno firma, otro rechaza), código incorrecto, recordatorio con límite, cancelación, GET repetido sin efectos, POST sin código rechazado, firma en papel, tres perfiles, export. | medio           |
| **T5. Revisión de seguridad** (dos agentes): (1) token, código, rate limits, estados y TOCTOU; (2) archivos, constancia, permisos, conservación y qué ve cada rol.                                                                                         | alto (no bajar) |
| **T6. Cierre:** staging, smoke test como admin (detrás de Access), docs.                                                                                                                                                                                   | coordinador     |

## Decisiones tuyas

| Decisión                                                                             | Para                  |
| ------------------------------------------------------------------------------------ | --------------------- |
| Texto de consentimiento y pie de la constancia (con tu abogado)                      | antes del lanzamiento |
| Si la conformidad de HUMA alcanza para recibos de sueldo (con tu abogado)            | antes de ofrecerlo    |
| Plazos de conservación y su aplicación automática                                    | B10                   |
| Workers Paid si la constancia excede el CPU del plan gratis (lo mide T2)             | T2                    |
| Cambiar "firma digital" por "conformidad con firma electrónica" en landing y precios | B10                   |
