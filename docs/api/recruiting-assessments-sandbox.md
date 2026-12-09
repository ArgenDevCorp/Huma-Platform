# B12 A05 · Persistencia de evaluaciones simuladas

Las tablas `private.recruiting_assessment_connections`, `private.recruiting_assessment_catalog` y `private.recruiting_assessment_requests` aíslan datos por empresa. La organización requiere `enabled` y `assessments_enabled`. El segundo flag, las conexiones nuevas y las entradas nuevas de catálogo parten deshabilitados. Esta migración admite proveedor `simulator` y entorno `sandbox`. Las operaciones de conexión y catálogo quedan reservadas a la configuración interna de la prueba.

| Función | Autorización y resultado |
| --- | --- |
| `public.recruiting_request_assessment(p_org uuid, p_job uuid, p_application uuid, p_connection uuid, p_assessment_key text) → jsonb` | Sesión con `recruiting:edit` y edición de vacante. Una nueva solicitud requiere aplicación activa, conexión activa y evaluación habilitada. Repetir la combinación aplicación/conexión/evaluación devuelve la existente, aunque se haya pausado la conexión. |
| `public.recruiting_get_assessment(p_org uuid, p_job uuid, p_application uuid, p_request uuid) → jsonb` | Sesión con `recruiting:view` y lectura de la vacante. Ausencia y alcance indebido de un recurso devuelven `P0002 not_found`. |
| `public.recruiting_update_assessment(p_connection uuid, p_request uuid, p_status text, p_dispatch_state text, p_external_request_id text default null, p_report_ref text default null) → jsonb` | Solo `service_role`. La solicitud debe pertenecer a la conexión. Devuelve los mismos metadatos y `changed`. El Worker comprueba autenticidad y correlación antes de invocar este comando. Una conexión pausada acepta conciliación de solicitudes anteriores. |

Metadatos `id`, `job_id`, `application_id`, `connection_id`, `assessment_key`, `status`, `dispatch_state`, `version`, `created_at`, `updated_at` y `has_report`. Los identificadores externos y referencias de informes son opacos y quedan en la tabla privada. El RPC de lectura carece de acceso al informe. La autorización específica para resolver un informe se agrega en su flujo.

El estado inicial es `queued/ready`. Un resultado incierto usa `queued/awaiting_reconciliation`. Volver a `ready` exige previamente confirmar ausencia del envío en el Worker. `sent`, `completed`, `failed` y `cancelled` usan `settled`. `sent` y `completed` exigen ID externo. `completed` exige además referencia opaca de informe. El ID externo conocido es inmutable. Una actualización equivalente conserva la versión y los estados terminales permanecen estables ante entregas tardías. `completed_at` y `completion_event_id` se escriben en la misma transacción que la primera aceptación del resultado y quedan disponibles para su futura publicación.

A05 deja la base manual para el simulador. La gestión de credenciales reales, reglas por etapa, leasing de worker, autenticación de callbacks y publicación de eventos quedan en sus tareas de integración.
