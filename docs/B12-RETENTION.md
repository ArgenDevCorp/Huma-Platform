# N17 · Previsualización de retención

La configuración interna `private.recruiting_settings.retention_days` acepta de 1 a 3650 días de 24 horas. Sin plazo la organización queda fuera de la consulta. El acceso operativo de Selección y el plazo se administran por separado, para poder revisar datos de una empresa con el módulo apagado.

`private.recruiting_retention_preview(org, as_of, limit, after_expires_at, after_candidate)` se ejecuta por SQL con rol de servicio. Devuelve candidatos cuyo vencimiento llegó a `as_of`, sus postulaciones y sus CV vigentes o reemplazados. El vencimiento se calcula desde la actualización más reciente del candidato o sus postulaciones. Una postulación contratada, o activa en una vacante que no está cerrada ni archivada, excluye al candidato (ver la revisión 3 abajo). Los resultados contienen identificadores y fechas. El cursor usa los dos campos de la última fila `expires_at` y `candidate_id` con el mismo `as_of`. El límite por llamada va de 1 a 200.

## Inventario para exportación y baja

| Esquema   | Datos                                                                                                                                                                             | Alcance                                                                                                                                                  |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public`  | `recruiting_jobs`, `recruiting_stages`, `recruiting_job_team`, `recruiting_job_postings`                                                                                          | Empresa, configuración de vacante y publicación                                                                                                          |
| `public`  | `recruiting_candidates`, `recruiting_applications`, `recruiting_application_history`, `recruiting_application_notes`, `recruiting_interviews`, `recruiting_interview_evaluations` | Identidad ATS, historial, notas y evaluación bajo el alcance de la empresa                                                                               |
| `private` | `recruiting_settings`, `recruiting_application_add_requests`, `recruiting_events`, `recruiting_application_files`                                                                 | Configuración e identificadores operativos. Revisar cuáles corresponden al contrato de exportación antes de exponerlos                                   |
| B3        | `stored_files` de área `recruiting` y objetos del bucket `org-files`                                                                                                              | CV actual y reemplazados. La eliminación futura debe verificar la pertenencia, el vínculo y la ruta, y tratar la eliminación del objeto como recuperable |

Esta ficha entrega selección sin escrituras, sin cron ni cambios en exportación. Antes de cualquier limpieza efectiva se requiere revalidar estado y alcance en la transacción correspondiente, preservar el legajo vinculado y completar el inventario de las fases que se integren después.

## Desde la revisión del piloto (migración `20270123000900`)

- Sin plazo propio la empresa usa el plazo por defecto de **365 días**
  (`private.recruiting_default_retention_days()`); ya no hay "sin plazo = no se borra". Owners y
  admins eligen entre 30 y 3650 días en Configuración → Selección.
- Un candidato con una postulación activa **o contratada** nunca entra en la selección.
  Desde la revisión 3 (migración `20270123001200`), una postulación que quedó activa en una
  vacante cerrada o archivada ya no lo retiene: cerrar una vacante no cambia sus postulaciones y
  una vacante cerrada no se reabre, así que esas personas quedaban para siempre. Su plazo corre
  desde el último cambio de la vacante (el cierre).
- `public.recruiting_purge_expired(limit)` (solo rol de servicio) borra los candidatos vencidos
  de todas las empresas que usaron Selección, con el piloto prendido o apagado. Sus
  postulaciones, historial, notas, entrevistas, respuestas del formulario y filas de CV se van
  en cascada; los objetos de CV pasan a `private.recruiting_object_trash`. El cron
  `recruiting.purge_expired` corre todos los días a las 04:23 UTC y vacía la papelera solo con
  los objetos que Storage confirmó. La auditoría guarda cantidades, nunca datos.
- Pedidos de una persona por correo: `public.recruiting_subject_export` y
  `public.recruiting_subject_delete` (owners y admins) cubren todas sus filas de candidato.
- Revisión 3: el borrado (pedido o purge) también cancela los mails de Selección en cola para
  esa persona y borra destinatario y parámetros de los ya enviados en `email_outbox` (y el
  payload de entrevista). El purge toma los mismos locks por correo que la confirmación pública
  y vuelve a validar antes de borrar. La exportación entrega cada respuesta con su pregunta y el
  texto del aviso aceptado. Con el piloto apagado, owners y admins siguen viendo los pedidos de
  datos mientras la empresa tenga datos de Selección.
