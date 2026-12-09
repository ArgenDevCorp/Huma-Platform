# B12 A05 · Persistencia de evaluaciones simuladas

Las tablas `private.recruiting_assessment_connections`, `private.recruiting_assessment_catalog` y `private.recruiting_assessment_requests` aíslan datos por empresa. La organización requiere `enabled` y `assessments_enabled`. El segundo flag, las conexiones nuevas y las entradas nuevas de catálogo parten deshabilitados. Esta migración admite proveedor `simulator` y entorno `sandbox`. Las operaciones de conexión y catálogo quedan reservadas a la configuración interna de la prueba.

| Función | Autorización y resultado |
| --- | --- |
| `public.recruiting_request_assessment(p_org uuid, p_job uuid, p_application uuid, p_connection uuid, p_assessment_key text) → jsonb` | Sesión con `recruiting:edit` y edición de vacante. Una nueva solicitud requiere aplicación activa, conexión activa y evaluación habilitada. Repetir la combinación aplicación/conexión/evaluación devuelve la existente, aunque se haya pausado la conexión. |
| `public.recruiting_get_assessment(p_org uuid, p_job uuid, p_application uuid, p_request uuid) → jsonb` | Sesión con `recruiting:view` y lectura de la vacante. Ausencia y alcance indebido de un recurso devuelven `P0002 not_found`. |
| `public.recruiting_update_assessment(p_connection uuid, p_request uuid, p_status text, p_dispatch_state text, p_external_request_id text default null, p_report_ref text default null) → jsonb` | Solo `service_role`. La solicitud debe pertenecer a la conexión. Devuelve los mismos metadatos y `changed`. El Worker comprueba autenticidad y correlación antes de invocar este comando. Una conexión pausada acepta conciliación de solicitudes anteriores. |

Metadatos `id`, `job_id`, `application_id`, `connection_id`, `assessment_key`, `status`, `dispatch_state`, `version`, `created_at`, `updated_at` y `has_report`. Los identificadores externos y referencias de informes son opacos y quedan en la tabla privada. El RPC de lectura carece de acceso al informe. La autorización específica para resolver un informe se agrega en su flujo.

El estado inicial es `queued/ready`. Un resultado incierto usa `queued/awaiting_reconciliation`. Volver a `ready` exige previamente confirmar ausencia del envío en el Worker. `sent`, `completed`, `failed` y `cancelled` usan `settled`. `sent` y `completed` exigen ID externo. `completed` exige además referencia opaca de informe. El ID externo conocido es inmutable. Una actualización equivalente conserva la versión y los estados terminales permanecen estables ante entregas tardías. `completed_at` y `completion_event_id` se escriben en la misma transacción que la primera aceptación del resultado y quedan disponibles para su futura publicación.

La gestión de credenciales reales, las reglas por etapa, la autenticación de callbacks y la publicación de eventos requieren sus propios flujos.

# B12 A07 · Lease SQL del simulador

La API del Worker está disponible solo para `service_role`. El partner y el navegador carecen de permisos para reclamar o asentar solicitudes.

- `public.recruiting_claim_assessments(p_limit integer default 10, p_lease_seconds integer default 60)` devuelve `request_id uuid, organization_id uuid, connection_id uuid, assessment_key text, operation text, external_request_id text, lease_token uuid, lease_until timestamptz`. Acepta 1–50 filas y leases de 5–600 segundos. El ID de solicitud es también el ID de intento estable para el simulador. No devuelve datos del candidato.
- `public.recruiting_settle_assessment(p_request uuid, p_connection uuid, p_lease_token uuid, p_status text, p_dispatch_state text, p_external_request_id text default null, p_report_ref text default null, p_retry_after_seconds integer default 60)` devuelve JSON de A05 con `changed`, o `null` si perdió el lease. Acepta reintento diferido entre 5 segundos y un día.
- La reclamación bloquea filas con `SKIP LOCKED`. Requiere los flags de empresa. Antes de devolver `dispatch`, escribe `queued/awaiting_reconciliation` y actualiza la versión. Un lease vencido recupera trabajo como `reconcile`, aunque haya fallado el Worker antes de confirmar el resultado. Solo se reclama `dispatch` con conexión activa y evaluación habilitada.
- Una solicitud `sent` puede reclamarse para consultar resultado mediante `reconcile`. Aún puede conciliarse con la conexión pausada. Tras un resultado incierto, se programa la próxima consulta. Volver de conciliación a `queued/ready` exige evidencia del simulador de que no aceptó el envío.
- Asentar verifica conexión, token, vencimiento y versión. Si un callback cambió la solicitud mientras estaba reclamada, el Worker pierde el CAS. Un asentamiento deja el estado y la liberación del lease en la misma transacción. El Worker comprueba el vencimiento antes de cualquier operación externa y conserva el ID de intento. Una solicitud terminal queda fuera de la cola.

La prueba pgTAP deja vencer el lease de forma controlada y comprueba la recuperación. La función no registra ni activa cron. Los datos de prueba no identifican personas reales. El run de dos sesiones concurrentes queda para el smoke integrado.
