# B20 — Pulsos de onboarding, señal de atención y buddy (diseño implementado)

Plan de referencia: `docs/plan/B20-pulsos-onboarding-buddy.md`. Este documento registra lo
implementado en la primera entrega y los desvíos respecto del contrato del plan.

## Alcance de esta entrega (parte 1)

- T1: migraciones `20270107000000_onboarding_pulses_enums.sql` y
  `20270107000100_onboarding_pulses.sql` (configuración, invitaciones, respuestas identificadas,
  RPCs internas y públicas, cron de emisión/recordatorio/expiración/purga, contexto de mail).
- T2 + T8: `20270107000300_buddy_matching.sql` (ranking sugerido, rechazo del líder como buddy),
  servidor y UI de sugerencias en el panel del buddy.
- T3: `20270107000200_onboarding_health.sql` (señal de atención con reglas visibles, sin puntaje;
  escalamiento automático; digest diario de RR.HH.; alerta al líder `onboarding_check_in`).
- pgTAP: `b20_pulses_cron`, `b20_pulses_public`, `b20_pulses_rpcs`, `b20_health`,
  `b20_escalations`, `b20_buddy_matching`.

Pendiente (parte 2): T4 servidor/cron/mails, T5 página `/p/$token`, T6 configuración, T7 panel,
T9 demo, T10 embudo, T11 E2E, T14 campana. Mientras T4 no esté, el cron de la app no llama a las
RPCs de B20: **no se encola ningún mail de pulsos** (tampoco en organizaciones demo/HUMA Test).

## Desvíos respecto del contrato

1. Las pruebas de RLS van dentro de `b20_pulses_rpcs.test.sql` (no hay archivo `b20_pulses_rls`).
2. `onboarding_health.overdueByArea` incluye la marca `buddy` (tareas a cargo del buddy).
3. `onboarding_health` devuelve `canSeeSignal` para que la UI no infiera permisos.
4. Cada pulso en `onboarding_health` incluye `invitationId` (para revocar desde el panel).
5. `onboarding_pulse_participation` devuelve `{invited, responded, groups}`.
6. `private.onboarding_escalate` recibe `p_at` (hora del proceso) para que `created_at` y el
   digest usen la misma referencia temporal.
7. Días hábiles: se usa `private.employee_days_off` de B17 además de lunes a viernes.

## Envíos y sandbox

Todos los mails de B20 pasan por `email_outbox` (`private.email_enqueue*`), así que aplican el
sandbox por organización (#64) y el guard de direcciones demo. El seed de demo (T9) no debe
suscribir a nadie al digest.

## Orden de merge

B14 parte B (sin mergear) recrea los checks de `email_outbox` con un timestamp anterior. Esta
migración también los recrea (agrega `onboarding_pulse_invitations` / `pulse`). Si B14 parte B se
mergea después, hay que rebasear y unir ambos conjuntos de valores en la migración más nueva.

## Consulta previa para staging

Buddies vigentes que son el líder del ingresante (quedan permitidos los existentes, pero el
nuevo check los rechaza al reasignar):

```sql
select count(*) from onboarding_buddies b
join employees e on e.organization_id = b.organization_id and e.id = b.employee_id
where b.ended_at is null and b.buddy_employee_id = e.manager_id;
```

## Revisión de seguridad y correctitud (parte 1)

- Un buddy que ya salió (`exited`) no recibe pulsos ni cuenta como buddy (la salida no cierra la
  fila de `onboarding_buddies`); `onboarding_pulse_expire` revoca sus links pendientes.
- `onboarding_pulse_due_reminders` corre `onboarding_pulse_expire` con el mismo `p_now` y saltea a
  quien no tiene mail laboral: no depende de que el Worker haya corrido antes el paso de expirar.
- `onboarding_pulse_status` no proyecta pulsos que el cron no va a mandar: con pulsos apagados,
  con `due_on` anterior a la fecha local de `enabled_at` o pasada la ventana de 4 días.
- `onboarding_health.buddies[].compliancePct` con solo `onboarding:view` se calcula sin el
  indicador de contacto (sale de respuestas, decisión 5).
- La alerta al líder sale solo cuando la señal **pasa** a `at_risk`: un cambio de motivos estando
  ya en `at_risk` queda registrado como atendido.
- pgTAP: `b20_review.test.sql`.
