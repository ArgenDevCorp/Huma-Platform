# B12 · Plan de ejecución del ATS de HUMA Platform

Plan de desarrollo para `D:\Proyectos\Huma-Platform`. Define el orden de trabajo, los contratos a cerrar y el reparto entre subagentes. Los tickets se pueden despachar de a uno con `reasoning_effort=low`. Las rutas y símbolos nuevos de este documento son propuestas para incorporar al contrato B12.

| Documento                                                                    | Uso                                                                                        |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| [Auditoría y ampliación](./B12-auditoria-y-ampliacion.md)                    | Hallazgos priorizados, correcciones y efecto en alcance y tiempos.                         |
| [Especificación UX/UI](./B12-UX-UI-pantallas.md)                             | Navegación por rol, pantallas, formularios, estados, accesibilidad y pruebas de recorrido. |
| [Tareas para el piloto, el portal y API/PDA](./B12-tareas-piloto-api-pda.md) | Desde el contrato inicial hasta el primer proveedor, con revisiones independientes.        |
| [Tareas para el ATS completo](./B12-tareas-ats-completo.md)                  | Requisiciones, ofertas, difusión, talento, analítica, calendario y más proveedores.        |

## 1. Alcance y punto de partida

HUMA ya tiene Supabase con RLS, permisos por módulo, `hire_employee`, preboarding, almacenamiento privado, scanner y cola de correo. B12 describe un ATS preliminar. El trabajo lo amplía a un proceso de selección completo, un portal configurable por empresa y una plataforma de integraciones. La ventaja de HUMA es completar la contratación y el ingreso desde la misma aplicación. [Plan B12 del repo](D:/Proyectos/Huma-Platform/docs/plan/B12-ats.md:3) · [Brief de agentes](D:/Proyectos/Huma-Platform/docs/plan/00-brief-agentes.md:1)

La referencia de código analizada fue `origin/develop` local en `99b5465`. El checkout estaba en `develop` (`0f1e0cf`), y la referencia local de `origin/main` estaba en `16b4fee`. Para ejecutar, partir de `main` actualizado según el brief y comprobar qué cambios de `develop` ya entraron. El plan no presupone que los servicios de staging o producción estén configurados.

