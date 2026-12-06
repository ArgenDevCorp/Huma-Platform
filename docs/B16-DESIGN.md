# B16 — Documentos PDF desde plantillas: diseño y resultado del T0

Estado: PR parcial (capa de datos, motor PDF, librerías puras, catálogo). Servidor, UI y mail v2 quedan para un PR siguiente.

## Contrato T0 verificado contra el código

| Tema                                        | Plan                             | Realidad / decisión                                                                                         |
| ------------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Lotes (B15)                                 | reutilizar `document_batches`    | B15 no está mergeado: B16 trae sus propias tablas `document_generation_jobs` / `document_generation_items`. |
| Punto de montaje del botón "Generar"        | ficha de persona                 | B22 ya está mergeado: el botón va en `src/components/person/person-actions.tsx`.                            |
| Columnas de usuario en tablas inmutables    | FK a `auth.users`                | Sin FK (uuid suelto) para que borrar un usuario no bloquee ni reescriba historia inmutable.                 |
| FK `generated_documents` → `employee_files` | (org, id)                        | Se agregó `employee_files_org_id_key unique (organization_id, id)`.                                         |
| Firma                                       | B6 `send_document_for_signature` | Sin cambios; la llama el wrapper `send_generated_document_for_signature`.                                   |
| Migraciones                                 | —                                | Prefijo `20270103…`; mail v2 reservado para `20270103000200`.                                               |

## PoC del motor (pdf-lib, fuentes estándar WinAnsi)

Medido con bun (no workerd), render en caliente:

- Certificado (1 página): ~2 ms
- Contrato (3 páginas): ~10 ms
- Documento largo (10 páginas): ~40 ms
- Primera llamada con carga de módulos: ~1,7 s

Respuestas: (1) ¿Entra en el plan gratuito de Workers (10 ms CPU)? **No de forma confiable** → se asume Workers Paid (provisional, medir en staging). (2) Fuente Unicode (fontkit/Noto): no medida → por defecto **No**; se valida WinAnsi y se informan caracteres no soportados por clave, nunca el valor. (3) Tamaño de chunk de lote: se mantiene 5.

## Hecho en este PR

- T1: enums, 7 tablas con RLS forzada, triggers de inmutabilidad, RPCs security definer con `private.require_access`, rate limits (`docgen:jobs` 10/h, `docgen:sign` 300/día), export en `scripts/org-lifecycle.ts`. pgTAP: `b16_doc_templates` (43) y `b16_doc_generation` (41).
- T2–T4: `src/server/pdf/**` (parser HTML→AST, relleno, layout con paginado, render), `src/lib/doc-templates/**` (tipos, variables, schemas, fill, CSV), sanitizer con bloques `div[data-block]` y `hr[data-page-break]`.
- T6: catálogo de 7 modelos es/en (`src/server/doc-templates/catalog.ts`, textos marcados `DRAFT_LEGAL`).

## Hecho en el segundo PR

- T5: servidor (`src/lib/doc-templates.functions.ts`, `src/server/doc-templates/{service,data,generate,errors}.ts`) con dependencias inyectables y tests (`generate.test.ts`, `data.test.ts`).
- T3/T7: editor con bloques, saltos de página y grupos de variables (sensibles con candado); pestañas «Documentos» y «Bloques» en Plantillas (para todos los que ven plantillas; «Historial de envíos» sigue solo para owner/admin); ruta `/dashboard/document-templates/$templateId` con contenido por idioma, diseño de página, campos, vista previa aproximada (`.doc-sheet`), PDF de muestra y con datos de una persona, borrador/publicar/descartar/archivar, versiones con restaurar y generados. Solo lectura sin `templates:edit`.
- T8: diálogo individual desde la ficha («Generar documento») y lote desde Documentos (selector de personas, CSV por legajo, revisión previa, avance por bloques de 5, reintentar, cancelar, aviso de más de 80 envíos a conformidad). `employee_files.source = 'generated'` con la etiqueta «Generado desde plantilla».
- T9/T10: `email_template_versions`, `body_format`, `send_email_template_test` y `email_template_render_extras`; la cola agrega bloques vivos, `razon_social` y `cuit_empresa`; «Enviarme una prueba» (asunto «[Prueba] », variables sin dato como `[variable]`) y versiones con restaurar en el editor de mail; bloques en el editor de mail.
- T11: probado en navegador con stack local y `seed-demo` (owner y perfil de solo lectura): adoptar modelo, publicar, PDF de muestra, generar al legajo y a conformidad, prueba de mail, versiones.

## Desvíos respecto del plan

- Sin feature flag: el plan no define ninguno.
- Lotes de B16 sin `batch_id` de B15: poner `documents.batch_id` ocultaría los documentos de la lista de Documentos (filtra `batch_id is null`) mientras no estén las pantallas de lote de B15.
- Variables de convenio (B17) diferidas: se usan campos a completar hasta entonces.
- El selector de personas usa el roster ya cargado (`usePayrollModel`), no la paginación del servidor.
- La prueba de mail a una dirección `.test` o demo queda suprimida por el sandbox (comportamiento esperado); el render se cubre con tests.

## Pendiente

- Externos: Workers Paid / CPU en staging, Resend Pro, revisión legal de textos `DRAFT_LEGAL`, fuente Unicode, agrupar lotes con B15, variables de convenio (B17), monto en letras, smoke en staging.

## Revisión de seguridad del PR de base (parcial)

