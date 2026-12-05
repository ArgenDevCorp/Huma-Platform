# B6. Firma electrónica con proveedor

**Objetivo:** que un documento enviado desde HUMA se firme de verdad con un proveedor de firma.
El estado "firmado" lo pone **solo** la confirmación del proveedor, y el PDF firmado y su
constancia (audit trail) quedan guardados en el legajo.

**Depende de:** B3 (documentos y archivos), B4 (mails, webhooks y cron) y **una decisión legal
tuya con tu abogado** (abajo). B7 si la firma se cobra por plan o por documento.
**Rama:** `feat/b6-esignature`.

Este bloque está lejos: arranca con una tarea de **contrato** (T0) contra el código del momento.
Datos de proveedores y normas, con link, en
[`fuentes-externas.md`](./fuentes-externas.md#firma-electrónica-b6).

## Estado actual (con B3)

- Las tablas `documents` y `document_recipients` (B3) guardan el documento (PDF en el bucket
  privado), los destinatarios y su estado (`pending`, `signed`, `cancelled`), con `sent_on`,
  `signed_on` y `reminded_at`. `documents.external_ref` es único por empresa y está libre para
  el id del proveedor.
- **Hoy se firma "a mano":** alguien con `documents:edit` marca el destinatario como firmado
  (`mark_document_signed`). No hay prueba de nada.
- El recordatorio abre Gmail (B4 lo reemplaza por un mail real).
- Los textos de precios y de la landing hablan de firma digital de documentos.

## Marco legal (para decidir con tu abogado, no con un agente)

- **Firma digital** (certificador licenciado, Ley 25.506): se presume auténtica. **Firma
  electrónica** (la de DocuSign y similares): si alguien la desconoce, quien la invoca tiene que
  probarla. Para la mayoría de los documentos laborales internos alcanza con la electrónica,
  pero lo decide tu abogado.
- **Recibos de sueldo:**
  - La Res. 346/2019 permite recibos digitales **firmados digitalmente**.
  - La Ley 27.802 (marzo 2026) admite firma "digital o electrónica" como constancia de entrega
    y fija la conservación en 2 años (laboral) y 10 años (previsional).
  - Cómo conviven las dos normas **no está confirmado**: es la pregunta central para tu abogado
    antes de ofrecer recibos firmados.
- No se encontró una API pública documentada de firma remota en los certificadores licenciados
  (Encode, Lakaut, Box Custodia, Digilogix). Ofrecer **firma digital** hoy implicaría un acuerdo
  comercial con alguno de ellos.

**Decisión:** qué tipos de documento se firman con firma electrónica, cuáles (si alguno)
necesitan firma digital, y si HUMA ofrece recibos de sueldo firmados en el lanzamiento o
después.

## Decisiones técnicas (vinculantes para el contrato)

1. **Interfaz de proveedor** (`SignatureProvider`) con `createEnvelope`, `getStatus`,
   `downloadSigned`, `downloadAuditTrail`, `remind` y `cancel`. El primer proveedor se elige por
   precio, idioma español y webhooks firmados. Los demás se pueden sumar después.
2. **Preferir proveedores con webhooks firmados** (DocuSign o Dropbox Sign usan HMAC). **Con
   cualquier proveedor, el webhook es solo un aviso:** antes de cambiar nada, el servidor consulta
   el estado del sobre a la API del proveedor ("fetch to verify"). Así un webhook falso no puede
   marcar nada como firmado, aunque el proveedor no firme sus webhooks (ZapSign, Signaturit,
   Adobe Sign).
3. **Solo el servidor marca "firmado".** La función manual `mark_document_signed` queda solo
   para documentos firmados **en papel**: estado nuevo `signed_offline`, con el escaneo subido
   como archivo obligatorio y auditoría. Los documentos enviados por el proveedor no se pueden
   marcar a mano.
4. **Al completarse:** el servidor descarga el PDF firmado y la constancia, los guarda como
   archivos nuevos e inmutables en el bucket de B3 (en el legajo de cada destinatario, categoría
   del documento), y recién ahí marca `signed`. Todo es idempotente: el mismo evento dos veces
   no duplica archivos.
5. **Quién manda el mail de firma:** por defecto, el proveedor (desde su dominio, con su
   validación de identidad por mail). Opción: firma embebida en HUMA con el link que genera el
   proveedor en el momento, enviado por B4. La opción embebida es más trabajo y depende del
   proveedor.
6. **Conservación:** los documentos firmados no se borran con la baja del empleado ni con
   pedidos de borrado mientras corra el plazo legal (por ejemplo, 2 y 10 años para recibos). El
   borrado de una empresa (B10) tiene que respetar ese plazo o exportarlo al cliente. **Decisión
   con tu abogado.**
7. **El webhook** va en una ruta propia (`/api/webhooks/esign/<proveedor>`) fuera de Access
   (mismo patrón que B4), con verificación de firma si existe, deduplicación por id de evento y
   respuesta rápida. El trabajo pesado (descargar y guardar) se hace después, desde una cola o el
   cron.

## Modelo de datos (borrador para la T0)

```text
signature_requests   id, organization_id, document_id, provider, provider_envelope_id
                     (unique por proveedor), status (draft | sent | completed | declined |
                     voided | expired | error), sent_at, completed_at, created_by
signature_signers    id, organization_id, request_id, recipient_id (document_recipients),
                     provider_signer_id, status, signed_at, declined_reason
signature_events     id, provider, provider_event_id unique, request_id, type, received_at,
                     processed_at
document_recipients  + status 'signed_offline' y 'declined'; signed_file_id,
                     audit_file_id (FK compuestas a stored_files)
```

Los secrets del proveedor (`ESIGN_API_KEY`, `ESIGN_WEBHOOK_SECRET`) van en el Worker, por el
paso de secrets generalizado en B4.

## Tareas

| Tarea                                                                                                                                                                                                                        | Esfuerzo        |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| **T0. Contrato y elección de proveedor:** comparar 2 o 3 proveedores en su sandbox (crear sobre, firmar, webhook, descargar firmado y constancia); escribir `docs/B6-DESIGN.md` con el elegido y los archivos de cada tarea. | alto            |
| **T1. Migración y pgTAP** (en paralelo con T2): tablas, estados nuevos, la marca manual limitada a `signed_offline` con archivo obligatorio, RPCs para el servidor (service role) que marcan por evento verificado.          | alto (no bajar) |
| **T2. Adaptador del proveedor y webhook** (en paralelo con T1): interfaz, implementación, verificación de firma, "fetch to verify", procesamiento idempotente, guardado de PDF y constancia por la capa de B3.               | alto            |
| **T3. Pantalla de Documentos:** "Enviar para firma", estado por firmante, recordatorio y cancelación por el proveedor, descarga del firmado y la constancia, carga de "firmado en papel".                                    | medio           |
| **T4. Prueba de punta a punta** con el sandbox del proveedor: dos firmantes, uno firma y otro rechaza, recordatorio, cancelación, webhook repetido, webhook falso.                                                           | medio           |
| **T5. Revisión de seguridad** (dos agentes): (1) webhook, verificación y estados; (2) archivos firmados, permisos, conservación y qué ve cada rol.                                                                           | alto (no bajar) |
| **T6. Cierre:** staging con el sandbox, y el cambio a producción del proveedor cuando tengas el contrato.                                                                                                                    | coordinador     |

## Decisiones tuyas

| Decisión                                                               | Para |
| ---------------------------------------------------------------------- | ---- |
| Tipos de documento y tipo de firma de cada uno (con tu abogado)        | T0   |
| Recibos de sueldo firmados: sí o no en el lanzamiento (con tu abogado) | T0   |
| Proveedor (después de la comparación de T0) y plan                     | T0   |
| Mail de firma del proveedor o firma embebida en HUMA                   | T0   |
| Cómo se cobra la firma (incluida en el plan o por documento, B7)       | B7   |
