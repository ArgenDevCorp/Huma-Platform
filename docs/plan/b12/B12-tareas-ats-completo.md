# B12 · Tareas para completar el ATS

[Plan de ejecución y prompt común](./B12-plan-de-ejecucion.md) · [Pantallas y recorridos](./B12-UX-UI-pantallas.md) · [Tareas del piloto, portal y API/PDA](./B12-tareas-piloto-api-pda.md)

Cada ficha tiene un dueño, archivos exclusivos y una salida verificable. Antes de asignar F4, F5 o F6, el coordinador congela los comandos, esquemas y pantallas de la fase en `docs/B12-DESIGN.md`. Registrar el orden de migraciones, los estados de cada pantalla y el inventario de exportación y baja. Las tareas con varias superficies se despachan como fichas hijas con archivos exclusivos. Los agentes siguen trabajando con esfuerzo bajo. Las revisiones `Q01–Q03` se aplican a estas fases y cualquier habilitación pública exige evidencias de los endpoints que la fase incorpora.

## F4 · Requisiciones, operación y ofertas

### V01 · Solicitud, cupos y flujo de aprobación

- **Depende de** N18, A01.
- **Entregar** requisición con área, sede, cupos, motivo, rango presupuestario y flujos de aprobación por plantilla. Snapshot de la cadena de aprobadores al enviar, con decisiones y comentarios auditados. Separar el esquema/visibilidad de los comandos de aprobación si supera dos días.
- **Archivos** migración `b12_v01_*.sql`, pgTAP y DTO en `src/lib/recruiting/requisitions.ts` si se despacha al dueño del dominio.
- **Aceptar si** un aprobador no asignado no actúa. El retiro o rechazo invalida decisiones pendientes. Reabrir una requisición inicia un ciclo explícito. La aprobación habilita crear la vacante dentro de los cupos aprobados.

### V02 · Bandeja de requisiciones y vínculo con vacantes

- **Depende de** V01, N11.
- **Entregar en fichas independientes** `V02-Comandos` es dueño de convertir en forma atómica una requisición aprobada en vacante, validar cupos entre vacantes vinculadas y preservar idempotencia. `V02-Pantallas` cubre bandeja, crear, enviar, aprobar, devolver y convertir desde R08/R09. La vacante conserva referencia a requisición y a su versión aprobada.
- **Archivos** `b12_v02_*.sql` y pgTAP para conversión, `src/components/recruiting/requisitions/**`, `src/lib/recruiting-requisitions.functions.ts`, `src/server/recruiting/requisition-ui*.ts`, `src/locales/{es,en}/atsRequisitions.ts`.
- **Aceptar si** un líder solicita, su aprobador decide y RR. HH. crea la vacante con los campos aprobados. Una confirmación repetida conserva el vínculo. La suma de cupos entre vacantes vinculadas respeta la requisición incluso con dos conversiones simultáneas.

### V03 · Kits de entrevista y evaluación estructurada

- **Depende de** N14.
- **Entregar** biblioteca de criterios, kits versionados, asignación por etapa, formulario por entrevistador y vista resumida según permisos. Conservar la versión usada para entender la evaluación histórica. Separar persistencia y UI si es necesario.
- **Archivos** migración `b12_v03_*.sql`, pgTAP, `src/server/recruiting/interview-kits*.ts`, `src/components/recruiting/interview-kits/**`, `src/locales/{es,en}/atsInterviewKits.ts`.
- **Aceptar si** cambiar un kit no modifica evaluaciones previas y un entrevistador no ve feedback ajeno antes del momento definido por el contrato.

### V04 · Tareas, recordatorios, ternas y operaciones masivas

