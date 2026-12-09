# B12 F2 · Portal de carreras y recepción de postulaciones

## Publicación

La vacante y su aviso público tienen estados independientes. `GET /careers/$orgSlug` lista avisos vigentes y `GET /careers/$orgSlug/$jobSlug` resuelve un aviso. Solo se devuelven datos publicados de la empresa, el aviso, las condiciones públicas y su vigencia. Una vacante `open` con el flag interno activo requiere también habilitación pública explícita de la empresa y publicación vigente. Borradores, avisos pausados y avisos cerrados devuelven el mismo estado que un recurso inexistente. La edición se autoriza por vacante. Las URLs usan slugs por empresa y una edición conserva el ID de la vacante.

## Captura y confirmación

- `POST /api/recruiting/public/$orgSlug/$jobSlug/apply` consume formulario multipart con `requestId` UUID, nombre, apellido, correo normalizado, versión de preguntas, versión de aviso de privacidad, aceptación, respuestas y PDF opcional. Omite todos los campos privados u operativos. Limitar la solicitud antes de parsear, reutilizar Turnstile, B3 y el rate limit de HUMA. La captura se registra en cuarentena y no modifica una ficha ya existente. Campos y tamaño se validan antes de iniciar el flujo.
- Responder `202` con estado `check_email` sin distinguir identidad nueva de existente. Una clave repetida con datos equivalentes reutiliza el resultado. Si cambia el formulario o el aviso antes de iniciar la captura, responder `409` con la última versión publicable. Un aviso cerrado devuelve `404`. Error de validación devuelto por campo, sin repetir datos sensibles. La captura queda disponible por 48 horas, con ese mismo límite para el enlace. Una reemisión valida el aviso, aplica rate limit e invalida el enlace anterior.
- `GET /careers/confirm/$token` solo presenta la confirmación. `POST /api/recruiting/public/confirm` consume el enlace mediante una transacción que revalida que el aviso sigue abierto, crea o vincula el candidato y crea o recupera su postulación. Repetir el POST válido devuelve el resultado anterior. El enlace se guarda como hash y la vista es `no-store`. Un clic automático de correo sobre el GET no cambia la postulación. Expiración o revocación llevan a reiniciar o reemitir sin revelar si existe un candidato.
- La postulación confirmada puede existir con CV en cuarentena. Solo `clean` admite descarga. Permitir el reemplazo desde un acceso nuevo y acotado a la postulación cuando exista descarte del PDF. Las preguntas excluyen datos sensibles, foto, edad y estado civil. El consentimiento para el banco de talento pertenece a un flujo separado.

## Ejemplos para componentes

| Escenario                                         | Respuesta de trabajo                    | Pantalla                                                               |
| ------------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------- |
| Primera captura aceptada o repetida correctamente | `202 {"status":"check_email"}`          | Revisá tu correo para confirmar.                                       |
| Cambió la versión publicada                       | `409 {"status":"form_changed"}`         | Volver a cargar preguntas y revisar los cambios.                       |
| Confirmación válida o ya registrada               | `200 {"status":"confirmed"}`            | Postulación confirmada.                                                |
| Enlace vencido o inválido                         | `404 {"status":"link_unavailable"}`     | Solicitar nuevo enlace o volver al aviso.                              |
| Aviso cerró entre captura y confirmación          | `409 {"status":"job_closed"}`           | Aviso cerrado. La captura no se convierte en postulación.              |
| Captcha, frecuencia o límite del archivo          | `422`, `429` o `413` con código estable | Mantener datos locales que se puedan conservar y ofrecer recuperación. |

La activación pública requiere verificar B10, escaneo, mail y pentest según el plan. El desarrollo y las pruebas usan flags explícitos en el stack local y datos ficticios.
