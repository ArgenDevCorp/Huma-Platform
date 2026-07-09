Todos los cambios son sólo dentro del panel interno (post-login). Se mantiene estética, paleta, tipografía, sidebar y componentes ya construidos. La landing y el login no se tocan.

## 1. Sidebar — nuevo orden

`src/components/dashboard-shell.tsx`: reordenar `nav` a:
Resumen · Onboarding · Nómina · Legajos · Offboarding · Calendarios · Analytics · Encuestas · Administración. Mismo estilo visual.

## 2. Pantalla RESUMEN (`dashboard.index.tsx`)

- Eliminar filtros desplegables del encabezado.
- Título `RESUMEN` (font-black, uppercase, 4xl).
- Subtítulo pequeño: "Información consolidada desde el 1 de enero hasta la fecha actual."
- Mantener texto de última actualización.
- KPIs (6 tarjetas grandes y visuales): Ingresos · Bajas · Tasa de rotación · Personas en onboarding · Nómina actual · Empleados históricos.
  - Los 3 primeros muestran chip de comparación (▲ verde / ▼ rojo) vs. mismo período del año anterior.
  - Onboarding sin comparación.
- Separador visual.
- Sección "Resumen por módulos": tarjeta grande **Calendario · Próximos 7 días** listando eventos (🎂 cumpleaños, 🎉 aniversarios, 👋 ingresos, 🚪 egresos, 🏢 empresa) desde `sample-data`. Espacio previsto para Analytics/Encuestas/Offboarding en el futuro (placeholders discretos).

## 3. Pantalla ONBOARDING (`dashboard.onboarding.tsx`)

- KPIs reducidos a 3, más visuales: Candidatos en proceso · Ingresos próximos 7 días · Tasa de finalización.
  - "Candidatos en proceso" con icono (?) `Tooltip` que explica: "Personas que ya aceptaron la propuesta laboral y firmaron el contrato, pero aún no comenzaron a trabajar."
- Renombrar sección "Nuevos ingresos en proceso" → **Colaboradores en proceso de onboarding**.
  - Tarjeta clickeable: selecciona ese colaborador (`setSelectedHire`) y hace scroll al checklist (via `ref` + `scrollIntoView`).
  - Botón "Ver onboarding" con la misma lógica.
- Checklist: nuevo botón por tarea **🙈 Ocultar** (además de Asignar / Adjuntar / Editar) que oculta temporalmente ese step. Mostrar toggle "Ver ocultas".
- Botones superiores: separar en **Nueva fase** y **Nueva tarea**.
- Reemplazar "Acciones pendientes" por **Tareas de onboarding · Próximos 7 días** con items específicos (mail bienvenida, reunión stakeholders, check-in, encuesta primer mes) desde sample-data.

## 4. Pantalla OFFBOARDING (`dashboard.offboarding.tsx`)

Replica misma estructura que Onboarding:
- KPIs visuales · Listado de colaboradores en offboarding · Checklist filtrable por persona · Nueva fase / Nueva tarea · Acciones pendientes (7 días de offboarding).
- Refactor de steps: quitar redundantes (Informar al líder / Enviar comunicación de baja si ya están cubiertos).
- Renombrar "Coordinación de devolución de equipos" → **Gestionar devolución de equipos**.
- Reutilizar helpers (StepRow, PhaseCard, ChecklistPanel) — extraer a `src/components/checklist-panel.tsx` para compartir con Onboarding.

## 5. Pantalla NÓMINA (`dashboard.payroll.tsx`)

- KPIs: renombrar "Empleados activos" → **Nómina actual**; "Bajas actuales" → **Bajas históricas**; mantener "Empleados históricos" y "Nómina vs mes anterior". Eliminar "Cumpleaños del mes" y "Aniversarios del mes".
- Barra de filtros compartida (buscador nombre + área + país + modalidad + botón Descargar CSV) aplicada a las 3 tablas (Nómina Actual, Bajas, Historial).
- Nómina actual: columna "País" → **País de residencia**.
- Bajas: agregar **Puesto** y **Mail personal**; renombrar "Fecha de baja" → **Fecha de egreso**.
- Historial: agregar **Puesto**, **Mail corporativo**, **Mail personal**; renombrar "Fin" → **Fecha de egreso**.

## 6. Nueva pantalla LEGAJOS (`dashboard.records.tsx`)

- Nueva ruta y entry en sidebar.
- Tabla: N° legajo · Nombre · Área · País · Puesto.
- Mismos filtros que Nómina.
- Acciones por fila: 📎 Adjuntar PDF · 👁 Ver PDF · ⬇ Descargar PDF (mock; toast).
- Datos ficticios en `sample-data.ts` (`personnelRecords`).

## 7. Pantalla CALENDARIOS (`dashboard.calendar.tsx`)

- Dialogo "Agregar evento": radio para **Evento de un día** vs. **Evento con fecha inicio y fin** (mostrar segundo `Input date` cuando aplica).
- Modernizar tarjetas de "Próximos eventos": según `type`, botón contextual que abre Gmail (`https://mail.google.com/mail/?view=cm&fs=1&to=&su=...&body=...`) en nueva pestaña:
  - birthday → 🎂 Enviar saludo
  - anniversary → 🎉 Enviar saludo
  - onboarding/ingreso → 👋 Enviar bienvenida
  - offboarding/egreso → 🚪 Enviar despedida
  - company → 🏢 Comunicar evento

## 8. Sample data (`src/lib/sample-data.ts`)

- Extender `Employee` con `personalEmail`, ampliar `Exit` con `position`, `personalEmail`.
- Agregar `personnelRecords` (N° legajo…).
- Agregar arrays de tareas próximas 7 días para onboarding y offboarding.
- Agregar comparaciones YoY para KPIs de Resumen.

## Notas técnicas

- Sin cambios de librerías. Reutilizar `Tooltip`, `RadioGroup`, `Dialog`, `DropdownMenu` ya presentes en shadcn.
- Persistencia: sólo estado local (`useState`) para hides/toggle/selección — no se toca backend.
- Sin cambios a landing/login/root.

## Archivos afectados

Editar: `src/components/dashboard-shell.tsx`, `src/lib/sample-data.ts`, `src/routes/dashboard.index.tsx`, `src/routes/dashboard.onboarding.tsx`, `src/routes/dashboard.offboarding.tsx`, `src/routes/dashboard.payroll.tsx`, `src/routes/dashboard.calendar.tsx`.
Crear: `src/routes/dashboard.records.tsx`, `src/components/checklist-panel.tsx` (opcional para compartir lógica).