Revisados la migración, el motor y las librerías de este PR. El servidor (T5) todavía no existe, así que la T12 sigue abierta para el segundo PR.

- **Arreglado — variables que la base no vio:** el sanitizador puede unir `{{` y `cuil}}` (comentarios, `<span>` sin atributos, etiquetas desconocidas, `<!doctype>`), y el `\s` de JS acepta espacios Unicode que la base puede no ver. Así el motor encontraba variables que no entraban en `uses_sensitive`, en el chequeo de títulos ni en la allowlist de bloques. Ahora `templateTree` solo deja las variables escritas literalmente en el cuerpo guardado (`allowedVariables`), los bloques solo imprimen variables de empresa (`companyOnlyBlock`), y `fillTitle` y `variablesIn` aceptan solo espacios ASCII dentro de las llaves.
- **Arreglado — `generated_documents.variables`:** antes aceptaba cualquier texto del cliente en una columna legible e inmutable; ahora solo claves del catálogo o `campo_*` (`private.doc_variable_keys_valid`, error `invalid variables`).
- **pgTAP nuevo (`b16_doc_review`, 55):** las 17 RPCs rechazan a un miembro de otra empresa, los ids de otra empresa con el `p_org` propio dan `not_found`, la versión sensible sin `records:edit` se rechaza también en la vista previa y el lote, `documents:edit` no ve borradores, DML directo denegado en las 7 tablas, RLS forzada y `anon` sin execute.
- **Orden de migraciones:** probado con las dos migraciones de B16 renombradas a un timestamp posterior a todas las de `develop` (como en `db push`): reset y los 2150 tests en verde.

**Requisitos para T5 (no negociables):**

- El mapa de valores se arma con `uses_sensitive` **leído de la versión guardada**, nunca a partir del árbol ni de lo que mande el cliente; `employee_sensitive` se lee con el token del usuario.
- Usar siempre `templateTree`/`renderTemplatePdf` (nunca `parseTemplateHtml` directo) y `fillTitle` para el título.
- La vista previa HTML de la plantilla (T7) debe pasar por `sanitizeTemplateHtml`: las RPCs aceptan HTML crudo si se las llama directo.

## Revisión de seguridad del segundo PR (T12, #80)

Revisados el servidor (T5), las pantallas (T7, T8), el mail v2 (T9, T10) y la migración `20270103000200`. Probado en stack privado con `seed-demo`, como owner y como miembro limitado (`documents:edit` + `records:view` + `templates:view`, después sin `templates:view` y después sin nada), con llamadas directas a las server functions.

- **Sin hallazgos de permisos:** con el miembro limitado dan 403 generar en modo guardar; revisión previa, generación, vista previa con datos reales y lote de una plantilla con `{{cuil}}`; guardar borrador, publicar, guardar bloque y la prueba de mail; y la vista previa con datos reales de un borrador. Sin `templates:view`, el borrador da `not_found` (RLS) y el detalle llega sin borrador. Sin módulos, todo da 403. `{{cuil}}` o `{{campo_remuneracion}}` en el título → `restricted_variables_in_title`; un bloque con `{{cuil}}` → `block_variables`. Ningún valor de campo a completar quedó en `audit_log`.
- **Arreglado — pedido duplicado concurrente:** dos pedidos simultáneos con el mismo `requestId` pasaban los dos el `exists` y el segundo chocaba con la PK (`23505`), que se informaba como `invalid` aunque el documento existía. Ahora `generated_documents_pkey` se mapea a `already_done` (probado: dos llamadas en paralelo → un documento, un objeto en Storage, la segunda contesta `alreadyDone`).
- **Arreglado — estado HTTP:** un error manejado (un item fallido dentro de un trozo, `already_done` tomado como éxito) dejaba la respuesta con 4xx aunque devolvía datos. Vuelve a 200.
- **Arreglado — revisión previa vs. lote:** la revisión previa usaba los valores del CSV _o_ los compartidos; el lote usa los compartidos con el CSV encima. Ahora la revisión previa mezcla igual.
- **Arreglado — egresados (decisión 27):** `exited` bloqueaba también el modo guardar (selector del lote, revisión previa y acción de la ficha). Ahora solo bloquea el modo firma; una constancia al legajo de un ex empleado se genera (probado: guardar OK, firma `employee_exited`).
- **Arreglado — «Continuar» (decisión 28):** no había forma de retomar un lote con items pendientes (la consulta existía sin pantalla). El diálogo de lote lista los lotes abiertos de menos de 7 días y «Continuar» retoma solo los pendientes con la versión, el idioma y el modo del lote (probado: 5 de 8 generados por API, «Continuar» completó 8 de 8 sin duplicados).
- **Mail de prueba de punta a punta:** con un owner de dominio no reservado y `EMAIL_ALLOWLIST`, llegó a Mailpit con «[Prueba]» en el asunto, el bloque de firma expandido, `{{razon_social}}` completo y `[variable]` para lo que no tiene dato.
- **Orden de migraciones:** con `20270103000200` renombrada a un timestamp posterior a todas las de `develop` (como la aplica `db push`), `db reset` y los 2943 pgTAP en verde.

Riesgos que quedan: el descifrado de DNI/CUIL al generar no se probó en el navegador (la demo no tiene identificadores cargados; lo cubren los tests de `data.ts` y `generate.ts`); la medición de CPU en Workers sigue pendiente del smoke en staging.
