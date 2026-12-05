# B7. Planes en el servidor, cobro recurrente y facturación

**Objetivo:** que el plan de cada empresa viva en la base y se aplique en el servidor (módulos,
límites de admins, cupos), que el cobro mensual sea real y automático, y que cada cobro tenga
su factura de ARCA. La pantalla de facturación muestra datos reales.

**Depende de:** B9 (permisos y datos fiscales de la empresa) y **decisiones fiscales tuyas con
tu contador** (abajo). Hasta B7, se puede cobrar a mano a los pilotos con factura hecha en ARCA.
**Rama:** `feat/b7-billing`.

Este bloque está lejos: arranca con decisiones y una tarea de **contrato** (T0). Datos de
proveedores con link en [`fuentes-externas.md`](./fuentes-externas.md#pagos-y-facturación-b7).

## Estado actual (relevado el 2026-12-05 sobre `main`)

- **Planes** (`src/lib/pricing.ts`): precio por empleado activo con mínimo mensual.
  - Esencial: USD 3,5 por persona, mínimo USD 150, 2 admins.
  - Pro: USD 5,5, mínimo USD 250, 5 admins.
  - HUMA+: USD 8, mínimo USD 400, 10 admins.

  Además: plan Empresas para más de 200 personas (`MAX_SEATS`), anual = 10 meses
  (`ANNUAL_MONTHS`) y USD 250 de alta (`SETUP_FEE`); el anual y el alta solo aparecen en la
  landing.

- **Facturación** (`src/lib/billing.ts`, `huma-billing` y `huma-plan` en `localStorage`): es una
  maqueta.
  - Fecha de alta fija (15/03/2026) y una "Visa terminada en 4242" inventada.
  - Tiene lógica de prorrateo al subir de plan y de baja diferida al bajar, con tests.
  - **Bug:** `settleBilling` cobra todos los meses vencidos con la cantidad de personas de
    **hoy**, no la de cada mes.
- **Tipo de cambio** (`src/lib/fx.ts`): valores fijos de ejemplo, con la firma async preparada
  para una API real.
- **Nada se aplica en el servidor:** el límite de admins se controla en el navegador contra una
  lista local (B9 lo reemplaza), encuestas figura como "solo Pro" pero cualquiera la usa, y no hay
  flags de funcionalidades legibles por máquina.
- **Fundadores:** la landing promete 30 % de descuento durante un año a 5 empresas. Es solo
  texto.
- **Textos:**
  - Los términos (`src/locales/es/legal.ts`) dicen: cobro mensual por empleado activo con
    mínimo, débito al medio de pago registrado, precios en USD, subida inmediata con prorrateo y
    bajada al próximo débito sin reembolso.
  - Humi dice que un cambio de plan es inmediato, lo que contradice la bajada diferida.

## Decisiones tuyas (con tu contador; bloquean la T0)

1. **Quién cobra y factura:** razón social, condición frente al IVA (monotributo o responsable
   inscripto) y punto de venta. De esto depende el tipo de comprobante: C, A o B, y E para
   clientes del exterior.
2. **Moneda:** precios en USD (como dice la landing) cobrados en ARS al tipo de cambio del día
   (Mercado Pago, cuyos ejemplos son solo en ARS), o cobro en USD.
   - **Stripe no opera con empresas argentinas.**
   - Para clientes de afuera hay alternativas que aceptan vendedores argentinos, como Paddle o
     Polar (merchant of record), con medios de cobro a verificar. Otra opción es abrir una
     empresa en EE.UU. con Stripe Atlas (USD 500).
   - Lemon Squeezy está descartado: cierra.
3. **Qué cuenta como "empleado activo"** para cobrar (por ejemplo: etapa Activo o En proceso de
   baja al día de corte) y en qué día se toma la foto.
4. **Mora:** qué pasa cuando Mercado Pago no puede cobrar (da de baja la suscripción después de 3
   cuotas rechazadas). Por ejemplo: aviso, 7 días de gracia, después solo lectura.
5. **Anual y alta:** si se ofrecen desde el lanzamiento (son pagos únicos: verificar el producto
   de Mercado Pago para eso).
6. **Fundadores:** cómo se aplica el descuento (cupón con vencimiento).

## Decisiones técnicas (vinculantes para el contrato)

1. **El catálogo de planes vive en código** (versionado). La base guarda la suscripción de cada
   empresa (`subscriptions`) y una foto de los **derechos** (entitlements) que da su plan:
   - módulos habilitados (por ejemplo `surveys` solo desde Pro);
   - máximo de admins;
   - cupos (mails por día de B4, documentos de firma de B6, tokens de IA de B8 y B12);
   - add-ons (ATS).
2. **Se aplica en el servidor y en la base:**
   - `private.can_access` también mira si el módulo está en el plan;
   - las RPCs que cambian roles rechazan pasar el máximo de admins;
   - las server functions de los cupos descuentan del cupo del mes.

   La UI solo refleja lo que dice el servidor.

3. **Foto mensual de personas activas** (`seat_snapshots`) al día de corte, y el cobro del mes se
   calcula con esa foto. Esto corrige el bug de `settleBilling`. La lógica de prorrateo y bajada
   diferida que ya existe se mueve al servidor con sus tests.
4. **Mercado Pago Suscripciones:**
   - una suscripción (`preapproval`) por empresa;
   - el monto se actualiza cada mes con `PUT /preapproval/{id}` según la foto de personas (la
     documentación no muestra restricciones: **probarlo en el sandbox**);
   - HUMA nunca toca datos de tarjeta: el cliente se suscribe en la página de Mercado Pago
     (`init_point`).
5. **Webhooks de Mercado Pago** en `/api/webhooks/mercadopago`, fuera de Access:
   - verificar la firma `x-signature` antes de nada;
   - responder en menos de 22 s;
   - deduplicar por id de evento;
   - **consultar el pago o la suscripción por API** antes de cambiar estados ("fetch to verify").
6. **Facturación con un intermediario** con API REST (Afip SDK o TusFacturas, con sandbox).
   Requisitos:
   - `CondicionIVAReceptorId` es obligatorio;
   - CAE en línea (los puntos CAEA quedan solo para contingencia);
   - si se factura en moneda extranjera, la cotización del día hábil anterior de ARCA.

   Una factura por cobro aprobado, idempotente: un webhook repetido no factura dos veces. El
   certificado y las claves de ARCA nunca entran al repo.

7. **Tipo de cambio:** un cron diario (B4) guarda la cotización oficial (API del BCRA) para
   mostrar precios. Para facturar se usa la de ARCA.
8. **La pantalla de facturación** pasa a leer todo del servidor: plan, próximo cobro, historial,
   facturas en PDF y medio de pago (solo marca y últimos 4, como los devuelve Mercado Pago).

## Modelo de datos (borrador para la T0)

```text
subscriptions      organization_id (pk), plan_id, status (trialing | active | past_due |
                   read_only | cancelled), period_anchor_day, current_period_start/end,
                   scheduled_plan_id, scheduled_on, discount (jsonb: cupón y vencimiento),
                   mp_preapproval_id unique, updated_at
entitlements       organization_id (pk), modules text[], max_admins, quotas jsonb, source_plan,
                   computed_at
seat_snapshots     organization_id, period (yyyy-mm), active_employees, computed_at
charges            id, organization_id, period, amount_usd, amount_ars, fx_rate, status
                   (pending | paid | failed | refunded), mp_payment_id unique, invoice_id
invoices           id, organization_id, charge_id unique, cbte_tipo, punto_venta, numero, cae,
                   cae_vto, pdf_file_id, issued_at
payment_events     id, provider_event_id unique, type, received_at, processed_at
fx_rates           date, currency, rate, source
```

## Tareas

| Tarea                                                                                                                                                                                                                  | Esfuerzo        |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| **T0. Contrato** (`docs/B7-DESIGN.md`) con tus decisiones fiscales, y **prueba de concepto en el sandbox de Mercado Pago (sí/no):** crear plan y suscripción, cambiar el monto, recibir y verificar webhooks firmados. | alto            |
| **T1. Migración y pgTAP:** tablas, entitlements en `private.can_access`, máximo de admins en las RPCs de roles (B9), cupos.                                                                                            | alto (no bajar) |
| **T2. Lógica de cobro en el servidor:** foto mensual, cálculo con mínimo, prorrateo y bajada diferida (mover y corregir `billing.ts` con sus tests), cron de cierre de período.                                        | alto            |
| **T3. Mercado Pago:** alta de suscripción, actualización de monto, webhook con verificación y "fetch to verify", mora.                                                                                                 | alto            |
| **T4. Facturación ARCA por intermediario** (en paralelo con T3): emisión idempotente, PDF guardado por la capa de B3, homologación primero.                                                                            | alto            |
| **T5. Tipo de cambio diario** (cron + tabla) y su uso en la landing y la pantalla de precios.                                                                                                                          | medio           |
| **T6. Pantalla de facturación** desde el servidor; borrar `huma-billing`, `huma-plan` y la tarjeta inventada; corregir el texto de Humi sobre el cambio de plan (clave nueva).                                         | medio           |
| **T7. Prueba de punta a punta en sandbox:** alta, subida de plan con prorrateo, bajada diferida, cambio de cantidad de personas, cobro rechazado y mora, factura emitida en homologación.                              | medio           |
| **T8. Revisión de seguridad** (dos agentes): (1) webhooks, montos y estados (manipulación, repetición, condiciones de carrera); (2) entitlements y cupos (salteo del plan por llamadas directas, escalada de admins).  | alto (no bajar) |
| **T9. Cierre:** staging con sandbox; producción cuando tengas las cuentas reales de Mercado Pago y ARCA.                                                                                                               | coordinador     |
