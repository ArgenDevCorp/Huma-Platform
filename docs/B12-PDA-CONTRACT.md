# C02 · Contrato propuesto de evaluaciones externas

Sección para incorporar a `docs/B12-DESIGN.md`. A05–A08 y A10–A12 pueden trabajar con el contrato interno y los datos sintéticos. A09 requiere documentación autorizada y evidencia de sandbox antes de habilitar PDA real.

## Matriz de capacidades

| Capacidad | Evidencia pública de Teamtailor | Contrato propuesto para HUMA | Evidencia exigida para A09 |
|---|---|---|---|
| Catálogo | La instalación permite configurar secciones del informe. | `listAssessments` devuelve código opaco, etiqueta, campos requeridos y configuración soportada por conexión. | **Pendiente de proveedor** · endpoint o configuración manual admitida, códigos, idioma y versión. |
| Autenticación | Usa usuario de integración y clave generada para Teamtailor con validación. | El adaptador recibe la referencia de credencial de la conexión y la resuelve en servidor. | **Pendiente de proveedor** · credenciales HUMA por entorno, alcance, expiración, rotación y revocación. |
| Campos | La guía pide nombre, apellido y correo. | El fake requiere esos tres campos. HUMA valida antes de encolar y transmite solo los campos acordados. | **Pendiente de proveedor** · obligatoriedad, formato, idioma, consentimientos y restricciones de prueba. |
| Invitación | Se puede disparar al entrar a una etapa. | El comando manual y la acción por etapa comparten `request`. En el fake, la aceptación confirma el envío de una invitación simulada. | **Pendiente de proveedor** · quién envía, qué confirma la respuesta, plantilla, vigencia y reemisión. |
| ID externo | La guía describe la ficha de candidato. | Guardar `externalRequestId` opaco y único dentro de la conexión, con referencia idempotente de HUMA propia de cada intento. | **Pendiente de proveedor** · identificador estable, alcance, eco de referencia y búsqueda por referencia cuando se pierde la respuesta. |
| Entrega de resultado | El resultado aparece en la ficha tras completar. | Aceptar un resultado normalizado mediante callback autenticado o consulta autorizada. Correlacionar por conexión y solicitud. | **Pendiente de proveedor** · callback o polling, esquema, identidad de evento, firma, protección contra repetición, límites y ejemplos. |
| Estados | La guía muestra `Sent`, `Completed`, `Pending` por evaluación inválida con repetición y `Failed`. | `queued`, `sent`, `completed`, `failed`, `cancelled`. Conservar código externo cuando permita diagnosticar. Un resultado inválido solo habilita las acciones acordadas. | **Pendiente de proveedor** · códigos, semántica, transiciones, terminalidad y conducta de la repetición. |
| Reintentos | La guía documenta nueva invitación ante evaluación inválida en Teamtailor. | Un timeout ambiguo pone el intento en conciliación. Reenviar solo ante evidencia autorizada de que es seguro o con garantía explícita de idempotencia. | **Pendiente de proveedor** · garantías y ventana de idempotencia, errores definitivos, consultas, consistencia, política de reintentos y escalamiento. |
| Créditos | Sin evidencia en la guía consultada. | Fake con un cargo por aceptación del intento. Conciliar antes de repetir un envío incierto. | **Pendiente de proveedor** · punto de consumo, reversos, duplicados, reportes de saldo y conciliación. |
| PDF | La ficha permite ver y descargar un PDF al completar. | Guardar una referencia opaca de informe. Autorizar acceso por empresa, postulación y permiso específico. | **Pendiente de proveedor** · obtención, vigencia, permisos, URLs, revocación, retención y condiciones de copia. |
| Eliminación | Sin evidencia en la guía consultada. | Conservar trazas técnicas mínimas según retención. Purgar referencias según la política HUMA e impedir que una entrega posterior recree datos eliminados. | **Pendiente de proveedor** · alcance de borrado, operación o canal, plazo, confirmación y cobertura de informes, copias y respaldos. |

