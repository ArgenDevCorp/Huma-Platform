# Onboarding: referente, responsables de las tareas y "Mis pendientes"

Cómo se asignan y se siguen las tareas del checklist de onboarding (tanda "calendario-onboarding",
2027-02). El checklist, sus plantillas y el ciclo de ingreso están en [`personas.md`](personas.md);
la configuración, en [`configuracion.md`](configuracion.md).

## "Referente" (antes "Buddy")

- En la interfaz y los mails en español la persona que acompaña un ingreso se llama
  **referente**. Nunca "líder": el líder es otra cosa (el jefe directo, `manager_id`).
- En inglés sigue siendo **buddy**. En la base de datos y el código los identificadores no
  cambian (`onboarding_buddies`, `assignee: "buddy"`, `buddy_assigned`, `BuddyPanel`…).
- En la ficha de onboarding:
  - el panel del referente muestra si la persona tiene referente asignado o no y, cuando lo
    tiene, "Cambiar asignación" queda como acción secundaria (abre las sugerencias y el
    buscador; "Quitar" sigue al lado);
  - la lista "Referentes" (plegable, cerrada al abrir) resume cuántos ingresos tienen referente
    y cuántos no, con una fila por ingreso ("persona → referente" o "Sin asignar", primero los
    que no tienen); tocar una fila abre ese ingreso.
- Una tarea asignada al referente muestra el **nombre del referente de ese ingreso** (o
  "Referente sin asignar"), tanto en el checklist como en el resumen de vencidas.
  Lógica: `stepResponsible` en `src/lib/onboarding-model.ts` y `buddyAssignments` en
  `src/lib/buddy/assignments.ts`.

## Responsable de cada tarea

En el editor de la tarea, "Área responsable" y "Persona responsable" son buscadores
(`src/components/combobox.tsx`): abren con todas las opciones y con el valor actual marcado.

- Área: las áreas de la empresa (Ajustes → Estructura); se puede escribir otra.
- Persona: las personas de la empresa que no están de baja, primero las del área elegida. Al
  elegir una se guarda su id (`personId`) además del nombre. Las tareas viejas con solo un
  nombre escrito se siguen mostrando, pero no tienen dueño en el portal (no las ve nadie en «Mis
  pendientes», tampoco el área) hasta que se elija la persona de la lista; el editor lo avisa.
- Si quien edita tiene permiso de ver Legajos, las personas sin acceso al portal aparecen
  marcadas "sin acceso al portal": a ellas la tarea no les llega (ni por portal ni por mail).

Cada tarea tiene **un** responsable, en este orden:

1. asignada al referente → el referente vigente de ese ingreso;
2. con persona elegida (`personId`) → esa persona;
3. con una persona escrita a mano y sin `personId` (checklists viejos) → nadie: la tarea se dio
   a una persona con nombre, así que no se abre a toda el área;
4. con área "Líder de área" (también sin tildes, o "Team lead" de la plantilla en inglés; el
   texto entero, sin distinguir mayúsculas) → **el jefe directo de quien ingresa** (el "Jefe
   directo" del legajo, `employees.manager_id`, solo si está en etapa activa u onboarding: uno en proceso de baja,
   de baja o que todavía no ingresó cuenta como "sin jefe directo"). Solo se mira el área del
   paso (`area`), nunca el texto del responsable (`owner`), igual en el editor y en la base. Decisión del usuario
   (2026-12-11). Gana aunque la empresa tenga un área que se llame "Líder de área": estas
   tareas nunca se mandan a un área. Si el ingreso **no tiene jefe directo**, la tarea no le
   llega a nadie en el portal hasta que RR.HH. lo cargue en el legajo; el editor lo avisa
   (aviso arriba del checklist, responsable "Jefe directo (sin asignar)" en la tarea y aviso
   en el diálogo de la tarea). Con jefe directo, el editor muestra su nombre como responsable
   (igual que con el referente) con la etiqueta "Jefe directo". Límite conocido: si el jefe no
   tiene acceso al portal (sin cuenta o revocada), el editor igual muestra su nombre; la tarea
   le aparece cuando entre al portal, pero no recibe mail;
5. si no, con área → **las personas activas del área** (etapa activa, onboarding u offboarding)
   que tienen portal, nunca la persona que ingresa. El área escrita se compara con el nombre de
   las áreas sin distinguir mayúsculas; si dice varias ("Ventas / IT", separadas por `,` `;` o
   `/`), vale para cualquiera de ellas. Si no coincide con ningún área (por ejemplo "IT / RRHH"
   de la plantilla por defecto cuando la empresa no tiene áreas con esos nombres), la tarea no
   le llega a nadie en el portal: el editor de la tarea lo avisa en ese momento.

Decisión: las tareas de un área las ve y las puede completar **cualquier persona del área**.
Las áreas no tienen responsable cargado en HUMA; si más adelante se agrega, se puede restringir
a esa persona (ver `PENDIENTES-USUARIO.md`).

## "Mis pendientes" (portal de colaboradores)