- **Depende de** N13, A07.
- **Entregar en fichas independientes** `V04-Tareas` implementa asignación, recordatorios y notificaciones. `V04-Ternas` entrega selección interna y vista por autorización. `V04-Masivos` cubre la extensión de R03 con alcance de selección visible, previsualización, límite por lote, resultado por fila y reintento de fallas.
- **Archivos** RPC y pruebas de `b12_v04_*.sql`, `src/server/recruiting/{tasks,bulk,shortlists}*.ts`, `src/components/recruiting/{tasks,bulk,shortlists}/**`, locales asignados.
- **Aceptar si** un lote mixto identifica éxito y error por fila sin afectar vacantes ajenas, y repetir el lote no duplica notificaciones ni evaluaciones externas.

### V05 · Modelo y comandos de oferta

- **Depende de** V01, N10.
- **Entregar** tabla de oferta, versiones de condiciones, permisos para ver datos salariales, aprobación, expiración y retiro. Usar revisión esperada e impedir dos ofertas activas para la misma postulación según contrato. Emitir `offer.accepted` en la misma transacción de confirmación.
- **Archivos** migración `b12_v05_*.sql` y pgTAP. Lectura de `docs/B6-DESIGN.md` para evidencias y destinatarios existentes.
- **Aceptar si** acceso a la vacante y lectura de condiciones se prueban por separado, y solo la versión vigente acepta una decisión. El contrato define por vacante si el alta exige oferta aceptada y cómo se reserva o revalida el cupo para dos ofertas en competencia, preservando búsquedas F1 que operan sin oferta.

### V06 · Aceptación por enlace y entrega de oferta

- **Depende de** V05, N16.
- **Entregar en fichas independientes** `V06-Editor` cubre R09 y la versión saliente. `V06-Envío` resuelve plantilla, cola, vencimiento y estado de entrega. `V06-Decisión` cubre CA08 con acceso acotado por versión y propósito. `GET` presenta y `POST` registra la decisión. El link se invalida al retirar o reemplazar la oferta. La contratación abre R07 con campos aprobados.
- **Archivos** `src/server/recruiting/offer-*`, `src/lib/recruiting-offers.functions.ts`, `src/components/recruiting/offers/**` y `src/locales/{es,en}/atsOffers.ts`. La ruta y los catálogos compartidos se integran en V07.
- **Aceptar si** oferta vencida y oferta retirada no se pueden aceptar. Doble confirmación conserva el resultado y un reemplazo invalida el enlace anterior. El legajo aparece al ejecutar el alta autorizada.

### V07 · Integración F4 y circuito completo

- **Depende de** V02, V03, V04, V06, V08, V09, M01.
- **Entregar** registrar rutas y catálogos, datos de demo y pruebas de requisición → selección → aprobación de oferta → decisión → alta → preboarding. Actualizar matriz de permisos y runbook de retiro/reemisión. Guardar Q01–Q03 y evidencia para habilitar las rutas anónimas de oferta.
- **Archivos** rutas y registros compartidos reservados, sección F4 de `docs/B12-DESIGN.md` y `docs/RUNBOOKS.md` según el coordinador.
- **Aceptar si** dos personas aprueban cuando la plantilla lo requiere, la oferta aprobada puede completarse, el último cupo sigue protegido y las condiciones sensibles quedan restringidas en todo el recorrido.

### V08 · Para revisar y acciones transversales

- **Depende de** V02, V03, V04, A12.
- **Entregar** R08 en dos fichas. `V08-Proyección` define consultas de entrevistas, feedback, aprobaciones y fallas asignadas con cursores, deduplicación y alcance de vacante. `V08-Vista` muestra `Mías` por defecto, filtros, fecha, contexto y enlace directo autorizado. La duplicación de una vacante puede entrar como ficha separada si quedó fuera de F1.
- **Archivos** `src/server/recruiting/work-queue*.ts`, pruebas, `src/components/recruiting/work-queue/**`, locales y rutas asignadas en V07.
- **Aceptar si** dos reclutadores con asignaciones distintas ven sus próximas acciones y al resolverlas desaparecen una sola vez. Un enlace directo a tarea resuelta informa el nuevo estado.

### V09 · Biblioteca de plantillas y motivos operativos

