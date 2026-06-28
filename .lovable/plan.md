# Mejoras Analytics · Calendarios · Onboarding

Estética común: títulos en MAYÚSCULAS extra-bold sin subtítulo, fondos claros, lila principal + turquesa `#17afb7` / `#83d7c4` como complementario, tarjetas redondeadas y sombras suaves.

## 1. Tokens globales (`src/styles.css`)

Agregar variables y mapear a `@theme inline`:

```
--teal: #17afb7;
--teal-soft: #83d7c4;
--coral-soft: #f4b8b0;
```

Reemplazar usos de `text-success` / `bg-success` / verdes claros en charts por las nuevas clases `text-teal` / `bg-teal`. (Para Recharts uso strings hex directamente).

## 2. ANALYTICS (`src/routes/dashboard.analytics.tsx`)

- Título `ANALYTICS` (font-black, 4xl, mayúsculas, sin subtítulo).
- Mantener filtros existentes (Desde/Hasta, mes, año, área).
- **Nueva navegación de secciones** como chips horizontales scrolleables:
  `Todo · Resumen general · Evolución de nómina · Rotación y permanencia · Composición · Onboarding · Clima · Insights`.
  - Si `Todo` → renderizar todos los bloques; cada bloque tiene `id` para scroll.
  - Si otro → renderizar solo ese bloque.
  - Estado local `activeSection`.
- **Color swap**: violeta como primera serie (`#A78BFA` / `#6e1b87`), turquesa `#17afb7` para datos positivos / segunda serie, `#83d7c4` para fills/hover. Reemplazar todos los verdes de Recharts.
- **Onboarding dentro de Analytics**:
  - Eliminar gráfico “Etapas con más tareas pendientes”.
  - Embudo más alto, etapas (Ingreso → Bienvenida → Documentación → Kit → Contrato → Onboarding completado → Encuesta primer mes), barras con degradé `var(--primary)→#17afb7`, mostrar % conversión entre pasos y cantidad de personas, padding vertical generoso.
- **Insights inteligentes**:
  - Botón destacado `DESCARGAR RESUMEN COMPLETO` → abre `Dialog` con:
    - Período (Desde/Hasta), Tipo (Solo período / vs mes anterior / vs año anterior), Formato (PDF / Imagen / Presentación / CSV-Excel).
    - Botón “Descargar” (genera blob CSV demo con los KPIs; los otros formatos muestran toast “Generando…” por ahora — simulado).
  - En cada `<Card>` de gráfico, agregar menu (`DropdownMenu` con ícono Download): PNG, SVG, CSV. Implementación: helpers que serialicen el SVG del Recharts container y disparen download; CSV desde los datos fuente.

## 3. CALENDARIOS (`src/routes/dashboard.calendar.tsx`)

- Título `CALENDARIOS` mayúsculas extrabold.
- **Tipos de evento** con paleta:
  - Cumpleaños → amarillo `#F6E7A1` + `Cake`
  - Aniversarios → violeta + `PartyPopper`
  - Primer mes → turquesa `#17afb7` + `Sprout`
  - Ingresos → verde suave `#B7E4C7` + `UserPlus`
  - Bajas → coral `#f4b8b0` + `UserMinus`
  - Eventos empresa → lila suave + `CalendarHeart`
- Chips de filtro arriba del grid; toggle por tipo.
- Botones `Hoy`, `Semana / Mes`, `+ Agregar evento`.
- Vista semanal: 7 columnas con eventos del día listados verticalmente.
- Grid mensual: indicadores tipo pill con color por tipo, hover translate-y, sombras suaves.
- **Resumen de próximos eventos** debajo: tarjetas con `[día grande] | tipo | nombre · team` y botones según tipo (bajas → Enviar mail despedida / Encuesta de baja; otros → Enviar mail / Programar / + Acciones).

## 4. ONBOARDING (`src/routes/dashboard.onboarding.tsx`)

Rediseño total:

- Título `ONBOARDING` mayúsculas extra-bold sin subtítulo.
- **Tabs grandes**: `Ingresos · Nómina · Bajas` (estado `mode`).
  - **Ingresos**: checklist de 10 pasos con checkbox, responsable (Select), fecha (Input date), botón “Automatizar” y “Adjuntar”.
  - **Nómina**: lista de acciones recurrentes (saludos cumple, aniversario, encuesta clima, etc.) con botón “Programar” / “Ver”.
  - **Bajas**: checklist offboarding 10 pasos misma estructura que Ingresos.
- **PRÓXIMOS HITOS**: solo ingresos / bajas / aniversarios derivados de `calendarEvents` + `employees`. Tarjetas `[día] [mes] | título | área` con botones Ver checklist / Enviar mail / Programar / Ver perfil.
- **NUEVOS INGRESOS EN PROCESO**: grid de tarjetas (avatar, nombre, puesto · área, fecha ingreso, progress %, “X de 7 pasos”, próxima acción, responsable, botón Ver onboarding).
- **ACCIONES PENDIENTES** (antes Tareas y Automatizaciones, movido abajo): tres columnas/secciones `Para hoy · Próximos 7 días · Programadas` con cards (tipo acción, persona, fecha y hora, responsable, estado, botones Completar / Reprogramar).

## 5. Sample data (`src/lib/sample-data.ts`)

Agregar:
- `onboardingSteps` (10), `offboardingSteps` (10), `payrollActions`.
- `pendingActions` con `bucket: "today" | "week" | "scheduled"`.
- `newHiresInProgress` con progress y nextAction.

No tocar sidebar, landing, login ni dashboard.index.

## 6. Verificación

`bun run build` y revisar tipado. Sin tests de UI; verificar runtime con un screenshot Playwright de cada ruta (`/dashboard/analytics`, `/dashboard/calendar`, `/dashboard/onboarding`).