- `/portal/tasks`: las tareas pendientes y visibles de los ingresos en curso (por ingresar u
  onboarding) que son de la persona según la regla de arriba, agrupadas por ingreso, con
  vencimiento (vencida, hoy, fecha) y por qué es suya ("Asignada a vos", "Área IT", "Como
  referente", "Como jefe directo"). El menú del portal y el inicio muestran la cantidad cuando hay alguna.
- "Marcar como hecha" la completa. La base de datos vuelve a verificar que la tarea sea de quien
  la marca (si no, 42501), anota la fecha, sube la versión del checklist y lo registra en
  `audit_log` (`onboarding_task.completed`, con el paso, el motivo y quién). Marcar una ya hecha
  no hace nada.
- RR.HH. sigue viendo y completando todo desde Onboarding. Si tenía la ficha abierta mientras
  alguien completó una tarea desde el portal, al guardar recibe el aviso de versión vieja y la
  pantalla se recarga (no se pisa el cambio).
- Ocultas, ya hechas y de personas que no están en onboarding no aparecen. Hasta 200 tareas.
- Solo cuentan los checklists **guardados**. Mientras el checklist de un ingreso sigue siendo la
  plantilla sin guardar, sus tareas no aparecen en «Mis pendientes» (tampoco las del referente en
  sus mails). En Onboarding, RR.HH. ve el aviso "Este checklist todavía es la plantilla…" con el
  botón "Guardar checklist"; cualquier edición también lo guarda. Crearlo solo al dar de alta el
  ingreso queda pendiente (ver `PENDIENTES-USUARIO.md`).

## Aviso por mail al responsable

- Automatización `onboarding_task_assigned`, **apagada por defecto**. Se prende en Ajustes →
  Onboarding → "Seguimiento de tareas" (solo owner y admin lo ven y lo cambian; el resto ve que
  existe y quién puede cambiarlo).
- Cuando se guarda un checklist de onboarding (a mano o desde la plantilla), por cada persona
  que **pasa a ser** responsable de tareas pendientes se encola un mail a su mail laboral con
  esas tareas y el botón "Ver mis pendientes". También cuando una tarea oculta vuelve a
  mostrarse. Un mail por asignación: guardar de nuevo sin cambios no repite (no hay asignación
  nueva), y si la tarea va a otra persona y después vuelve, se avisa de nuevo (la clave de
  idempotencia lleva ingreso, persona, versión del checklist y tareas).
- Solo a personas con acceso al portal (cuenta vigente en `employee_accounts`), porque el mail
  las manda a «Mis pendientes». Sin acceso no reciben mail.
- Solo tareas con persona elegida y las de "Líder de área" (al jefe directo). Cuando RR.HH.
  carga o cambia el jefe directo de alguien que está ingresando, el nuevo jefe recibe el mail
  con las tareas de "Líder de área" pendientes del checklist guardado (trigger
  `employees_onboarding_manager_changed`, sobre `manager_id` y `stage`); también cuando quien
  ingresa pasa a ingreso/onboarding con el jefe ya cargado. La clave del mail es la del checklist
  (versión y pasos): si el jefe vuelve a ser uno que ya lo recibió (A → B → A sin guardar el
  checklist en el medio), A no recibe otro mail; ya fue avisado y las ve en el portal. Si el jefe
  cambia con un mail en cola, ese mail sale sin tareas y el worker lo suprime (`nothing_pending`). Las del referente ya van en los mails del referente
  (asignación y recordatorio diario) y las de un área no se mandan por mail: el área no tiene
  responsable y mandarle a todo el área sería ruido.
- El mail lleva solo ids; el texto se arma al enviarlo con las tareas que **siguen** pendientes
  y a cargo de esa persona. Si ya no queda ninguna, el mail no sale.
- Pasa por la cola de mails como los demás, así que respeta el modo de prueba de la empresa
  (`email_sandbox`), las direcciones bloqueadas y la cuota.

## Referencia técnica

- Migraciones `20270202000000_onboarding_task_owners_enums.sql` (valor nuevo en `email_kind` y
  `email_automation_type`) y `20270202000100_onboarding_task_owners.sql`.
- Portal: `public.portal_my_onboarding_tasks(p_org)` y
  `public.portal_complete_onboarding_task(p_org, p_employee, p_step, p_ip)` (identidad con
  `private.current_employee`, auditoría con `private.write_portal_audit`).
- Regla de responsable: `private.onboarding_task_mine`; pasos con responsable:
  `private.onboarding_state_steps`. Jefe directo: `20270205000100_onboarding_leader_to_manager.sql`
  (`private.onboarding_is_leader_area`, espejo `isLeaderArea` / `isManagerStep` en
  `src/lib/onboarding-model.ts`; `private.onboarding_hire_manager`).
- Mail: trigger `employee_checklists_task_assigned` → `private.onboarding_task_assigned_notify`;
  datos para el envío: `public.onboarding_task_mail_context` (solo `service_role`), sumados en
  `src/server/email/queue.ts` y armados en `src/server/email/render.ts`.
- Front: `src/routes/portal.tasks.tsx`, `src/lib/portal/tasks.ts`,
  `src/server/portal/tasks.ts`; ajuste: `OnboardingTaskMailSetting` en
  `src/components/settings/email-automations.tsx`.
- Pruebas: `supabase/tests/database/onboarding_task_owners.test.sql` (quién ve qué, rechazo a
  otros y a otra empresa, auditoría, idempotencia, mail),
  `supabase/tests/database/onboarding_leader_manager.test.sql` (tareas de "Líder de área" al jefe
  directo) y vitest de cada función pura.