Fuentes. [Tareas B12 A05–A12](../outputs/B12-tareas-piloto-api-pda.md) · [Plan B12](../outputs/B12-plan-de-ejecucion.md) · [Guía pública PDA para Teamtailor](https://ttsupportintegration.pdaprofile.com/).

## Interfaz simulada

- `listAssessments(connectionId)` y `validateConfig(connectionId, assessmentKey, config)` exponen y validan las opciones de la conexión. A05 autoriza y guarda las reglas.
- `dispatch(connectionId, attemptId, assessmentKey, candidate)` devuelve `accepted(externalRequestId)`, `rejected(reason)` o `unknown(reason)`. `candidate` contiene `firstName`, `lastName` y `email`. `attemptId` queda estable al repetir el mismo intento. Cualquier repetición intencional requiere un intento explícito.
- `reconcile(connectionId, attemptId, externalRequestId?)` devuelve `accepted`, `completed`, `rejected`, `confirmedAbsent` o `unknown`. `confirmedAbsent` requiere certeza suficiente de que repetir no duplica envío ni crédito. Una búsqueda temporalmente vacía se representa como `unknown`. Antes de reintentar volver a comprobar precondiciones.
- `getReportRef(connectionId, externalRequestId)` devuelve `{reportRef}` del resultado válido completado. HUMA aplica el permiso de resultados antes de resolverlo. IDs y referencias se tratan como opacos.
- El callback normalizado incluye `eventId`, `externalRequestId`, `occurredAt`, `state` y `reportRef?`. La conexión se determina con la configuración autenticada del receptor. Si el callback llega antes de conocer el ID externo, conservar temporalmente la entrega autenticada en recepción y resolverla por referencia de intento validada o tras conciliación. Seguridad de transporte a definir en A08.
- Un intento incierto conserva el estado `queued` con `dispatchState=awaiting_reconciliation`. A07 lo excluye de redespacho automático y permite consulta programada. La transición autorizada a `completed`, el registro de recepción aplicado y el evento durable `assessment.completed` se escriben atómicamente. Las entregas tardías o repetidas no duplican el evento ni revierten un estado terminal. El log operativo usa IDs técnicos y códigos de motivo.

## Guion de fixtures

Usar reloj inyectado desde `2030-01-10T12:00:00Z`, la conexión `conn-a` de `org-a`, el catálogo `assessment-demo` y el candidato Ficticia Prueba, `candidata@example.invalid`. Usar `conn-b` de `org-b` como control de aislamiento. Las letras de cada caso distinguen IDs entre fixtures.

| Caso | Entradas y pasos | Resultado verificable |
|---|---|---|
| Envío confirmado | Solicitar `app-a` manualmente y repetir por reentrada de etapa. Ejecutar el worker sobre `attempt-a`. Fake devuelve `accepted(ext-a)`. | Una solicitud, un intento, una invitación y un cargo simulado. HUMA registra `sent` con `ext-a`. |
| Envío incierto | Enviar `attempt-b` para `app-b`. Fake registra `ext-b` y cobra una vez antes de devolver timeout. Ejecutar otro ciclo del worker y consultar por `attempt-b`; primero devolver `unknown` y luego `accepted(ext-b)`. | Se muestra conciliación y no vuelve a despachar. Al recuperar el ID pasa a `sent`. Una invitación y un cargo. Variante con ausencia confirmada y sin cargo permite repetir con el mismo intento. |
| Resultado repetido | Partir de `sent/ext-c`. Ingresar `evt-c1` con `completed/report-c` dos veces y luego `evt-c2` con el mismo resultado. Probar también `ext-c` desde `conn-b`. | Primera entrega completa, repetición exacta se deduplica y la siguiente no altera el terminal. Una referencia y un evento `assessment.completed`. La conexión ajena no modifica ni lee `conn-a`. |
| Resultado tardío | Partir de `sent/ext-d`. Avanzar el reloj un día y entregar callback recién autenticado para un resultado tardío. Luego entregar un `sent` anterior, y en una variante entregar la primera finalización tras `cancelled`. | La solicitud activa completa una vez. El `sent` atrasado no retrocede el estado. En la variante cancelada se conserva `cancelled` y no se incorpora informe ni se publica completado. Probar aparte el rechazo por autenticación vencida según A08. |

## Solicitud técnica para el responsable de la integración

Compartir la documentación de integración autorizada para HUMA y el procedimiento para habilitar una cuenta aislada de sandbox. Incluir los contratos y ejemplos de las once capacidades de la matriz, especialmente el caso en que la invitación se procesa y se pierde la respuesta. Indicar cómo consultar por referencia propia, confirmar el consumo y distinguir «aún no visible» de «no enviado». Adjuntar ejemplos sintéticos de confirmación, resultado válido e inválido, duplicado y entrega fuera de orden, y el procedimiento para probar informe, rotar credenciales y verificar el borrado. Confirmar límites, responsabilidades de soporte y condiciones de uso de datos entre ambas partes.

La solicitud queda preparada para el responsable autorizado. La evidencia de cierre de A09 incluye una versión del contrato, resultados reproducibles en sandbox de los escenarios críticos y conformidad operativa sobre soporte, créditos, acceso al informe y eliminación.