- **Depende de** N05, P05, V03.
- **Entregar** plantillas versionadas de vacante y pipeline por empresa, con borrador, vista previa y archivo. Separar configuración de audiencias y motivos internos de rechazo. Aplicar el proceso seleccionado como snapshot en nuevas vacantes y mantener IDs propios de cada vacante. Cubrir R14 con persistencia/UI en fichas independientes.
- **Archivos** migración `b12_v09_*.sql`, pgTAP, `src/server/recruiting/job-templates*.ts`, `src/components/recruiting/templates/**` y locales.
- **Aceptar si** editar una plantilla no altera procesos activos, el editor muestra la versión seleccionada y un motivo interno de rechazo no aparece en mensajes públicos salvo texto explícito autorizado.

### M01 · Comunicación manual desde la postulación

- **Depende de** N16, N15.
- **Entregar** R10 F4 con compositor, plantilla versionada, vista previa, destinatario confirmado y estado de cola. Guardar conversación en la postulación concreta y preparar un contrato de referencia para respuestas futuras. Separar DTO/servicio del compositor.
- **Archivos** `src/server/recruiting-messaging/outbound*.ts`, si corresponde migración `b12_m01_*.sql`, tests, `src/components/recruiting/application/communications/**` y locales. Registro común en V07.
- **Aceptar si** dos postulaciones de la misma persona mantienen sus comunicaciones separadas, un reclutador revocado no envía y un timeout no duplica correo.

## F5 · Atracción, movilidad y medición

### T01 · Banco de talento y retención por finalidad

- **Depende de** N17, P07.
- **Entregar** inscripción y retiro voluntarios, aviso separado, vencimiento, filtros por etiquetas y archivo. Integrar limpieza de filas, adjuntos y proyecciones con retención. El agente entrega la integración del job al coordinador. Separar datos/retención y UI si excede dos días.
- **Archivos** migración `b12_t01_*.sql`, pgTAP, `src/server/recruiting/talent-pool*.ts`, `src/components/recruiting/talent-pool/**`, locales asignados.
- **Aceptar si** retirar el registro de talento conserva una postulación activa con finalidad vigente. Al vencer todas las finalidades, se eliminan o anonimizan los datos definidos por política.

### T02 · Portal interno, movilidad y referidos

- **Depende de** P05, N10, V07.
- **Entregar** avisos internos visibles desde portal de empleado, referencia del empleado que postula y referidos con visibilidad mínima de estado. Al seleccionar un empleado activo, registrar el movimiento por el dominio de Personas usando su legajo. Despachar movilidad, referidos y aceptación de empleado interno como fichas separadas si superan dos días.
- **Archivos** migración `b12_t02_*.sql`, pgTAP, `src/server/recruiting/{internal-mobility,referrals}*.ts`, `src/components/recruiting/internal-careers/**`, locales asignados. Cambios del registro de rutas a cargo de T07.
- **Aceptar si** un aviso interno no aparece en el portal público, el referido no da acceso a CV o feedback, y al contratar internamente se conserva el mismo legajo con el historial correcto.

### T03 · Importación CSV y deduplicación operativa

- **Depende de** N12, A03.
- **Entregar en fichas independientes** `T03-Previsualización` cubre plantilla, mapeo y reporte de errores por fila. `T03-Ejecución` implementa lote idempotente, reanudación y revisión de duplicados. Definir exportación autorizada si entra en la fase. Referencia R11.
- **Archivos** `src/server/recruiting-import/**`, `src/components/recruiting/import/**`, locales asignados y fixtures CSV sintéticos. El coordinador autoriza la migración de lote si hace falta.
- **Aceptar si** una importación interrumpida puede retomarse, y correr dos veces el CSV no genera dos candidatos ni dispara otra evaluación. Neutralizar fórmulas en las salidas CSV.

### T04 · Portal de marca y dominios

