# N16 · Correo de entrevista

Las migraciones 13 y 14 registran el tipo `recruiting_interview` y conectan las revisiones de N14 con el outbox B4. El correo queda desactivado por organización hasta que exista una fila en `private.recruiting_interview_mail_settings`. La agenda local funciona sin esa fila. Este lote cubre los avisos al candidato por creación, reprogramación y cancelación.

## Contrato de entrega

- Al confirmar una revisión, se encola dentro de la misma transacción con identificadores, hora, duración, estado y fecha de revisión. La clave `recruiting.interview:{id}:{version}:candidate` deduplica la operación. Si falta correo, la cita permanece local. Si B4 rechaza por cuota, la cita se confirma y la revisión queda identificada en auditoría para resolución operativa. El agotamiento de cuota aún no tiene reencolado automático.
- La identidad privada conserva la dirección organizadora y la del candidato para que sigan siendo iguales durante la cita. Mientras el piloto o el envío estén deshabilitados, el worker suprime entregas pendientes. También suprime revisiones superadas y direcciones cambiadas. Un cambio de destinatario u organizador necesita un flujo explícito de cancelación e invitación que queda pendiente.
- Tras pasar las guardas B4, el worker materializa el texto, HTML, identidad remitente y bytes de calendario antes de enviar. Los reintentos leen esa copia. La purga de la dirección o del outbox elimina el payload. El sandbox conserva la copia de texto sin ejecutar el transporte.
- La invitación y la reprogramación usan `REQUEST`. La cancelación usa `CANCEL`. Las tres conservan el UID de la cita y envían una secuencia incremental con fechas UTC. El remitente configurado para Resend debe coincidir con `no-reply@EMAIL_FROM_DOMAIN`.

## Verificación para habilitación

- Ejecutar las pruebas pgTAP y probar en el stack local con una organización ficticia y transporte Mailpit. Confirmar que el adjunto llega en el aviso inicial, actualización y cancelación, y que el sandbox conserva el texto.
- Verificar el comportamiento MIME y de revisión en un cliente calendario con el proveedor autorizado. Registrar la ventana de idempotencia del proveedor antes de habilitar el flujo. Una respuesta incierta fuera de la ventana requiere conciliación operativa.
- Confirmar que la retención de postulaciones elimina la identidad de calendario al borrar la entrevista. Estos avisos siguen las guardas de entrega existentes en B4.

Referencias. [iCalendar](https://www.rfc-editor.org/rfc/rfc5545) · [iTIP](https://www.rfc-editor.org/rfc/rfc5546)
