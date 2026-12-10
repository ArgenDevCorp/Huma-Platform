# B12. ATS (reclutamiento): esquema y preguntas abiertas

**Objetivo:** sumar un módulo de reclutamiento: vacantes, postulaciones con CV, un pipeline por
etapas, evaluaciones de entrevistadores, entrevistas y mails a candidatos. Contratar a alguien
lo convierte en empleado con el alta que ya existe (`hire_employee` de B2) y puede disparar el
preboarding (B3).

**Depende de:** B4 (mails a candidatos), B10 (antivirus para CVs, salida de Cloudflare Access,
rate limit y Turnstile en lo público), B9 (permisos del módulo nuevo) y B8 (agendar
entrevistas con calendarios; sin B8 alcanza con un `.ics`). B7 si el ATS es un add-on pago.

Este documento es un **esquema**: el alcance depende de respuestas tuyas (al final). Antes de
construir, la tarea T0 cierra esas preguntas y escribe el contrato (`docs/B12-DESIGN.md`) contra
el código del momento.

## Principios (no cambian con el alcance)

1. **Los candidatos son de cada empresa.** HUMA es encargado del tratamiento y la empresa es la
   responsable. No hay un banco de candidatos compartido entre empresas, ni se cruzan datos.
2. **Retención con vencimiento.** Cada candidato tiene un `retention_until`. Pasada esa fecha se
   borra (datos y archivos) con un cron de B4, salvo que haya consentido quedar en el banco de
   talento de esa empresa, con su propio plazo. Para el plazo por defecto proponemos 12 meses, a
   decidir con tu abogado.
3. **No se piden datos sensibles** en formularios ni en el CV estructurado: salud, religión,
   afiliación sindical o política, origen racial, vida sexual (son datos sensibles en la Ley
   25.326). Tampoco foto, edad ni estado civil como campos. Las preguntas personalizadas por
   vacante llevan un aviso que lo recuerda.
4. **Los CVs van por la capa de archivos de B3** (bucket privado, URLs firmadas, descarga como
   adjunto). **Ninguna persona abre un CV hasta que el antivirus de B10 lo marcó limpio.** Por
   eso el portal público espera a B10.
5. **La IA es opcional y no decide.** Si se activa, la IA solo extrae datos del CV y escribe un
   resumen para quien recluta. Nunca da un puntaje de aptitud, nunca ordena candidatos y nunca
   rechaza sola. Siempre revisa una persona, y el candidato lo sabe por el aviso de privacidad.
   El Convenio 108+, que Argentina aprobó, reconoce el derecho a no ser objeto de decisiones
   basadas solo en tratamiento automatizado. **Verificar con tu abogado.**
6. **Lo público es la superficie de mayor riesgo del producto.** El portal y el formulario de
   postulación se abren solo después de B10 y de un pentest externo.

## Fases propuestas

| Fase  | Qué incluye                                                                                                                                                      | Requisitos                 |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| B12.1 | **Interno:** vacantes, carga manual de candidatos y CVs, pipeline por etapas, evaluaciones, entrevistas, notas, historial, contratar → alta, mails a candidatos. | B4, B9, antivirus          |
| B12.2 | **Portal público** por empresa con las vacantes abiertas y formulario de postulación con CV, consentimiento y aviso de privacidad de la empresa.                 | B10 completo + pentest     |
| B12.3 | **IA opcional:** extracción del CV a campos estructurados y resumen, con revisión humana.                                                                        | Decisión de proveedor, DPA |
| B12.4 | **Difusión:** publicar vacantes en portales externos (verificar qué ofrecen LinkedIn, Bumeran/ZonaJobs y Computrabajo: feeds XML o APIs para partners).          | A investigar               |

## Modelo de datos preliminar

Todas las tablas con `organization_id`, FKs compuestas, RLS forzado y escritura por RPC (patrón
de B2). Módulo nuevo `recruiting` en el enum `app_module`: suma una columna a la matriz de
permisos de B9 y una línea en los planes de B7.

```text
job_openings        título, área, sede, modalidad, tipo de contrato, descripción (markdown
                    sanitizado), estado (draft | open | paused | closed), published_at,
                    closes_at, hiring_manager (membership), rango salarial opcional + si se
                    publica, preguntas personalizadas (jsonb), slug público
pipeline_stages     etapas por empresa (plantilla) y copia por vacante; orden; tipo
                    (applied | screening | interview | offer | hired | rejected)
candidates          nombres, mail, teléfono, origen (portal, carga manual, referido),
                    consentimientos (aviso aceptado, banco de talento), retention_until
applications        candidato × vacante, etapa actual, estado, motivo de rechazo (lista fija),
                    respuestas a las preguntas, fecha de postulación
application_files   CV y adjuntos (referencia a la tabla de archivos de B3)
evaluations         postulación × evaluador, criterios (jsonb), calificación, notas;
                    cada evaluador ve las demás recién después de cargar la suya
interviews          postulación, fecha, duración, entrevistadores, lugar o link
application_events  historial (cambios de etapa, mails enviados, notas)
ai_extractions      (B12.3) archivo, modelo, campos extraídos, resumen, revisado_por
```