- **Depende de** P06.
- **Entregar** bloques configurables de marca y contenido, previsualización y publicación versionada. Resolver dominio propio mediante verificación de propiedad y asignación única. Definir redirección, canonical, indexación y desasignación en el runbook. Despachar editor y dominios como fichas separadas.
- **Archivos** `src/components/recruiting/careers-builder/**`, `src/server/recruiting/{brand,career-domains}*.ts`, migración `b12_t04_*.sql`, fixtures CSS/HTML sanitizados y locales.
- **Aceptar si** una empresa previsualiza y publica su marca, y ningún dominio sin verificar puede servir el portal de un tenant. Reasignar un slug o dominio actualiza URLs e indexación según contrato.

### T05 · Embudo y analítica operativa

- **Depende de** N07, V07.
- **Entregar** reportes de fuente, vacante y equipo, permanencia por etapa, conversión y contratación. Definir qué sucede con reingresos de etapa y aperturas pausadas. Medir _time to fill_ desde apertura aprobada hasta cupo ocupado y _time to hire_ desde postulación hasta confirmación del alta. Separar consultas y UI al despachar.
- **Archivos** vistas/RPC o consultas en `b12_t05_*.sql`, pgTAP, `src/server/recruiting-analytics/**`, `src/components/recruiting/analytics/**`, locales.
- **Aceptar si** las métricas coinciden con un juego sintético que incluye pausa, reingreso y dos fuentes, y un usuario solo obtiene agregados de búsquedas autorizadas.

### T06 · Primer canal de publicación externo

