# B12 · Tareas del piloto, portal y API/PDA

[Plan de ejecución y prompt común](./B12-plan-de-ejecucion.md) · [Pantallas y recorridos](./B12-UX-UI-pantallas.md) · [Tareas del ATS completo](./B12-tareas-ats-completo.md)

Cada ficha se asigna a un único subagente de esfuerzo bajo. Las rutas nuevas son propuestas. El coordinador reemplaza los comodines por una lista de archivos exclusiva y publica el contrato de la fase antes de despachar. `b12_<id>_*.sql` identifica una migración cuyo timestamp reserva el coordinador. Las pruebas de cada ficha se suman a la definición de terminado del plan.

## F0 · Contrato de arranque

### C01 · Base y dependencias operativas

- **Depende de** ninguna tarea B12.
- **Entregar** un relevamiento corto de SHA de base, convenciones de migración, permisos, rutas, flags, correo B4, scanner/Access B10 y alta/legajo. Por dependencia, informar `verificado en código`, `verificado en local`, `requiere validación operativa` o `pendiente`, con archivo o comando de evidencia. Identificar configuraciones de staging para que las compruebe el responsable del ambiente.
- **Archivos** lectura de `AGENTS.md`, `docs/plan/00-brief-agentes.md`, `docs/plan/README.md`, `docs/plan/B12-ats.md` y `docs/RUNBOOKS.md`. Entregar el informe fuera del código.
- **Aceptar si** hay SHA reproducible, último timestamp de migración y lista corta de dependencias con evidencia. La mera presencia de un secreto o feature flag en código cuenta como evidencia de implementación.

### C02 · Ficha de capacidades para PDA y proveedor simulado