## Integraciones con lo que ya existe

- **Contratar:** una RPC `hire_candidate` que llama a la lógica de `hire_employee` (B2) con los
  datos del candidato, marca la postulación como `hired`, cierra la vacante si se llenó y
  opcionalmente emite el link de preboarding (B3). El CV pasa al legajo (B3) solo si la persona
  lo acepta en el preboarding.
- **Mails:** acuse de recibo, invitación a entrevista, rechazo y oferta por la cola de B4, con
  plantillas por empresa.
- **Entrevistas:** con B8, invitación de calendario a entrevistadores y candidato; sin B8, un
  `.ics` adjunto.
- **Analytics:** tiempo a contratar, fuentes, embudo por etapa y vacante.

## IA (B12.3), si la activás

Precios de la [página de precios de Anthropic](https://platform.claude.com/docs/en/about-claude/pricing)
según la referencia del 2026-11-03 (verificarlos antes de decidir):

| Modelo            | ID                  | Entrada / salida por millón de tokens                 |
| ----------------- | ------------------- | ----------------------------------------------------- |
| Claude Opus 5.5   | `claude-opus-5-5`   | USD 4 / USD 20 (lectura de caché USD 0,20)            |
| Claude Sonnet 5.5 | `claude-sonnet-5-5` | USD 2 / USD 10 (lectura de caché USD 0,10)            |
| Claude Haiku 5.5  | `claude-haiku-5-5`  | USD 0,10 / USD 0,50 (prompts de hasta 100 mil tokens) |

- **Modelo por defecto: `claude-opus-5-5`.** Usar uno más barato es decisión tuya, después de
  medir la calidad con un set de CVs de prueba.
- **Extracción con salida estructurada** (`output_config.format` con un JSON Schema de los
  campos permitidos, sin datos sensibles), con el PDF enviado como documento
  ([límites](https://platform.claude.com/docs/en/build-with-claude/pdf-support): 32 MB y 600
  páginas por request). Esfuerzo `low`. Las cargas masivas se pueden mandar por
  [Message Batches](https://platform.claude.com/docs/en/build-with-claude/batch-processing), que
  cuesta la mitad y responde de forma asíncrona.
- **Rechazos del modelo:** revisar siempre `stop_reason` antes de leer la respuesta y activar el
  fallback del servidor (`fallbacks: "default"` con la beta `server-side-fallback-2026-07-01`).
- **Privacidad:** Anthropic pasa a ser subencargado (Estados Unidos). Hay que sumarlo a la lista
  de subencargados (B10), firmar su DPA y pedir retención cero si se puede. Verificar la
  elegibilidad de cada modelo y el parámetro `inference_geo`. La IA se activa **por empresa**,
  apagada por defecto, y el aviso al candidato lo menciona.
- **Inyección de instrucciones:** un CV puede traer texto que intente manipular al modelo. La
  salida es solo el JSON validado contra el esquema, el modelo no tiene herramientas, y la
  pantalla muestra el resultado como texto, sin links ni imágenes.

## Tareas (cuando arranque el bloque)

| Tarea                                                                                                                       | Esfuerzo        |
| --------------------------------------------------------------------------------------------------------------------------- | --------------- |
| T0. Cerrar las preguntas de abajo con vos y escribir `docs/B12-DESIGN.md` (contrato de B12.1)                               | alto            |
| T1. Migración y pgTAP de B12.1 (en paralelo con T2)                                                                         | alto (no bajar) |
| T2. Server functions y hooks de B12.1 (en paralelo con T1)                                                                  | alto            |
| T3. Pantallas: vacantes, pipeline tipo tablero, ficha del candidato, evaluaciones                                           | medio           |
| T4. Contratar → alta y preboarding; mails por B4; retención con cron                                                        | alto            |
| T5. Prueba de punta a punta y revisión de seguridad con dos enfoques (permisos y datos de candidatos; archivos y retención) | alto            |
| B12.2 y B12.3 se planifican aparte, con su propio contrato, revisión de seguridad y pentest                                 | alto            |

## Preguntas abiertas para vos

1. ¿Portal en el dominio de HUMA (`.../careers/<empresa>`) o en un subdominio o dominio del
   cliente? (Lo segundo suma certificados y verificación de dominio.)
2. ¿Hace falta publicar en portales externos desde el día uno? ¿En cuáles?
3. ¿Preguntas personalizadas por vacante? ¿Pruebas técnicas o cuestionarios?
4. ¿Referidos internos (un empleado recomienda a alguien)?
5. ¿Aprobación de vacantes antes de publicarlas (requisición con presupuesto)?
6. ¿Quién ve qué? ¿Los hiring managers ven solo sus vacantes? ¿Los entrevistadores ven solo
   las postulaciones donde entrevistan?
7. ¿Plazo de retención por defecto y banco de talento? (Con tu abogado.)
8. ¿IA sí o no? ¿Con qué proveedor?
9. ¿El ATS está incluido en algún plan o es un add-on?
10. ¿El portal tiene que estar en inglés además de español?

## Estado: piloto (PR #128, rama `feat/b12-ats-pilot`)

Cómo funciona hoy el módulo, pantalla por pantalla: [`docs/modules/ats.md`](../modules/ats.md).

El piloto está construido con el flag apagado por empresa (`private.recruiting_settings.enabled`,
lo activa HUMA). Los planes de Codex que guiaron el trabajo quedan en [`b12/`](./b12/):
plan de ejecución, tareas del ATS completo, pantallas, auditoría y el bloque posterior de API y
PDA.

**Decisiones tuyas aplicadas**

1. **API v1, credenciales y PDA salen de este PR** y pasan al bloque posterior (rama
   `feat/b12-api-pda`, tareas en [`b12/B12-tareas-piloto-api-pda.md`](./b12/B12-tareas-piloto-api-pda.md)).
   La API v1 y las credenciales ya se rehicieron sobre el esquema actual (ver abajo); la PDA
   sigue diferida en esa rama y sus migraciones se vuelven a numerar cuando se retome.
2. **Motivos de rechazo: lista fija por empresa + nota interna.** Por defecto: perfil no se
   ajusta, experiencia insuficiente, expectativa salarial fuera de rango, retiró postulación o
   aceptó otra oferta, no se presentó a la entrevista, posición cubierta con otro candidato y
   otro. El código es obligatorio al rechazar y queda en `recruiting_application_history.reason_code`
   (indexado para analítica). La nota es opcional, con el aviso "No escribas datos personales ni
   opiniones sobre la persona". Los motivos libres que ya existían pasaron a nota con código
   `other`. Owners y admins renombran, ordenan, desactivan o agregan motivos en Configuración.
3. **Antivirus:** ClamAV con el adaptador de B10 C3, sin infraestructura nueva. Los CV siguen la
   misma regla que el resto de los archivos: solo `pending` e `infected` bloquean la descarga;
   sin escáner quedan `not_scanned` y se descargan como adjunto. **La subida anónima de CV desde
   el portal sigue cerrada** hasta configurar el escáner. Decisión: sin antivirus hasta el primer
   cliente; después, un Cloudflare Container que duerme solo (unos USD 6 por mes, estimación en
   `PENDIENTES-USUARIO.md`, sección B10 C3).

**Qué se hizo en la revisión**

- Owners y admins ven y editan todas las vacantes; el equipo de una vacante solo se arma con
  miembros habilitados para Selección; resumen por vacante (cupos, activas, nuevas, responsable).
- Borrar una empresa borra su Selección (antes fallaba por claves foráneas).
- Tope propio para el mail de verificación de postulaciones públicas (por empresa, aviso y
  dirección), sin consumir el cupo diario de la empresa.
- Funcionales y bajos: sin revelar postulaciones a vacantes confidenciales al cargar por mail
  (L1), slug ocupado con respuesta genérica, límite por IP y 404 en el portal (L3), cerrar una
  vacante despublica el aviso, contratar cancela las entrevistas futuras, el alta usa el mismo
  control que el resto del ATS, mails con empresa, vacante, sede y hora en la zona de la
  entrevista.
- Formulario público editable por vacante (preguntas y aviso de privacidad versionados) y
  respuestas visibles en la postulación.
- Configuración de Selección (owners y admins): portal, postulación pública, correo al rechazar
  (apagado por defecto, nunca dice el motivo), retención y motivos de rechazo.
- Retención real: un cron diario borra a quien no tiene postulaciones activas ni fue contratado,
  pasado el plazo (365 días si la empresa no eligió otro). Los objetos de CV pasan por una
  papelera que solo se vacía cuando Storage confirma.
- Pedidos de datos personales: descargar o borrar todo lo de un correo (todas sus filas).
- Mis entrevistas, títulos de página, autor en notas y evaluaciones, voseo y textos en el
  catálogo.

**Revisión 3 (dos revisiones independientes del piloto, migración `20270123001200`)**

- Retención: una postulación activa en una vacante cerrada o archivada ya no retiene a la
  persona para siempre; su plazo corre desde el cierre. El purge toma los locks por correo y
  revalida antes de borrar; la auditoría ya no cuenta un archivo de más.
- Pedido de borrado: cancela los mails de Selección en cola y borra destinatario y parámetros en
  `email_outbox`. El mail de rechazo se verifica al enviarse (si la postulación se reabrió o se
  borró, se suprime) y ya no sale con los motivos "retiró postulación" ni "no se presentó".
- Los miembros sin nombre en el perfil ya no muestran su correo a quien no es owner ni admin
  ("Miembro" + id corto).
- La confirmación pública solo reutiliza una fila de candidato ya postulada a esa vacante.
- Slug: solo los avisos publicados lo ocupan; guardar un borrador no revela slugs de vacantes
  ocultas.
- Límite por IP en la definición del formulario público y tope diario por IP de mails de
  verificación (20 por día).
- Motivos de rechazo: la tabla se lee solo por su RPC. Exportación con preguntas y aviso de
  privacidad. Con el piloto apagado siguen los pedidos de datos. Voseo en el formulario.
- Abuso del tope diario por empresa (300 mails de verificación) con muchas IPs: resuelto en
  `feat/ats-deferred` con una pausa automática por umbral móvil, aviso a owners y admins
  (notificación y mail), auditoría y "Reanudar postulaciones" en Configuración. La lista de
  miembros elegibles para el equipo sigue visible para quien edita la vacante, porque el
  selector la necesita.

**Decisión documentada (L2):** los mails a candidatos (verificación, entrevista, rechazo)
aparecen en el historial de mails de la empresa (`list_email_outbox`) con destinatario, tipo y
estado, sin cuerpo ni parámetros. Solo lo ven owners y admins, que ya ven toda la Selección, así
que no se filtra por vacante. Se purgan a los 90 días como el resto del historial.

**Diferido, con motivo**

- Lectura de la postulación para entrevistadores fuera del equipo de la vacante: cambia el
  modelo de acceso; hoy ven la entrevista en Mis entrevistas sin abrir la postulación.
- Preset de permisos "RR.HH." con Selección: la decisión vigente es otorgar Selección de forma
  explícita; se revisa al salir del piloto.
- Loaders SSR del dashboard: las pantallas del ATS cargan del lado del cliente como el resto del
  dashboard; solo el portal público tiene loaders (ya los tenía).
- Breadcrumb de la postulación: mejora de UX sin impacto en datos, para la próxima iteración
  (sede, área y responsable ya se editan en la pestaña Datos).
- Textos legales (aviso de privacidad modelo, plazo de retención, correo de rechazo): se
  revisan con el abogado en B10.

## API pública v1 (rama `feat/ats-api-v1`)

Rehecha sobre el piloto actual (motivos de rechazo, visibilidad owner/admin, retención, equipo,
sede, vencimiento), sin nada de PDA ni evaluaciones. Detalle funcional y de seguridad en
[`docs/modules/ats.md`](../modules/ats.md#6-bis-api-pública-v1) y contrato en
[`docs/api/ats-v1.openapi.yaml`](../api/ats-v1.openapi.yaml). Migración
`20270126000000_ats_api_v1`.

- **Apagada por defecto en tres niveles:** despliegue (`RECRUITING_API_ENABLED`, solo local sin
  valor y fijada en `"false"` en `wrangler.jsonc` para staging y producción), piloto de la empresa y switch "API habilitada" (owners y admins con MFA). El switch de
  plataforma también la apaga.
- **Credenciales por empresa** con hash, permisos de lectura/escritura por recurso
  (`jobs:read`, `applications:read`, `applications:write`, `candidates:read`), vencimiento de
  hasta un año, último uso, revocación inmediata y auditoría. Prender la API y crear piden
  `aal2`; apagar y revocar no (emergencia). Son de la empresa: sobreviven a quien las creó, y el
  listado avisa cuando esa persona ya no es owner ni admin.
- **Endpoints:** vacantes (listar, ver con etapas), postulaciones (listar, ver, crear desde
  fuentes externas, mover, rechazar con motivo y nota), candidatos (con `candidates:read`, sin CV)
  y motivos de rechazo. Idempotency-Key obligatoria en escrituras, paginación por cursor,
  límites por IP y por credencial, errores con formato único.
- **Diferido:** webhooks (sin diseño seguro todavía), descarga de CV por API, escritura de
  vacantes, reabrir y contratar por API, rotación en un paso y PDA (rama `feat/b12-api-pda`).
- **Antes de habilitarla para un cliente:** pentest de `/api/v1/*`, bypass de Cloudflare Access
  solo para esa ruta y `RECRUITING_API_ENABLED` en `"true"` en `vars` de `wrangler.jsonc`.