El alcance cubre publicación, pipeline, colaboración, banco de talento, requisiciones, ofertas, analítica y evaluaciones por etapa, flujos documentados por Hiring Room y Teamtailor. El catálogo inicial registra PDA y usa un segundo proveedor para probar que la integración es reutilizable. El número de bolsas y partners disponibles queda sujeto a sus acuerdos. [Hiring Room](https://hiringroom.com/api/) · [Teamtailor](https://www.teamtailor.com/en/all-features/) · [Integración de evaluaciones](https://support.teamtailor.com/en/articles/15393489-integrate-your-assessment-tool-with-teamtailor) · [PDA International](https://www.pdainternational.net/pda-assessment-conductual/)

## 2. Acuerdos que el coordinador fija antes de repartir código

### Modelo, estados y concurrencia

| Área                    | Contrato a congelar en C03                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Requisición y vacante   | Una requisición aprueba cupos, condiciones y presupuesto. Una vacante tiene equipo, cupos y etapas. Requisiciones entran en F4. Desde F1, vacantes y contrataciones soportan múltiples cupos. El estado operativo de la vacante (`draft`, `open`, `paused`, `closed`, `archived`) es independiente de la publicación y su audiencia.                                                                                                                                                                                                                                                     |
| Candidato y postulación | Identidad y contactos de candidato por empresa. Etapa, fuente, respuestas, CV y decisiones por postulación. Un candidato puede participar de varias vacantes. La misma postulación puede reabrirse con historial. Una captura pública sin verificar no modifica los datos de un candidato existente.                                                                                                                                                                                                                                                                                     |
| Pipeline y eventos      | Etapas propias de la vacante con ID estable, orden y tipo para reportes. Una etapa usada se archiva o se migra explícitamente. En cada transición se validan la versión esperada y la pertenencia de origen y destino. El evento y las escrituras se confirman juntos. Las notas, los cambios de etapa y las acciones de integración dejan rastros identificables.                                                                                                                                                                                                                       |
| Contratación            | El comando recibe postulación, versión esperada y datos autorizados del alta. Bloquea en orden fijo vacante y postulación. Revalida permisos de selección y de Personas, reutiliza el alta vigente y devuelve el mismo vínculo si la operación ya fue confirmada. Al llenar el último cupo cierra la vacante según B12 y activa la despublicación. Un candidato interno se vincula al legajo existente. Distinguir iniciar onboarding, emitir enlace y enviar preboarding. El envío corre tras confirmar la transacción y el CV pasa al legajo solo si hay aceptación en el preboarding. |
| Archivos                | Usar `stored_files` y el bucket privado de B3. Vínculo por postulación, validación de contenido y bytes, descarga autenticada y auditada solo con `clean`. En F1/F2, CV en PDF con el máximo actual de B3 de 10 MiB, sujeto también al límite del request. Un fallo de registro limpia el objeto o lo deja identificado para el recolector de huérfanos.                                                                                                                                                                                                                                 |
| Evaluaciones externas   | `integration_connections` identifica instalación, empresa y proveedor. `assessment_requests` vincula conexión, postulación, evaluación elegida e ID externo. Estados internos `queued`, `sent`, `completed`, `failed`, `cancelled`. Conservar motivo y estado externo cuando sirvan para operar. La máquina de estados y la idempotencia viven en HUMA. El adaptador traduce el contrato de PDA.                                                                                                                                                                                         |
| Ofertas                 | Oferta versionada con snapshot de condiciones y aprobadores. Estados `draft`, `pending_approval`, `approved`, `sent`, `accepted`, `declined`, `expired`, `withdrawn`. Reemplazar o retirar invalida el enlace anterior. Aceptar habilita el paso de alta para un usuario autorizado.                                                                                                                                                                                                                                                                                                     |

Para cada estado, el contrato debe enumerar entradas válidas, precondiciones, permiso, resultado, errores y efecto de repetir el comando. C03 congela nombres de tablas, RPC, esquemas, códigos de error, posiciones de archivo y eventos mínimos para F1. Antes de activar cada fase, el coordinador completa su sección de contrato usando el mismo formato.

### Autorización y privacidad

- **Dashboard.** `recruiting` en la matriz actual, más asignación por vacante. Admin configura permisos e integraciones. Reclutador administra búsquedas asignadas. Líder revisa sus búsquedas y aprueba cuando le corresponde. Entrevistador ve sus asignaciones y su evaluación. Permisos independientes para descargar, exportar, ver resultados PDA, leer oferta y confirmar alta. Aplicar el mismo alcance en lecturas, filtros, conteos, vistas y descargas.
- **Base.** Cada fila de negocio incluye `organization_id`, con FKs compuestas para referencias del tenant y RLS habilitado y forzado donde corresponda. Las escrituras pasan por RPC acotadas, con `search_path` y grants explícitos. La ruta pública obtiene la empresa de la publicación. La API obtiene la empresa de la credencial. Registrar actor y recurso sin copiar PII a la auditoría.
- **Retención.** Aviso y finalidad versionados. Vencimientos separados para postulación y banco de talento. La poda limpia relaciones, rutas de archivo y datos derivados, y respeta retenciones vigentes. Definir con el responsable del tratamiento plazos, exportación, solicitudes de titulares, tratamiento de respaldos y resultados de terceros antes de admitir datos reales. El piloto de desarrollo utiliza datos sintéticos. [B12 del repo](D:/Proyectos/Huma-Platform/docs/plan/B12-ats.md:16) · [Derechos sobre datos personales](https://www.argentina.gob.ar/aaip/datospersonales/derechos)

### API, reglas y PDA

- **Contrato HTTP.** `/api/v1/jobs`, `/api/v1/jobs/{id}/stages`, `/api/v1/applications`, `/api/v1/applications/{id}/stage-transitions`, `/api/v1/applications/{id}/assessments` y `/api/v1/assessments/{id}`. Congelar OpenAPI con scopes, payloads, errores y ejemplos antes de registrar rutas. Paginación por cursor estable. `Idempotency-Key` en escrituras con efectos, asociada a credencial, operación y huella del cuerpo. La misma clave y cuerpo devuelve el resultado previo, un cuerpo distinto devuelve conflicto. Limitar tasa y tamaño por tipo de operación y devolver el ID de solicitud.
- **Dos tipos de credencial.** Los tokens emitidos por HUMA para clientes se guardan como hash, con alcance, empresa, vencimiento y revocación. Las credenciales que HUMA usa para llamar a un proveedor se guardan cifradas y solo se recuperan en el servidor al ejecutar esa conexión. Cada instalación tiene estado y forma de pausar envíos. Los clientes HTTP y callbacks reutilizan los comandos de negocio mediante entradas acotadas para máquina.
- **Eventos.** `application.created`, `application.stage_changed`, `assessment.completed`, `offer.accepted`, `hire.confirmed`, con `event_id`, `event_type`, `occurred_at`, `schema_version` e IDs mínimos. Persistir evento en la transacción. El worker toma entregas con lease, espera entre reintentos y registra resultado. En caso de timeout se admite entrega repetida con el mismo `event_id`. Firma HMAC por suscripción y pruebas de rotación. Sincronizar catálogo y proveedor fuera de la transacción del ATS.
- **Reglas por etapa.** Guardar condición, acción y configuración. El administrador puede probar y pausar. Una regla de evaluación crea una solicitud por postulación, conexión y evaluación dentro de su alcance. Una reentrada reutiliza la solicitud. Una repetición intencional abre un intento explícito. Cada acción tiene deduplicación propia y revisa que sigan cumpliéndose las precondiciones antes de ejecutar.
- **PDA.** Trabajar primero contra un proveedor simulado. El conector real queda condicionado a documentación autorizada y sandbox. Correlacionar por conexión e ID externo. Validar firma y fecha del callback antes de aceptar el estado o verificarlo contra la API acordada. Si un envío queda incierto y puede consumir crédito, resolver su estado antes de reenviarlo. Exponer el informe con permiso propio y almacenar la referencia mínima por defecto. La documentación abierta confirma el funcionamiento en Teamtailor y sirve como referencia de experiencia. [Guía de PDA para Teamtailor](https://ttsupportintegration.pdaprofile.com/)

| API v1                                      | Scopes iniciales     | Respuesta de éxito propuesta                                                                            |
| ------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------- |
| `GET /jobs` y `GET /jobs/{id}/stages`       | `jobs:read`          | `200` con `data` y cursor cuando corresponda.                                                           |
| `GET /applications`                         | `applications:read`  | `200` con datos mínimos. Reservar `files:read` para una futura ruta de archivo con descarga auditada.   |
| `POST /applications`                        | `applications:write` | `201` al crear. El replay devuelve el status y cuerpo registrados.                                      |
| `POST /applications/{id}/stage-transitions` | `applications:move`  | `200` con etapa, evento y versión confirmada.                                                           |
| `POST /applications/{id}/assessments`       | `assessments:write`  | `202` con ID de solicitud y estado inicial.                                                             |
| `GET /assessments/{id}`                     | `assessments:read`   | `200` con estado. Resolver informe aparte bajo el permiso de resultados configurado para cada conexión. |

Las rutas de la tabla son relativas a `/api/v1`. A01 congela la envoltura de error con `code` y `request_id`, y los casos mínimos `401` credencial inválida, `403` scope insuficiente, `404` recurso fuera del alcance, `409` versión o idempotencia en conflicto, `422` entrada inválida y `429` límite. Los permisos de conexión limitan filas y acciones incluso con el scope válido.

## 3. Secuencia de entregas

| Fase                      | Rango de la fase    | Condición para integrar o habilitar                                                                                                                     |
| ------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F0 · Contrato             | 1–2 semanas         | `C01–C03`, `U01/U02`. El contrato incorpora navegación, permisos y wireframes de F1. Adelantar revisión operativa de B10 y capacidades de PDA y bolsas. |
| F1 · Piloto interno       | 3–4 semanas         | `N01–N19` y revisiones de salida. Un reclutador completa un proceso interno con CV limpio, invitación de calendario, alta única y preboarding.          |
| F2 · Portal               | 3–4 semanas         | `U03`, `P00–P07` y revisiones de salida. La apertura pública requiere B10 y el pentest externo previsto en B12.                                         |
| F3 · API y PDA            | 4–5 semanas         | `U04`, `A01–A12` y revisiones de salida. El simulador funciona con datos sintéticos. Activar PDA real tras validar su contrato en sandbox.              |
| F4 · Operación completa   | 4–6 semanas de base | Requisiciones, colaboración, ofertas y alta desde oferta aceptada. La ampliación agrega bandeja de trabajo y primer envío manual (`V08`, `M01`).        |
| F5 · Atracción y medición | 5–7 semanas de base | Talento, referidos, importación, marca, analítica y primera bolsa autorizada. La ampliación prevé seguimiento y retiro por enlace (`T08`).              |
| F6 · Expansión            | 4–7 semanas de base | Calendarios, segundo conector y capacidades avanzadas. La ampliación agrega conversaciones con respuestas por correo (`M02`, `M03`).                    |

Con dos desarrolladores y apoyo parcial de diseño y QA, se mantienen como referencia **4–6 semanas** para piloto interno, **7–10** para portal y **11–15** para API/PDA. La base de **24–35 semanas** pasa a **27–40 semanas** si se agregan bandeja de trabajo, conversaciones con candidatos y seguimiento sin cuenta. Recalibrar después de C01 y del piloto. El acceso de terceros y la revisión externa tienen plazos propios. [Auditoría y ampliación](./B12-auditoria-y-ampliacion.md)

## 4. Cómo despachar tareas con esfuerzo bajo

1. **Una ficha por agente por turno.** Usar el modelo habitual con `reasoning_effort=low`. Pasar el contrato de la fase, la ficha, sus dependencias integradas y el SHA de base. Para una bifurcación sin contexto, adjuntar el prompt de abajo completo. Si una ficha requiere más de dos días de implementación estimada, partirla por comando, pantalla o contrato comprobable antes de despacharla.
2. **Un checkout por agente.** Partir del mismo SHA de la rama de fase. El coordinador registra nombre, rama o checkout, ID, archivos exclusivos y dependencias. Reservar timestamps de migración antes de repartir SQL. Confirmar que sean posteriores a las definiciones vigentes que modifican. Una migración que agrega un valor de enum se aplica antes de cualquier migración que lo use.
3. **Reservar los archivos compartidos.** Solo una tarea de registro de rutas por tanda edita `src/routeTree.gen.ts`. El coordinador integra el catálogo de locales, la navegación y configuración global, el registro de jobs de cron, el manifiesto de exportación/baja y los contratos compartidos. Las tareas entregan módulos, fixtures u órdenes de cambio para ese registro. La ejecución futura sigue las reglas del entorno para crear y adjuntar checkouts.
4. **Integrar por dependencias.** Revisar diff y resultados, aplicar sobre la rama de fase en el orden del DAG, correr checks y replicar el circuito en un stack limpio. Si una prueba de contrato falla, vuelve a la ficha dueña. Si cambia una firma, se pausa a sus consumidores hasta publicar y validar la nueva versión del contrato.
5. **Revisión independiente.** El brief de HUMA recomienda esfuerzo alto para contratos, RLS, rutas públicas y seguridad. En este plan todos los subagentes funcionan en bajo por pedido del usuario. Separar implementación y revisión de autorización (`Q01`), integridad/operación (`Q02`) y experiencia/accesibilidad (`Q03`). El coordinador aprueba con evidencia del smoke y las tres revisiones. Distinguir la integración local de la habilitación ante usuarios, proveedores o datos reales. [Brief del repo](D:/Proyectos/Huma-Platform/docs/plan/00-brief-agentes.md:122)

### Primeras tandas para un coordinador con hasta tres subagentes

| Tanda      | Reparto                                                                                                                                                                                 | Integración                                                                                                                                    |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 1          | `C01`, `C02` y `U01` en paralelo. `U02` sigue a `U01`.                                                                                                                                  | `C03` integra evidencia técnica, proveedor simulado y contrato de experiencia.                                                                 |
| 2          | `N01` y `N02` en paralelo.                                                                                                                                                              | Aplicar la ampliación de permisos antes de `N03`.                                                                                              |
| 3          | `N03`, luego `N04` y `N05` en paralelo.                                                                                                                                                 | Integrar esquema y permisos primero.                                                                                                           |
| 4          | `N06`, `N08` y `N14-DB` tras `N04`.                                                                                                                                                     | Luego habilitar `N07`, `N09` y `N14-TS` según sus dependencias.                                                                                |
| 5          | `N10`, `N11` y las hijas de `N13` a medida que se liberan. `N19` puede avanzar en paralelo con las demás fichas. Despachar `N12`, las hijas de `N15` y `N16` cuando estén sus comandos. | `N17` registra cambios compartidos y `N18` entrega el smoke. Después corren `Q01–Q03`.                                                         |
| Siguientes | `U03` puede avanzar tras `C03`. `P00` y `A01` pueden arrancar tras `N18` y sus otras dependencias. `U04` avanza desde el contrato API.                                                  | Escalonar `P06` y `A11`, que comparten registro de rutas y locales. Se puede preparar código con fixtures mientras se revisa la fase anterior. |

Priorizar fichas liberadas del camino crítico antes de abrir otras tareas. Cuando una ficha combinada se divide, su ID padre se marca listo al integrar todas las hijas. Las dependencias posteriores siguen usando el ID padre.

### Prompt común para copiar

```text
Repo: D:\Proyectos\Huma-Platform
Checkout asignado: <ruta>
Base verificada: <SHA>
Tarea: <ID y ficha completa>
Dependencias ya integradas: <IDs y SHA>
Contrato vigente: <ruta y secciones concretas>
Pantallas, si aplica: <IDs UX, wireframe, DTO y estados>
Archivos exclusivos: <lista de la ficha ajustada al checkout>

Trabajá solo en esta ficha. Leé AGENTS.md, docs/plan/00-brief-agentes.md y las
referencias de la ficha. Confirmá base, alcance y firmas antes de editar. Implementá
el recorrido mínimo de la ficha usando el patrón existente. Si hay una diferencia
de contrato o necesitás un archivo no asignado, reportá el cambio exacto y terminá
las partes independientes. Los identificadores y comentarios del código van en
inglés y los textos de interfaz pasan por locales es/en.

Usá datos ficticios y tu stack local. No leas .dev.vars ni uses entornos remotos.
Ejecutá las verificaciones de la ficha y las que aplica el brief. No hagas commit,
push, merge ni deploy. Entregá la evidencia con el formato de cierre.
```

### Formato de cierre y comandos

```text
ID | estado: listo / parcial / bloqueado
Archivos editados:
Contrato respetado o diferencia precisa:
Verificación: comando | resultado | escenario comprobado
Verificación pendiente y motivo:
Impacto sobre otra ficha o archivo compartido:
Datos de prueba y estado del stack:
```

- **TS y UI.** `bun run typecheck`, `bun run lint`, `bun run test`, `bun run build`. Formato de los archivos editados con `bunx prettier --check <archivos>` y formato global en el cierre de fase. Si cambia interfaz, entregar evidencia de roles, fallas recuperables, teclado y teléfono, según el recorrido. Congelar reglas de privacidad y estados visibles antes de publicar una pantalla anónima. [Especificación UX/UI](./B12-UX-UI-pantallas.md)
- **SQL.** En stack privado, `bun run stack -- start --name <nombre> --prefix <prefijo-asignado>`, `reset`, `test` y `lint` con los mismos argumentos, y `stop` al terminar. Correr el reset solo sobre el stack privado confirmado por nombre y puerto. El coordinador repite el conjunto sobre una base limpia y valida la actualización desde la base anterior de la fase.
- **Prueba de fases.** F1, dos empresas y alta simultánea sobre el último cupo. F2, formulario desde celular, envío duplicado, CV en cuarentena y vacante cerrada. F3, token revocado, webhook repetido, callback tardío, timeout ambiguo y resultado PDA. F4 en adelante, pruebas puntuales por ficha. Registrar qué dependencias se simularon y cuáles se verificaron en un ambiente habilitado.

## 5. Decisiones de producto y dependencias externas

| Decisión                          | Valor de trabajo y momento de confirmación                                                                                                                                                                                                                   |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Portal, idioma y publicación      | Dominio de HUMA y español de salida, con catálogo `es/en`. Marca editable, dominio del cliente y bolsa externa entran después. Confirmar en C03 quién publica y si un cliente piloto exige su propia URL.                                                    |
| Privacidad y salida a público     | Definir retención, aviso al postulante, finalidad del banco, acceso a resultados y acciones de supresión antes de aceptar datos reales. Confirmar operación de scanner, cola de correo, límites, Turnstile y reglas de Access en el ambiente de lanzamiento. |
| PDA                               | Confirmar formato de credencial, alcance, catálogo, campos requeridos, idempotencia o consultas para conciliar, créditos, devolución de informe, entornos y términos. Usar simulador para avanzar en el resto.                                               |
| Oferta y firma                    | F4 incluye aceptación/rechazo por enlace. La firma prealta es un proyecto específico porque B6 identifica destinatarios empleados. Confirmar con producto qué evidencia necesita el cliente piloto.                                                          |
| Bolsas, agenda y comercialización | Integrar primero un canal que habilite términos y pruebas. Confirmar disponibilidad de Google/Microsoft, modelo comercial del ATS y prioridades enterprise antes de su fase.                                                                                 |