- **Depende de** ninguna tarea B12.
- **Entregar** la matriz de capacidades requeridas y su fuente. Catálogo, autenticación, campos, invitación, ID externo, entrega de resultado, estados, reintentos, créditos, PDF y eliminación. Escribir casos sintéticos para envío confirmado, envío incierto, resultado repetido y resultado tardío. Marcar con `pendiente de proveedor` cada dato sin contrato autorizado.
- **Archivos** sección de integración propuesta para `docs/B12-DESIGN.md` como entrega al coordinador, y guion de fixtures. Referencia de experiencia del proveedor. [PDA Profile para Teamtailor](https://ttsupportintegration.pdaprofile.com/)
- **Aceptar si** todos los casos se pueden simular con IDs ficticios y el adaptador real tiene una lista verificable de dependencias. El agente prepara la solicitud técnica. Cualquier comunicación externa queda a cargo del responsable autorizado.

### C03 · Congelar contrato F1 y asignar propiedad

- **Depende de** C01, C02, U01, U02.
- **Entregar** `docs/B12-DESIGN.md` con decisiones F1, firmas de RPC, DTO y códigos de error, matriz actor/recurso/acción, eventos, flags y casos de aceptación. Incluir reserva de migraciones y archivos por tarea. Anexar el borrador OpenAPI de F3 como referencia para los IDs y eventos que F1 debe preservar.
- **Archivos** `docs/B12-DESIGN.md` y manifiesto de la tanda. El coordinador incorpora el documento en la rama autorizada.
- **Aceptar si** SQL, servidor y UI pueden empezar con firmas explícitas. Incluir permisos compuestos de Selección y Personas, autorización separada para emitir y enviar preboarding, casos sin correo, cierre por último cupo, compatibilidad del wizard y regla de consentimiento para copiar CV al legajo. Definir qué hacer con una URL de descarga ya emitida cuando se revoca el acceso. Las decisiones pendientes sobre clientes reales solo bloquean su habilitación.

### U01 · Arquitectura de información y visibilidad por rol

- **Depende de** ninguna tarea B12.
- **Entregar** mapa de navegación y tabla de rol, ruta, columnas visibles y comandos autorizados. Cubrir URLs directas, selector de empresa, vínculo con Personas y alcance de entrevistador. Señalar dónde viven búsqueda por nombre, filtros, caché y selección.
- **Archivos** sección de navegación y matriz UX del borrador `docs/B12-DESIGN.md` como entrega al coordinador. Referencia de pantallas R01–R07.
- **Aceptar si** cuatro perfiles pueden identificar su entrada y siguiente acción, y cada ruta/CTA tiene un permiso y un destino si se revoca el acceso.

### U02 · Wireframes y estados del piloto interno

- **Depende de** U01.
- **Entregar** wireframes anotados de lista, editor, tablero, ficha y alta, con escenarios de desktop y teléfono, interacción por teclado, conflictos y retorno de foco. Mapear acciones visibles a comandos y errores preliminares. Anotar los puntos de la UI que reusan componentes de HUMA.
- **Archivos** sección de wireframes F1 en el contrato y fixtures visuales sintéticos de diseño. Los componentes se entregan en las fichas N13 y N15.
- **Aceptar si** se puede recorrer vacante → alta sin adivinar el destino de una acción, y una revisión con baja fidelidad identifica cargas, vacíos, permisos y fallas por pantalla.

## F1 · Piloto interno

### N01 · Módulo y matriz de permisos

- **Depende de** C03.
- **Entregar** el valor `recruiting` en `app_module`, la matriz y los presets de administración, con default sin acceso para miembros existentes según C03. Incluir claves es/en de la nueva entrada. Reservar otra migración para las tablas que referencian el enum.
- **Archivos** migración `b12_n01_*.sql`, `src/lib/people/types.ts`, `src/lib/admin/{types,permission-presets}.ts`, locales de administración asignados y tests de matriz.
- **Aceptar si** una membresía existente conserva sus permisos, una invitación o preset antiguo sigue parseando y `none`, `view` y `edit` se guardan y leen correctamente.

### N02 · Tipos y fixtures de selección

- **Depende de** C03.
- **Entregar** tipos, validadores y DTO aprobados para vacantes, etapas, postulación, historial y errores. Crear fixtures sin PII para dos empresas, una vacante con dos etapas y una persona con dos postulaciones.
- **Archivos** `src/lib/recruiting/{contracts,fixtures,contracts.test}.ts`. Los consumidores proponen cambios al dueño del contrato.
- **Aceptar si** hay pruebas para estado inválido, filtros/cursor inválidos y ausencia de campos opcionales en respuestas antiguas o parciales previstas por el contrato.

### N03 · Vacantes, etapas y equipo

- **Depende de** N01.
- **Entregar** tablas de vacante, etapas, equipo de selección y permisos por alcance de vacante. FKs compuestas, índices de listado, orden total para las etapas, cupos positivos y políticas de lectura.
- **Archivos** migración `b12_n03_*.sql` y pgTAP `b12_n03_jobs.test.sql`.
- **Aceptar si** una vacante de otra empresa no puede consultarse ni referenciarse, y `recruiting:view` sin asignación no amplía visibilidad salvo el rol global aprobado.

### N04 · Candidatos, postulaciones e historial

- **Depende de** N03.
- **Entregar** candidatos, postulaciones e historial. Incluir pertenencia de la etapa a la vacante, fuente atribuida por postulación, estado y versión esperada, índice de feed y alcance de lectura derivado del equipo de la vacante. En F1, el modelo admite formularios e identificadores externos posteriores.
- **Archivos** migración `b12_n04_*.sql` y pgTAP `b12_n04_applications.test.sql`.
- **Aceptar si** el mismo candidato entra en dos vacantes, la pareja aprobada candidato/vacante es única, y un miembro con acceso a solo una vacante no puede usar el candidato o el historial para inferir la otra.

### N05 · Comandos de vacante y asignación

- **Depende de** N03.
- **Entregar** RPC de crear/editar/abrir/pausar/cerrar, equipo, orden y reglas de edición de etapas. Capturar auditoría y mantener la referencia de etapas usadas. Eliminar una etapa activa solo según la operación de migración aprobada en el contrato.
- **Archivos** migración `b12_n05_*.sql` y su pgTAP.
- **Aceptar si** un actor de lectura no puede escribir, se conserva el historial al reordenar y el estado operativo se refleja sin publicar un aviso automáticamente.

### N06 · Alta manual de candidato y postulación

- **Depende de** N04.
- **Entregar** comando para agregar postulante desde una vacante. Normalizar correo, resolver coincidencia según C03, validar cupo operativo y asignar la etapa inicial. Crear postulación e historial en la misma transacción. La edición global de una ficha requiere su propio permiso.
- **Archivos** migración `b12_n06_*.sql` y su pgTAP.
- **Aceptar si** repetir la misma operación devuelve la postulación existente según el contrato, no cruza empresas ni sobrescribe los datos de un candidato fuera del permiso del actor.

### N07 · Transiciones y eventos del ATS

- **Depende de** N04, N06.
- **Entregar** comando mover/rechazar/reabrir con versión esperada, motivo y auditoría. Crear el registro durable de eventos y emitir `application.created` y `application.stage_changed` junto con su escritura. Si hay que redefinir el alta de N06, hacerlo con una migración posterior y mantener la firma.
- **Archivos** migración `b12_n07_*.sql` y su pgTAP.
- **Aceptar si** destino ajeno y salto inválido se rechazan, una versión vieja devuelve conflicto y dos movimientos con la misma versión generan un solo historial y evento aceptados.

### N08 · Vínculo y autorización de CV

- **Depende de** N04.
- **Entregar** referencia de postulación a `stored_files`, área/ruta aislada del ATS y RPC de registro y descarga con autorización propia. Si hace falta otro valor de `file_area`, reservar una primera migración para el enum y otra para usarlo. Reusar el registro de B3 sin ampliar el acceso de Legajo.
- **Archivos** migraciones `b12_n08_*.sql` y pgTAP de archivos. Lectura de `docs/B3-DESIGN.md`, `supabase/migrations/20261206000000_files_preboarding.sql` y migración vigente de antivirus.
- **Aceptar si** solo `clean` se puede descargar y el permiso se evalúa contra la postulación. Probar `pending`, `infected`, `not_scanned`, `skipped` y referencia ajena.

### N09 · Subida y descarga desde servidor

- **Depende de** N02, N08.
- **Entregar** funciones de servidor de archivo y su servicio específico. Llamar a `validateUpload`, seguir el patrón de bucket de B3 y firmar descarga después de verificar la autorización. Hacer compensación o dejar una marca para eliminar el objeto si falla el registro. La UI recibe `{id, scanStatus}` y un error estable.
- **Archivos** `src/server/recruiting/{files,files.test}.ts`, `src/lib/recruiting-files.functions.ts`.
- **Aceptar si** se prueba PDF, límite, contenido incompatible, scanner caído, registro fallido y ausencia de URL hasta la aprobación de descarga.

### N10 · RPC de contratación y cupo

- **Depende de** N06, N07.
- **Entregar** comando de confirmar alta en una transacción. Reusar permisos, validaciones y lógica vigente de `hire_employee`, conservar validación de `p_start_onboarding`, confirmar `application → employee`, auditar y emitir `hire.confirmed`. Mantener el adaptador interno extensible al caso de un empleado ya existente.
- **Archivos** migración `b12_n10_*.sql`, pgTAP de permisos/idempotencia y guion reproducible de concurrencia con dos sesiones. Lectura del contrato B2 y de la definición SQL vigente de `hire_employee`.
- **Aceptar si** repetir devuelve el mismo legajo, se llena una sola vez el último cupo, la vacante se cierra y queda encaminada la despublicación. Falla de alta revierte vínculo y evento. Probar que `recruiting:edit` por sí solo no sustituye los permisos vigentes del alta de Personas.

### N11 · Servicios de vacantes y pipeline

- **Depende de** N02, N05, N07.
- **Entregar** funciones de servidor y hooks para listar, filtrar, abrir y editar vacantes, consultar pipeline y operar transiciones. Usar `requireModule`, DTO compartido, claves de caché con empresa y refresco determinista ante conflicto.
- **Archivos** `src/lib/recruiting-jobs.functions.ts`, `src/lib/recruiting/job-queries.ts`, `src/server/recruiting/{jobs,jobs.test}.ts`. Lectura de `src/lib/people.functions.ts` y `src/server/people/context.ts`.
- **Aceptar si** el cambio de empresa no refresca otra organización y un movimiento conflictivo muestra el estado confirmado por servidor.

### N12 · Servicios de candidato y puente a Personas

- **Depende de** N02, N06, N10.
- **Entregar** detalle, alta manual, comandos del candidato y preparación de datos para el comando único N10. Reusar validación y cifrado vigentes del alta cuando correspondan. Devolver vínculo verificable al legajo. El fallo de correo queda en su flujo de reintento fuera del alta.
- **Archivos** `src/lib/recruiting-applications.functions.ts`, `src/lib/recruiting/application-queries.ts`, `src/server/recruiting/{applications,applications.test}.ts`.
- **Aceptar si** un error de permiso en Personas se muestra sin marcar la postulación como contratada y repetir un alta exitosa devuelve el mismo legajo.

### N13 · Pantallas de vacantes y tablero

- **Depende de** N02, N11.
- **Entregar en fichas independientes** `N13-Lista` implementa R01 con búsqueda, filtros, tablas y navegación. `N13-Editor` implementa R02 F1 con borrador, etapas y confirmaciones. `N13-Pipeline` implementa R03 con tablero, lista, movimiento por teclado y recuperación de conflictos. Los tres entregan componentes registrables desde N17.
- **Archivos** `src/components/recruiting/{jobs,pipeline}/**` y `src/locales/{es,en}/atsJobs.ts`.
- **Aceptar si** el reclutador puede abrir una vacante, mover una postulación desde teclado y recuperar el estado ante conflicto. En solo lectura se ve el resultado sin controles de escritura.

### N14 · Notas, entrevista básica y evaluación

- **Depende de** N04, N02.
- **Entregar** notas y evaluación por entrevistador, entrevista con zona horaria, cancelación y `.ics` con UID estable. El entrevistador puede ver evaluaciones ajenas tras enviar la propia y cuando su rol lo permite. Registrar eventos sin el cuerpo de notas en el feed general.
- **Archivos** `N14-DB` implementa tablas, RPC y pgTAP en `b12_n14_*.sql` y su archivo de pruebas. `N14-TS` parte del SQL integrado y es dueño de `src/server/recruiting/{interviews,interviews.test}.ts` y `src/lib/recruiting-interviews.functions.ts`, incluidos `.ics` y zona horaria.
- **Aceptar si** se prueba un entrevistador ajeno, edición de evaluación ajena y reprogramación con hora y UID coherentes.

### N15 · Ficha de postulación

- **Depende de** N09, N12, N14.
- **Entregar en fichas independientes** `N15-Identidad` cubre R04 y el resumen, actividad, CV y foco de R05. `N15-Evaluación` cubre R06 y las secciones de notas y evaluación de la ficha. `N15-Alta` cubre R07 con una variante del asistente que envía `applicationId` y versión al comando N10. Al confirmar, el legajo se abre usando el ID devuelto por ese comando.
- **Archivos** `src/components/recruiting/application/**`, `src/locales/{es,en}/atsApplication.ts`.
- **Aceptar si** desde la ficha se carga un CV, se agenda una entrevista y se confirma una contratación. El entrevistador asignado no puede ver una oferta, legajo o informe externo mediante el panel de ficha.

### N16 · Correo y entrega de preboarding

- **Depende de** N07, N10, N14, N19.
- **Entregar** conectar flujos previstos de correo mediante el patrón B4. Plantillas para invitación/cancelación de entrevista y rechazo. Al consumir `hire.confirmed`, abrir el preboarding si se eligió, con deduplicación y entrega recuperable. No enviar al reintentar un evento ya procesado.
- **Archivos** `src/server/recruiting/{mail,mail.test,preboarding-job}.ts` y archivos de catálogo/cables de email enumerados por el coordinador. Si una automatización de mail ocupa más de dos días, despachar por separado entrevista/rechazo y preboarding.
- **Aceptar si** al repetir el mismo evento se conserva un único efecto, y en modo de pruebas queda constancia del correo sin mandarlo a un destinatario real.

### N17 · Cableado interno y retención de piloto

- **Depende de** N13, N15, N16.
- **Entregar** el coordinador registra rutas, navegación y locales, habilitación por empresa y cron. Alcance de retención de piloto con vencimiento configurado, limpieza en lotes y registro de datos/archivos para exportación y baja. Si falta alta/baja de tablas de otra ficha, aplicar los cambios revisados antes del smoke. Partir el ticket en ruta/flags y retención/exportación si excede dos días.
- **Archivos** `src/routes/dashboard.recruiting*.tsx`, `src/routeTree.gen.ts`, `src/components/dashboard-shell.tsx`, `src/locales/index.ts`, `src/server/recruiting/retention*.ts`, migración `b12_n17_*.sql` y pgTAP de vencimientos, `src/server/cron/jobs.ts`, `scripts/org-lifecycle.ts` y `scripts/export-org.ts` según C03.
- **Aceptar si** al desactivar el módulo desaparecen el menú y el acceso directo, la limpieza no borra postulaciones vigentes y los datos ATS entran en el circuito de baja de empresa.

### N18 · Smoke del piloto interno

- **Depende de** N17.
- **Entregar** guion y evidencia para dos empresas, administrador, reclutador con vacante, entrevistador asignado y usuario sin acceso. Recorrer abrir → agregar → mover → entrevistar → contratar → preboarding con fixtures locales.
- **Archivos** checklist de pruebas de F1 en el contrato. Tests puntuales en rutas ya asignadas, mediante acuerdo del coordinador si aparece una regresión.
- **Aceptar si** se conserva el vínculo, se rechaza la segunda contratación simultánea y el recorrido de lectura/edición coincide con la matriz aprobada.

### N19 · Adjuntos `.ics` en correo de entrevistas

- **Depende de** C03, N14.
- **Entregar** soporte acotado para `.ics` generado en servidor en la invitación de entrevista, con envío y reenvío por B4 y soporte de prueba. Mantener `UID` constante y secuencia según el contrato de reprogramación/cancelación. Mantener el resto de los correos compatible. Despachar transporte y cliente de prueba por separado si cambia más de una implementación.
- **Archivos** transporte y composición de correo B4, pruebas de adaptadores, fixtures `.ics`. N16 conecta el generador con los mensajes por entrevista.
- **Aceptar si** entrega local con invitación, actualización y cancelación sobre el mismo evento, retries sin duplicar correos y pruebas de codificación y tamaño. Registrar qué falta comprobar en el entorno del proveedor antes de abrir la capacidad.

## F2 · Portal público

### U03 · Recorrido móvil y recuperación del candidato

- **Depende de** C03.
- **Entregar** wireframes CA01–CA04 desde aviso hasta comprobante, captura de PII, mensajes de error, verificación vencida y archivo pendiente. Especificar campos opcionales, orden de foco, CTA y privacidad junto al campo.
- **Archivos** sección UX F2 del contrato y guion de pruebas sintéticas. Destinos de implementación P02/P03/P05.
- **Aceptar si** una persona puede distinguir sin ayuda «Recibimos tus datos», «Confirmá el correo» y «Postulación confirmada», con un camino claro ante error o cierre de vacante.

### P00 · Contrato público de captura, verificación y recuperación

- **Depende de** N18, U03.
- **Entregar** método, path, DTO, mensajes, TTL, idempotencia y estados para P01–P06. `GET` del enlace presenta y `POST` confirma. Acordar reemisión, expiración, cambios de formulario, cierre entre captura y confirmación, campos permitidos y efecto de cada estado del CV. Crear la postulación confirmada con archivo en cuarentena cuando aplique y exponer descarga solo después de `clean`. Definir cómo pedir un reemplazo cuando el CV resulta rechazado.
- **Archivos** sección F2 de `docs/B12-DESIGN.md` y fixtures HTTP de formulario/confirmación para todos los agentes F2.
- **Aceptar si** un agente de UI puede simular las respuestas y uno de servidor implementarlas con los mismos ejemplos. Probar que un escáner de correo que abre el enlace no consume la confirmación.

### P01 · Avisos, formulario y captura temporal

- **Depende de** P00.
- **Entregar** estados de aviso, slug por empresa, formulario y versión de aviso de privacidad, captura temporal con TTL, origen permitido, confirmación y conversión a la postulación canónica. Restringir las consultas públicas a campos publicables. Reservar el registro de archivo temporal para P04.
- **Archivos** migración `b12_p01_*.sql`, pgTAP de publicación y captura. Contrato de F2 del plan.
- **Aceptar si** un aviso en borrador, pausado o cerrado no acepta altas. Una captura repetida devuelve confirmación genérica sin mostrar si la identidad ya existe.

### P02 · Portal de vacantes y ficha accesible

- **Depende de** P00, P01.
- **Entregar** vistas responsive de lista y aviso, marca básica, metadata y `JobPosting`, vacío y expiración. Incluir campos mínimos y escalar problemas de cache al coordinador. El portal vincula a una aplicación pública acotada.
- **Archivos** `src/components/recruiting/careers/**` salvo los formularios de P03, `src/server/recruiting/careers-read*.ts`, `src/locales/{es,en}/atsCareers.ts`.
- **Aceptar si** funcionan teclado y teléfono, el tenant se resuelve por slug y desaparece el marcado SEO cuando vence o se incorpora la despublicación. [Google Search Central](https://developers.google.com/search/docs/appearance/structured-data/job-posting)

### P03 · Formulario público y comprobante

- **Depende de** P00.
- **Entregar en fichas independientes** `P03-Formulario` cubre CA03 con preguntas versionadas, aviso, foco de error y PDF. `P03-Verificación` cubre CA04 con correo pendiente, confirmación, comprobante, link vencido y reemisión acordada. Usar fixtures de P00 hasta integrar el servicio. El formulario conserva la clave de idempotencia para reintentos equivalentes y rota si cambia de contenido.
- **Archivos** `src/components/recruiting/careers/apply/**`, `src/locales/{es,en}/atsApply.ts`.
- **Aceptar si** se prueba doble clic, timeout con mismo intento, campos obligatorios, reintento y aviso de cierre sin pérdida silenciosa del formulario.

### P04 · Ingreso público, verificación y cuarentena

- **Depende de** P01, N09, N16.
- **Entregar** servicio para resolver el aviso y validar rate limit, Turnstile, tamaño del request, versión del formulario, consentimiento y archivo. Guardar captura y adjunto en cuarentena. Enviar link acotado y de un solo uso para verificar el correo. Confirmar en una transacción y encolar acuse según B4. Limpiar capturas y adjuntos vencidos. Dividir en `P04-Ingreso` y `P04-Confirmación` si excede dos días.
- **Archivos** `src/server/recruiting/{public-apply,public-confirm,public-apply.test,public-confirm.test}.ts`, migración complementaria `b12_p04_*.sql` y pgTAP si corresponde. Lectura de `src/server/security/{turnstile,rate-limit}.ts`, `src/server/links/index.ts` y patrón de B4.
- **Aceptar si** la prueba cubre doble submit, doble confirmación, enlace vencido, cierre entre captura y confirmación y archivo no limpio. El POST aplica su propio límite antes de procesar multipart.

### P05 · Configuración de formulario, publicación y fuentes

- **Depende de** P01, N11.
- **Entregar en fichas independientes** `P05-Servicios` es dueño de comandos/DTO para editar y publicar, lectura del borrador, vista previa autorizada y enlaces por fuente. `P05-Editor` consume su contrato y cubre la pestaña R02 F2. Guardar la versión respondida. Excluir preguntas sensibles y los campos de foto, edad y estado civil.
- **Archivos** comandos en `b12_p05_*.sql` con pgTAP, funciones y servicio `publication`, UI y locales en `src/components/recruiting/publication/**` y `src/locales/{es,en}/atsPublication.ts`.
- **Aceptar si** el editor modifica una pregunta sin alterar respuestas anteriores y despublicar se refleja en el portal y su entrada pública.

### P06 · Registro de rutas públicas

- **Depende de** P02, P03, P04, P05.
- **Entregar** una tanda de rutas `/careers/$orgSlug`, detalle y endpoints de captura/confirmación. Configurar cache del aviso, `no-store` en respuestas con datos personales o tokens, y verificación de Access/CSP. Entregar instrucción precisa para infraestructura y para revertir la apertura.
- **Archivos** `src/routes/careers*.tsx`, rutas de servidor públicas asignadas, `src/routeTree.gen.ts`, `src/security-headers.ts` y `src/locales/index.ts` solo según plan de integración.
- **Aceptar si** el portal anónimo funciona con datos sintéticos en local, una vacante cerrada deja de aceptar altas y la configuración permite desactivar la entrada pública por empresa.

### P07 · Smoke y condiciones de apertura

- **Depende de** P06.
- **Entregar** evidencia del recorrido visitante → postulación confirmada → acuse → tablero. Registrar verificación local de SEO/portal y estado operativo de B10, correo y revisión externa prevista por B12. Agregar nota de qué se simuló.
- **Archivos** checklist de salida F2 y runbook de apertura/reversión para el coordinador.
- **Aceptar si** se prueba desde un teléfono, dos empresas y un navegador sin sesión. Para habilitar el portal, obtener evidencia de antivirus real, infraestructura B10 y pentest externo. Capturar por separado la evidencia de validación local y de apertura pública.

## F3 · API, automatizaciones y PDA

### A01 · OpenAPI y credenciales

- **Depende de** N18, C02.
- **Entregar** definición OpenAPI, scopes por ruta, requisitos de paginación, idempotencia, errores, expiración y rotación. Reservar formatos del webhook, fixtures del partner y orden de migraciones. Documentar visibilidad de CV y datos según scopes.
- **Archivos** `docs/api/recruiting-v1.openapi.yaml`, sección F3 del contrato y ejemplos sin datos reales.
- **Aceptar si** dos consumidores pueden implementar lectura y escritura usando el mismo ejemplo, y ninguna ruta requiere emplear una credencial de usuario o de Supabase.

### U04 · Recorridos de Integraciones y PDA

- **Depende de** A01.
- **Entregar** wireframes de conexión, reglas, credenciales, webhooks/monitor y panel de evaluación. Separar los roles de administrador, reclutador y partner. Detallar simulación, sandbox, revocación, error accionable y ejecución de recuperación. Referenciar la sección 6 de UX/UI.
- **Archivos** sección UX F3 del contrato y fixtures para listas, errores y estados de evaluación.
- **Aceptar si** en una prueba de baja fidelidad se distingue el envío confirmado del que aún se está conciliando, y cada acción muestra su resultado o próximo paso sin revelar credenciales ni informes.

### A02 · Emisión, seguridad y revocación de tokens

- **Depende de** A01.
- **Entregar** persistencia de credenciales, scopes/expiración/revocación, comparación por hash y autorización al emitir/rotar. Emitir el secreto una vez y evitar que aparezca en lecturas, logs y exportaciones. Usar límites por identidad de la clave.
- **Archivos** migración `b12_a02_*.sql`, su pgTAP, `src/server/recruiting-api/{credentials,credentials.test}.ts`. Partir la ficha en esquema/RPC y validación TS si excede dos días.
- **Aceptar si** una clave expirada o revocada falla, dos claves de empresas distintas no comparten alcance y una rotación controlada deja el rastro de quién la hizo.

### A03 · Handlers de lectura y escritura de API v1

- **Depende de** A02, N11, N12.
- **Entregar** handlers tipados de vacantes, etapas y postulaciones, con consultas filtradas y comandos con idempotencia y versión esperada. Separar `A03-Lectura` y `A03-Escritura` al despachar. Revisar que los comandos de máquina necesiten autorización de máquina propia y preserven las mismas invariantes de negocio.
- **Archivos** `src/server/recruiting-api/{query,command,idempotency,errors}*.ts`, migración acotada a claves de idempotencia/RPC de máquina y pruebas. Los archivos de ruta se registran en A11.
- **Aceptar si** se verifica paginación sin duplicados, datos mínimos, scopes ausentes y `Idempotency-Key` repetida con cuerpo igual y distinto.

### A04 · Cola durable de webhooks salientes

- **Depende de** A01, N07.
- **Entregar** suscripciones y entregas desde los eventos persistidos. Locks con lease y reintentos, firma, payload mínimo, estado final y reenvío autorizado. Separar `A04-DB` y `A04-Worker` al despachar. Aplicar controles de destino, tiempo y respuesta al conectar webhooks de terceros.
- **Archivos** migración `b12_a04_*.sql`, pgTAP, `src/server/recruiting-webhooks/**`. El registro de cron queda en A11.
- **Aceptar si** un fallo o timeout permite recuperar una entrega, dos workers no reclaman simultáneamente el mismo lease y el receptor puede deduplicar por `event_id`.

### A05 · Conexión, configuración y persistencia de evaluaciones

- **Depende de** A01, N07.
- **Entregar** conexiones y credenciales cifradas, catálogo referenciado, reglas por etapa y solicitudes de evaluación con unicidad, permisos y transiciones. Congelar el comando `request` para acciones automáticas y manuales y el contrato `complete` para actualización autorizada.
- **Archivos** migración `b12_a05_*.sql`, pgTAP y `src/lib/recruiting-integrations/contracts.ts`. Separar DDL y comandos si exceden dos días.
- **Aceptar si** una conexión pausada impide nuevos envíos, un usuario sin permiso no lee resultados y la misma postulación/conexión/evaluación ya solicitada se recupera sin crear otro envío por reentrada.

### A06 · Contrato de adaptador y simulador

- **Depende de** A05, C02.
- **Entregar** adaptador simulado para listar/configurar evaluación, solicitar, verificar estado y obtener referencia de informe. Inyectar reloj, fallas y resultados de forma determinista. Agregar contratos de estados y datos mínimos compatibles con un segundo proveedor.
- **Archivos** `src/server/recruiting-integrations/providers/{contract,fake,fake.test}.ts` y fixtures de resultados.
- **Aceptar si** el simulador reproduce estados `sent`, `completed`, `failed`, timeout ambiguo y callback duplicado, con configuraciones independientes por empresa.

### A07 · Disparadores y worker de evaluación

- **Depende de** A02, A03, A05, A06.
- **Entregar en fichas independientes** `A07-Reglas` consume `application.stage_changed` y comparte comando con el envío manual. `A07-Worker` despacha con lease, deduplicación y conciliación. Esas dos fichas arrancan con A05/A06. `A07-Handlers` consume A02/A03 para autenticar y aplicar idempotencia a solicitar/consultar evaluación.
- **Archivos** `src/server/recruiting-integrations/{rules,assessment-worker,assessments}*.ts`, `src/server/recruiting-api/assessments*.ts`.
- **Aceptar si** ida y vuelta a la etapa, doble clic, importación masiva y timeout ambiguo preservan los envíos esperados. Si una regla se activó con postulantes ya presentes, el alta de la regla no envía retroactivamente.

### A08 · Callback entrante y conciliación

- **Depende de** A05, A06.
- **Entregar** handler que valida autenticidad sobre cuerpo crudo y antigüedad o aplica verificación por API según contrato. Deduplicar por conexión e ID de evento. Correlacionar por solicitud y conexión y validar actualización de estado. Emitir `assessment.completed` una sola vez. Agregar flujo de consulta programada si se acordó para la conexión.
- **Archivos** `src/server/recruiting-integrations/{callback,reconciliation}*.ts`, migración `b12_a08_*.sql` para recepción e idempotencia y sus pruebas de contrato.
- **Aceptar si** rol o conexión ajenos no resuelven la solicitud. Evento repetido, inválido, viejo o fuera de orden no retrocede un estado terminal ni duplica el evento público.

### A09 · Adaptador real de PDA

- **Depende de** A06, A07, A08 y confirmación de acceso técnico de PDA.
- **Entregar** adaptador con autenticación, catálogo o selección, solicitud, consulta o callback y resultado según contrato autorizado. En sandbox validar envío manual, por etapa, callback/consulta, timeout y tratamiento del crédito. Mantener el simulador disponible para desarrollo local.
- **Archivos** `src/server/recruiting-integrations/providers/pda/**`, fixtures sintéticos y runbook de la conexión.
- **Aceptar si** una evaluación se completa y se abre su informe con permiso, y hay evidencia de qué ocurre si la confirmación del envío se pierde. Si el acceso sigue pendiente, registrar el bloqueo y seguir con A10–A12 usando A06.

### A10 · Centro de Integraciones y resultados en la ficha

- **Depende de** A02, A04, A05, A06, A07, U04.
- **Entregar en fichas independientes** `A10-Servicios` implementa los contratos de lectura/comandos y permisos de IN01. `A10-Conexiones` toma catálogo, instalación y prueba de IN02. `A10-Reglas` toma IN03. `A10-Credenciales` toma claves y scopes de IN04. `A10-Entregas` toma monitor y webhook de IN05. `A10-Ficha` toma envío, estado e informe de IN06. Las UI pueden comenzar con fixtures aprobados por U04. Cada hija recibe archivos exclusivos y una matriz de estados.
- **Archivos** `src/components/recruiting/integrations/**`, `src/components/recruiting/application/assessment-panel.tsx`, `src/lib/recruiting-integrations.functions.ts`, `src/locales/{es,en}/atsIntegrations.ts`.
- **Aceptar si** un admin puede activar, probar, pausar, rotar y reintentar. Un reclutador autorizado solo ejecuta el flujo funcional habilitado. Las pantallas no muestran secretos, cuerpos crudos ni informes de otra empresa.

### A11 · Registrar rutas, cron y documentación

- **Depende de** A03, A04, A07, A08, A10.
- **Entregar** rutas HTTP de v1 y webhook entrante, registro del Centro de Integraciones, locales, cron, flags por conexión y documentación visible. Incluir manual de rotación, diagnóstico y recuperación de cola. El simulador permite terminar esta ficha. A09 habilita PDA real por separado. Al repartir, separar el cableado de rutas del registro de jobs si la tarea excede dos días.
- **Archivos** `src/routes/api.v1.*`, `src/routes/api.webhooks.*` asignadas, `src/routes/dashboard.settings.tsx`, `src/routeTree.gen.ts`, `src/locales/index.ts`, `src/server/cron/jobs.ts`, `docs/RUNBOOKS.md`.
- **Aceptar si** las rutas de ejemplo funcionan con token de prueba, la autorización y los límites de payload se comprueban en todos los handlers y la conexión desactivada impide nuevos envíos.

### A12 · Prueba de contrato y flujo de partner

- **Depende de** A11.
- **Entregar** guion para un tercero que obtiene credencial, lee vacantes, crea/mueve postulación, recibe el evento y consulta evaluación. Cubrir rechazo, conflicto, revocación, duplicados y recuperación. Registrar evidencia separada `simulador` y `PDA sandbox` si se completó A09.
- **Archivos** ejemplos ejecutables con datos ficticios junto a OpenAPI, resultados de prueba y runbook de habilitación.
- **Aceptar si** una persona que sigue la documentación puede operar con el simulador. La habilitación PDA exige evidencia de sandbox, tratamiento de informes y responsabilidades de soporte.

## Revisiones de salida repetibles

Después del smoke de cada fase, despachar estas tres fichas en paralelo a personas o agentes que no hayan implementado los cambios que revisan. Reciben el mismo SHA integrado. Devuelven hallazgo, evidencia, impacto y ficha dueña de la corrección.

### Q01 · Autorización y privacidad

- Recorrer RLS/RPC, roles, asignaciones, cambio de empresa, tokens y URL firmadas. En F2 cubrir publicación, acceso anónimo y consentimiento. En F3 cubrir scopes, permisos de credenciales, conexiones ajenas y resultados PDA. En fases siguientes incluir ofertas, salarios, exportaciones y reportes compartidos. Pedir evidencia con cuentas de prueba de dos empresas.
- **Aceptar si** cada permiso sensible tiene una prueba positiva y otra denegada, y existe evidencia de cómo se borra o conserva el dato según su finalidad. El coordinador corrige y repite los casos con hallazgos abiertos antes de activar.

### Q02 · Integridad, reintentos y operación

- Revisar orden de bloqueos, escrituras parciales, cupos, idempotencia, entrega de cola, migración desde la base anterior, retención y rollback operativo. En F3 simular indisponibilidad, callbacks desordenados y duplicados. Revisar que el costo o los créditos de una evaluación se concilien ante timeout ambiguo.
- **Aceptar si** se verifica que el trabajo puede continuar tras fallas recuperables y las reparaciones quedan identificadas por logs sin PII, runbook y datos de prueba reproducibles.

### Q03 · Experiencia, accesibilidad y recuperación

- **Entregar** evidencia por pantalla del contrato UX, con al menos un flujo principal y un error recuperable. Probar desktop y teléfono, navegación por teclado, foco al volver, enlaces directos, lector de pantalla en flujos públicos, contraste, estados sin color como única señal y ausencia de drag obligatorio. Repetir cambios de empresa, solo lectura y pérdida de permiso que puedan dejar datos en pantalla.
- **Aceptar si** el rol correcto completa su siguiente acción, el estado refleja lo que confirmó el servidor y la recuperación conserva los datos previstos. Guardar evidencia de qué se probó con usuarios, revisión interna o simulación, y asignar severidad y dueño a cada hallazgo. [Guion de validación UX](./B12-UX-UI-pantallas.md)
