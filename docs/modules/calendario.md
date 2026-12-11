# Calendario (`/dashboard/calendar`)

Notas de la tanda "calendario-onboarding" (2027-02) sobre la vista de calendario.

## Feriados

- En la lista de cada día los feriados van **siempre primero** (mes, semana y lista).
- Cada feriado muestra la bandera del país (emoji armado con el código ISO; si el sistema no
  tiene la bandera se ve el ícono de bandera y el nombre del país queda como texto accesible).
- El país sale del feriado; si no lo tiene, de la provincia/estado (`AR-B` → AR), del país de la
  sede para los días de la empresa, o del país por defecto. Los días de convenio usan el país
  por defecto.

## Filtros

- **Categorías**: "elegir para filtrar". Sin ninguna elegida se ve todo; con una o más, solo
  esas. "Limpiar filtros" vuelve a todo. La elección queda en la URL (`?types=holiday,birthday`),
  así se puede compartir o volver atrás.
- **Sede**: siempre visible cuando la empresa tiene sedes (`?loc=<id>`). Los eventos de una
  persona (cumpleaños, aniversarios, primer mes, ingresos, egresos y ausencias) se filtran por la
  sede de la persona. Los feriados se filtran según dónde aplican (los de la sede elegida). Los
  eventos que carga la empresa (de cualquier categoría, incluso si se cargaron como cumpleaños o
  ingreso) y las fechas clave se muestran siempre.
- Lógica pura en `src/lib/calendar/filters.ts` (con pruebas en `filters.test.ts`).