- **Depende de** P07, A04, y acceso técnico de una bolsa autorizada.
- **Entregar** estado por canal, alta/cambio/cierre del aviso, ID externo, reintentos y conciliación. Ingestar postulaciones con origen e idempotencia si el canal lo admite. Hasta contar con acuerdo, operar enlaces etiquetados y probar el adaptador con fixtures.
- **Archivos** `src/server/recruiting-distribution/{contract,providers}/**`, migración `b12_t06_*.sql`, pruebas y guía de configuración. [Solicitud de partner ATS de LinkedIn](https://business.linkedin.com/hire/ats-partners/partner-application) · [Canales regionales de Hiring Room](https://intercom.help/hiringroom/es/collections/2502339-publica-tus-vacantes)
- **Aceptar si** se publica, sincroniza y retira un aviso en el entorno habilitado, y si se recibe una postulación repetida queda una sola y con fuente atribuida.

### T07 · Integración F5 y reporte de fuentes

- **Depende de** T01, T02, T03, T04, T05, T09.
- **Entregar** rutas, exportación/baja, tareas programadas, checks de accesibilidad y recorrido por fuente. Plantilla de medición de la primera vacante y checklist de despliegue por organización. Actualizar runbook de dominio y rotación de canales. T06 es condición para activar el canal externo. Integrar T08 cuando su contrato esté aprobado y sus condiciones de publicación verificadas.
- **Archivos** registros compartidos asignados, sección F5 de `docs/B12-DESIGN.md` y `docs/RUNBOOKS.md`.
- **Aceptar si** se cubren fuentes portal, referido, manual y CSV con datos sintéticos, y las métricas de empresa y vacante concilian. Los canales autorizados quedan corroborados con evidencia propia.

### T08 · Seguimiento y retiro sin cuenta

- **Depende de** P04, P07, V06, T01 y definición de producto sobre estados públicos, vigencia y retiro.
- **Entregar en fichas independientes** `T08-Acceso` implementa solicitud genérica y enlace temporal de una sola postulación. `T08-Estado` expone solo un catálogo aprobado de estados comunicables. `T08-Retiro` registra consentimiento de la acción y resuelve concurrencia con oferta o alta. Usar `GET` para presentar y `POST` para retirar. Referencia CA09.
- **Archivos** `src/server/recruiting/candidate-status/**`, migración y pgTAP `b12_t08_*.sql`, `src/components/recruiting/careers/status/**`, locales y rutas exclusivas en T07.
- **Aceptar si** un correo existente y otro desconocido reciben el mismo mensaje inicial, un enlace solo abre su postulación, y repetir retiro preserva el resultado. Mantener retiro del banco de talento y retiro del proceso como operaciones independientes.

### T09 · Gestión interna de privacidad por solicitud

- **Depende de** N17, T01.
- **Entregar** R14 en dos fichas. `T09-Comandos` cubre el registro, alcance y resolución de una solicitud de acceso, corrección o supresión, y pendientes por proveedor o archivos. `T09-Panel` cubre cola, asignación, comprobante y trazabilidad para el rol autorizado. Usar la política aprobada por la empresa para separar retención de postulación, banco y legajo.
- **Archivos** migración `b12_t09_*.sql`, pgTAP, `src/server/recruiting/privacy-requests/**`, `src/components/recruiting/privacy/**` y locales.
- **Aceptar si** el operador identifica qué dato y finalidad está alcanzado, y un procesamiento parcial conserva estado y recuperación por recurso. El resultado excluye materiales internos y credenciales según el contrato.

## F6 · Calendarios, catálogo y capacidades avanzadas

### E01 · Integración con un calendario

- **Depende de** V03 y acceso autorizado a proveedor de calendario.
- **Entregar** seleccionar Google o Microsoft como primer calendario, conectar con permisos mínimos, consultar disponibilidad y crear/actualizar/cancelar reunión con ID externo y reintentos. Mantener `.ics` como salida operativa cuando no hay cuenta conectada. Un subagente implementa un proveedor por ficha.
- **Archivos** `src/server/recruiting-calendar/**`, migración `b12_e01_*.sql`, tests de cliente y guía de activación.
- **Aceptar si** reprogramar actualiza el mismo evento, una desconexión deja estado recuperable y una zona horaria distinta mantiene hora local y UTC coherentes.

### E02 · Autogestión de entrevistas

- **Depende de** E01, N14.
- **Entregar en fichas independientes** `E02-Reserva` implementa slots, TTL, reserva única, reprogramación y concurrencia. `E02-Portal` cubre CA07 con acceso a una entrevista, `GET` de lectura, `POST` protegido y comprobante con estado de sincronización. Conservar turno original hasta confirmar el reemplazo.
- **Archivos** `src/components/recruiting/scheduling/**`, `src/server/recruiting/scheduling*.ts`, migración `b12_e02_*.sql`, pgTAP y locales.
- **Aceptar si** dos candidatos no reservan simultáneamente el mismo horario y el candidato puede recuperar el flujo ante cambio de disponibilidad. Enlace vencido deja un camino de reemisión.

### E03 · Segundo proveedor y catálogo instalable

- **Depende de** A12. Para instalar proveedores reales, contrato y sandbox confirmados.
- **Entregar** segundo adaptador conforme al contrato F3, activación por empresa y registro de capacidades. Medir qué cambios exige la instalación. Añadir OAuth y consentimiento de instalación si se habilitan apps externas autogestionadas. Tratar catálogo y OAuth como fichas separadas si la fase los incluye.
- **Archivos** `src/server/recruiting-integrations/providers/<proveedor>/**`, `src/components/recruiting/integrations/catalog/**`, ejemplos y pruebas de contrato.
- **Aceptar si** dos proveedores conviven con conexiones separadas. El segundo envía y devuelve resultados sin cambiar cómo se mueven candidatos. Revocar un proveedor conserva el historial y detiene envíos nuevos.

### E04 · Acceso de agencias y vistas entre filiales

- **Depende de** V07, T07.
- **Entregar en fichas independientes** `E04-Agencias` y `E04-Filiales`. La primera implementa invitación, expiración y revocación con alcance por vacante. La segunda implementa reporte agregado con alcance por vínculo autorizado. Separar permisos y pruebas de ambos casos. Referencia R13.
- **Archivos** migraciones `b12_e04_*.sql`, pgTAP, `src/server/recruiting-access/**`, `src/components/recruiting/access/**` y locales.
- **Aceptar si** quitar a una agencia revoca su lectura y escritura, y usuarios de una filial no obtienen fichas ni PII de otra desde un agregado de grupo. Probar que la revocación alcanza enlaces y exportaciones.

### E05 · Firma prealta

- **Depende de** V06 y decisión de producto sobre evidencia y firma.
- **Entregar** un destinatario candidato explícito, snapshot de identidad, documento y versión de oferta, evidencia y revocación. Reusar primitivas de B6 según el contrato aprobado. Mantener el camino de aceptación sin firma si corresponde al cliente.
- **Archivos** migración `b12_e05_*.sql`, pruebas, `src/server/recruiting/offer-signature/**`, componentes y locales asignados. Leer `docs/B6-DESIGN.md` antes de fijar el diseño.
- **Aceptar si** la versión firmada coincide con el documento aprobado, la evidencia se verifica y la firma no crea un empleado antes de confirmar el alta.

### E06 · Extracción de CV asistida

- **Depende de** N09, T01 y decisión de proveedor y tratamiento de datos.
- **Entregar** extracción opcional para CV `clean`, con salida tipada, fuente, revisión humana y registro de correcciones. Minimizar campos y respetar retención. La ficha conserva sus operaciones normales cuando el proveedor tarda, falla o se desactiva.
- **Archivos** `src/server/recruiting/cv-extraction/**`, `src/components/recruiting/application/cv-review/**` y pruebas con CV sintéticos.
- **Aceptar si** la extracción no cambia etapa, prioridad ni decisión del candidato. El reclutador verifica y corrige los datos propuestos y puede identificar qué archivo se usó.

### E07 · Integración F6 y cierre del programa

- **Depende de** E02, E03, E04, E05, E06 según capacidades seleccionadas en el contrato F6. Mantener las que dependan de terceros en estado pendiente del proveedor hasta validar su entorno.
- **Entregar** cableado de las capacidades habilitadas, guía de operación, pruebas de alcance y reversión por conexión/empresa. Repetir Q01–Q03, revisar rutas anónimas nuevas y conservar evidencia de agenda, oferta y seguimiento donde corresponda. Integrar M02/M03 al confirmar correo entrante. Actualizar inventario de datos, permisos y roadmap.
- **Archivos** registros compartidos asignados, `docs/AUTH.md`, `docs/DATA.md`, `docs/RUNBOOKS.md` y entrada B12 de `docs/plan/README.md`.
- **Aceptar si** el recorrido del ATS completo pasa con dos empresas, el informe de cierre identifica integraciones validadas y se puede deshabilitar cada capacidad por empresa sin perder su historial ni bloquear el ATS principal.

### M02 · Respuestas por correo y asociación a conversación

- **Depende de** M01, A08 y contrato del proveedor de correo entrante.
- **Entregar** recepción acotada para respuestas de candidatos, verificación del evento del proveedor, deduplicación e identificación de empresa, postulación e hilo. Asociar por identificador gestionado por HUMA. Mensajes sin correlación entran a un registro operativo de revisión. Procesar texto saneado primero, con adjuntos fuera del alcance inicial.
- **Archivos** `src/server/recruiting-messaging/inbound/**`, ruta HTTP asignada por E07, migración `b12_m02_*.sql`, pgTAP y fixtures sintéticos.
- **Aceptar si** un mismo correo recibido dos veces deja una sola respuesta, dos conversaciones de una misma persona se separan y contenido no asociable o entregado a otra empresa nunca se incorpora al hilo erróneo.

### M03 · Bandeja de conversaciones

- **Depende de** M02, V08.
- **Entregar** R10 F6 con bandeja por responsable, no leídas, pendientes de respuesta, archivadas y reasignación autorizada. Una respuesta nueva reactiva la conversación cuando lo indique el contrato. Mantener regreso a ficha y filtros. Validar permiso también en el enlace directo de notificación.
- **Archivos** `src/components/recruiting/messages/**`, consultas y comandos `src/server/recruiting-messaging/inbox*.ts`, locales y pruebas. E07 se ocupa del registro compartido.
- **Aceptar si** un reclutador puede encontrar, abrir y responder desde una bandeja, leer estados accesibles y restaurar su contexto al volver. Una revocación elimina el hilo y sus datos de los resultados y la caché.
