# B12 F3 · Contrato inicial de API y proveedores

## API pública v1

Las credenciales servidor a servidor se emiten por empresa y entorno. El secreto se muestra una vez. Persistir identificador, hash, scopes, vencimiento y estado de revocación. El tenant se obtiene de la credencial, nunca de un ID indicado por el cliente. Cada endpoint comprueba el recurso y su pertenencia a la credencial antes de operar. Aplicar límites por clave y usar `429` con `Retry-After`. Las rutas públicas de Carreras tienen su propio contrato anónimo.

| Ruta                                                          | Scope                | Respuesta                                                                                                                            |
| ------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/v1/jobs`                                            | `jobs:read`          | Listado de vacantes paginado. Incluye ID, título, estado, versión y fechas permitidas.                                               |
| `GET /api/v1/jobs/{jobId}/stages`                             | `jobs:read`          | Etapas autorizadas con ID estable, nombre, tipo y orden.                                                                             |
| `GET /api/v1/applications`                                    | `applications:read`  | Postulaciones visibles, con contacto solo mediante el permiso específico que apruebe el contrato final. Los CVs no se exponen en v1. |
| `POST /api/v1/applications`                                   | `applications:write` | `201` al registrar o registrar el resultado de una repetición equivalente.                                                           |
| `POST /api/v1/applications/{applicationId}/stage-transitions` | `applications:move`  | `200` con etapa y versión confirmadas. Requiere versión previa.                                                                      |
| `POST /api/v1/applications/{applicationId}/assessments`       | `assessments:write`  | `202` con ID de solicitud. Solo conexiones habilitadas y autorizadas para esa vacante.                                               |
| `GET /api/v1/assessments/{assessmentId}`                      | `assessments:read`   | Estado de una solicitud autorizada. Los enlaces de informes quedan restringidos al mecanismo de resultados acordado.                 |

Los listados usan `data` y `next_cursor`. Usar cursores opacos con orden descendente de fecha más ID, límite inicial 25 y máximo 100. Validar filtros antes del acceso a datos. Los errores usan `{ "code": "conflict", "request_id": "…" }`. `401` identifica credencial inválida o revocada, `403` scope faltante, `404` recurso fuera de alcance o ausente, `409` conflicto, `422` entrada inválida y `429` tasa. Todas las escrituras aceptan `Idempotency-Key`. Una clave ligada a otra huella de cuerpo en la misma operación devuelve `409`. Una repetición equivalente recupera status y respuesta previos. No registrar campos de candidato ni credenciales en logs.

## Eventos y proveedores

El webhook saliente contiene `event_id`, `event_type`, `schema_version`, `occurred_at` e identificadores opacos. Eventos iniciales `application.created`, `application.stage_changed`, `assessment.completed`, `offer.accepted` y `hire.confirmed`. Registrar evento y estado de negocio juntos, y entregar con lease y reintentos. Retransmitir el mismo ID ante timeout. Firmar por suscripción y separar la rotación del secreto de firma de las claves de API. El monitor devuelve referencia, resultado y contadores, sin payloads crudos ni secretos.

El adaptador de evaluación se selecciona por conexión. El comando interno crea primero la solicitud y el worker ejecuta el efecto externo. El simulador cubre éxito, timeout ambiguo, cierre tardío y entrega duplicada. Antes de repetir una operación que pueda consumir un crédito, conciliar con el resultado de la primera. Los callbacks deben verificarse y vincularse por conexión e ID externo antes de mutar solicitudes. Un evento tardío no reemplaza un resultado terminal. El contrato real de PDA se valida en sandbox conforme a `B12-PDA-CONTRACT.md`. Los ejemplos y tests usan cuentas, credenciales y candidatos ficticios.
