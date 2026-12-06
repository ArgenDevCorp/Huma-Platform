# B15. Recibos de sueldo con firma masiva — contrato (T0)

Contrato de `docs/plan/B15-recibos-firma-masiva.md` verificado contra `develop` en `ddcdd4c`
(B6, B13, B14 parte A, B16 parte 1, B17 parte 1, B18 y B22 ya mergeados). Donde este documento
difiere del plan, gana este documento.

## 1. Estado de lo que el plan daba por pendiente

| Tema                                   | Realidad en `ddcdd4c`                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Funciones compartidas                  | Ninguna de las que redefine B15 fue redefinida por B14, B16, B17, B18 o B22 (grep de `create or replace` sobre todas las migraciones). Los rangos `20270102…` alcanzan: no hace falta un timestamp posterior.                                                                                                                                                                                                                                                |
| Cuerpos vigentes                       | `can_view_people`, `matrix_modules`, `valid_permission_matrix`: `20261221100100_absences.sql`. `register_stored_file` y el check de layout: `20261222000100_buddy.sql`. `document_rows`, `sig_link_info`, RPCs de B6: `20261219000100_signatures.sql`. `authorize_file_download` y `signature_events_select`: `20261219000200_signatures_hardening.sql`. `email_run_automations`: `20261222000100_buddy.sql`. `email_daily_cap`: `20261211000000_email.sql`. |
| Sandbox de mails por empresa (#64)     | `20261224000000_org_email_sandbox.sql` actúa en el **worker** sobre cada fila de `email_outbox`. Todos los mails de B15 (pedido, recordatorio, escalamiento) pasan por `email_enqueue` → outbox, así que una empresa con `email_sandbox` (por ejemplo "HUMA Test") no gasta cuota del proveedor con recibos. La exención de `email_daily_cap` (decisión 52) no toca el sandbox.                                                                              |
| Modelo de lote                         | Genérico: `document_batches` (`kind` = `payslip` / `generated`) + `documents.batch_id`, y `payslip_batches` como extensión 1:1 (misma `id`).                                                                                                                                                                                                                                                                                                                 |
| Relleno de `documents.batch_id` de B16 | **No** se hace en `20270102…`: `generated_documents` (B16, `20270103…`) no existe todavía en ese punto de un `db reset`. Queda como tarea chica posterior (migración con timestamp > `20270103000100`).                                                                                                                                                                                                                                                      |
| Pestaña `payslips` de la ficha (B22)   | `src/lib/person/tabs.ts` no la reserva todavía: T10 deja el componente y su montaje queda para una tarea chica serializada con B22.                                                                                                                                                                                                                                                                                                                          |
| Campana de avisos                      | B14 parte B (generalización de la campana) no está en `develop`: T7 suma los kinds de B15 al popover actual.                                                                                                                                                                                                                                                                                                                                                 |

## 2. Migraciones

| Archivo                                 | Tarea | Contenido                                                                                                                                                           |
| --------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `20270102000000_payslips_enums.sql`     | T1    | `app_module.payslips`, `file_area.payslips`, `email_kind.payslip_escalation`, `org_notification_kind.payslip_batch_sent`, tipos `document_batch_kind`, `payslip_*`. |
| `20270102000100_payslips.sql`           | T1    | Tablas, vista `payslip_item_rows`, área `payslips`, decisión 34, matriz, RPCs de T1.                                                                                |
| `20270102000200_payslips_b6.sql`        | T2    | Módulo por documento en B6, despacho, acciones masivas, consentimiento `[vp]`, cuota.                                                                               |
| `20270102000300_payslips_reminders.sql` | T3    | Recordatorios escalonados y escalamiento al líder.                                                                                                                  |

T11 (disconformidad) queda fuera de v1 (valor por defecto de "Decisiones tuyas").

## 3. Nombres fijados (diferencias con el borrador del plan)

- `documents.batch_id` (no `payslip_batch_id`), FK compuesta a `document_batches`.
- `payslip_batches.id` = `document_batches.id`; `document_batches.title` copia la etiqueta.
- `payslip_batches.last_dispatch_at`: columna nueva para el reparto en ronda (decisión 26).
- `private.batch_module(p_org, p_batch)` reemplaza a `private.document_module`: devuelve
  `payslips` si el lote es `kind = 'payslip'`, si no `documents`. `private.recipient_module`
  (T2) se apoya en ella y devuelve `documents` para un id nulo o inexistente.
- `private.rate_limit_add(bucket, n, max, window)`: suma `n` de una vez (el oráculo cuenta por
  identificador).
- `add_payslip_item` devuelve **null** ante `match_mismatch` en lugar de lanzar el error: si
  lanzara, el rollback borraría el contador de discrepancias (`payslip:mismatch:<uid>`, 20 por
  hora). El servidor traduce null a 409 `match_mismatch` y borra el objeto subido.
- `payslip_match_candidates` no devuelve `needs_fallback` (el respaldo es otra RPC).
- `payslip_item_rows` suma `employee_stage`, `file_sha256`, `scan_status` y `link_*`.
- Errores nuevos: `batch_closed` (lote cancelado), `too_many_items`, `item_not_removable`.

## 4. Decisiones aplicadas (valores por defecto)

- **Decisión 34:** la carpeta Recibos del legajo pide `records:view` **y** `payslips:view`
  (`employee_files_select`; `authorize_file_download` kind `employee_file` en T2). Los
  `stored_files` del área `payslips` piden solo `payslips:view`. `upload_employee_file` no se
  cambia en la base (función de B3): la pantalla oculta la categoría sin `payslips:edit`.
- **Decisión 36:** presets `hr` = `payslips: edit`; `read_only` y `leader` = `none`. Sin backfill.
- **Decisión 56 (interruptor):** `PAYSLIPS_ENABLED` en `vars` de `wrangler.jsonc` (`"false"`
  arriba, `"true"` en `env.staging`), con `keep_vars: true` para no borrar variables cargadas en
  el panel. Se lee en `serverEnv.payslipsEnabled` (`src/server/env.ts`); sin la variable, solo
  está prendido en el servidor local (`APP_ENV` ausente). Las server functions de escritura
  responden `feature_disabled` (403) y el menú no muestra Recibos.
- **Modelo de lote compartido con B16:** sí (arriba).
- Disconformidad (T11), dividir PDFs firmados, OCR, portal del empleado: fuera de v1.

## 5. P0 (prueba de concepto)

| Medición                                                  | Resultado                         |
| --------------------------------------------------------- | --------------------------------- |
| Extracción con pdf.js y agrupado de páginas               | ver §7 (estado de implementación) |
| Pico de memoria con 3.000 páginas / ZIP de 2.000 entradas | no corrida: verificar             |
| CSP en modo enforce con `worker-src 'self'`               | no corrida: verificar             |
| CPU de 800 HMAC + 200 descifrados en `wrangler dev`       | no corrida: verificar             |
| `unpdf` en el Worker                                      | no corrida (decisión 20: futuro)  |
| Muestras reales de sistemas de liquidación                | no hay (decisión por defecto)     |

Hasta medir, los límites de la decisión 13 quedan como están en el plan.

## 6. Archivos por tarea

Los del plan ("Archivos exclusivos por tarea"), más `src/server/env.ts` (+ test) y
`wrangler.jsonc` en T8 (interruptor).

## 7. Estado de implementación

| Tarea                                  | Estado en este PR                                                                                                         |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| T0 contrato                            | hecho (este documento)                                                                                                    |
| T1 modelo, RPCs de carga               | hecho + pgTAP (`b15_payslips_rpcs`)                                                                                       |
| T2 B6 por módulo, despacho, masivas    | hecho + pgTAP (`b15_payslips_b6`)                                                                                         |
| T3 recordatorios, escalamiento, cron   | hecho + pgTAP (`b15_payslips_reminders`, incluye sandbox) + render/worker/jobs con tests                                  |
| T8 permisos, presets, export, flag     | hecho                                                                                                                     |
| `listDocuments` sin documentos de lote | hecho (`.is("batch_id", null)`)                                                                                           |
| T4 server functions / servicio         | hecho (`payslips.functions.ts`, `server/payslips/*`) + migración `20270102000500` y pgTAP (`b15_payslips_panel`)          |
| T5 PDF/ZIP en el cliente, CSP          | hecho (pdf.js y fflate con import dinámico, split en Web Worker, `worker-src 'self'`); mediciones P0 sin hacer            |
| T9 consentimiento por tipo, constancia | hecho (`CONSENT_VERSION_PAYSLIP`, textos con `DRAFT_LEGAL` hasta la respuesta legal)                                      |
| T6/T7/T10 pantallas, avisos, ficha     | hecho (asistente, panel de períodos, detalle de lote, pestaña Recibos, avisos `document_declined` y `payslip_batch_sent`) |
| T12 E2E                                | parcial: pgTAP + vitest + recorrida manual por perfiles; sin E2E con archivos reales                                      |
| T14 docs                               | hecho                                                                                                                     |
| T11, T13                               | fuera de alcance (v1 / revisión de seguridad aparte)                                                                      |

Desvíos: el CSV de seguimiento no lleva la columna sede. El backfill de `batch_id` de B16 queda
para después (ocultaría documentos de B16 en Documentos). La decisión 58 y la exportación B10 sin
zip64 siguen pendientes. Con `PAYSLIPS_ENABLED` apagado (producción) el menú, las pantallas de
edición y los jobs de despacho y recordatorios quedan inactivos; la purga de borradores corre igual.
