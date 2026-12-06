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

## Pendiente (siguiente PR)

- T5 servidor (`doc-templates.functions.ts`, service/data/generate), T3 editor, T7 pestañas y ruta, T8 generación desde ficha/documentos, T9/T10 mail v2, prueba en navegador con 3 perfiles.
- T12 revisión de seguridad (fuera de alcance por instrucción).
- Externos: Workers Paid / CPU en staging, revisión legal de textos `DRAFT_LEGAL`, fuente Unicode, variables de convenio (B17), timeline (B19), monto en letras.
