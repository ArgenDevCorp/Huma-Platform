# Plan — Ajustes branding, dark mode y panel interno

Trabajo grande dividido en 6 bloques. Confirmá si querés que avance con todo o priorizar algún bloque primero.

## 1. Fondos orgánicos consistentes (Hero, Features, Precios, Calculadora, Login)
- Editar `src/components/hero-decor.tsx`: **eliminar las curvas SVG** y los puntos. Dejar sólo blobs radiales con `#6e1b87`, `#8d64c6`, `#dbf4d6`, `#d4e0cc` + blur fuerte y transparencias.
- Añadir `<HeroDecor>` a las secciones **Precios** y **Calculadora** en `src/routes/index.tsx` con `z-0` + contenido `relative z-10`.
- En `auth-layout.tsx` quitar la `<svg>` de curvas del panel izquierdo (mantener blobs).

## 2. Título nuevo en landing
- Antes de "People Analytics" agregar un H2 grande:
  - Texto: **"Así se ve HUMA por dentro"**
  - Estilo: `font-black tracking-tight text-5xl/6xl` con `bg-clip-text` degradé `#6e1b87 → #8d64c6`.

## 3. Botón "Quiero ser parte"
- Reemplazar el handler por un `<a href="https://forms.gle/REEMPLAZAR-HUMA" target="_blank" rel="noopener noreferrer">`.
- Constante `HUMA_FORM_URL` arriba del archivo para reemplazo fácil.

## 4. Dark mode suave (Linear/Notion/Stripe)
- Reescribir variables `.dark` en `src/styles.css` con tonos ciruela/violeta profundo (no negro puro):
  - `--background: oklch(0.22 0.03 295)` (ciruela muy oscuro)
  - `--card: oklch(0.26 0.035 295)`
  - `--muted/secondary` en grises violáceos
  - Bordes suaves `oklch(1 0 0 / 8%)`
- Verificar que `login` y panel interno hereden bien (login ya usa `bg-background`/`text-foreground` a través de AuthLayout — revisar contrastes del panel derecho en dark).
- Ajustar `huma-section-a/b` dark para que sean más sutiles.

## 5. Panel interno — Header + Sidebar
- **Header (`dashboard-shell.tsx`)**: reemplazar branding actual por `<HumaLogo size="md" />` (mismo de la landing). A la derecha alinear: campana 🔔, `ThemeToggle`, botón "Salir" (logout → `/login`).
- **Sidebar**: items con iconos lucide:
  - Resumen → `/dashboard`
  - Onboarding → `/dashboard/onboarding`
  - Calendarios → `/dashboard/calendar` (nuevo)
  - Encuestas → `/dashboard/surveys`
  - Analytics → `/dashboard/analytics`
  - Administración → `/dashboard/admin`
- Añadir `<HeroDecor>` con `opacity-30` como fondo absoluto del sidebar.

## 6. Calendario tipo Google + auto-eventos empleados
- Nueva ruta `src/routes/dashboard.calendar.tsx`.
- Top bar: botón **"+ Agregar evento"**, selects de mes/año (default = hoy), categorías chips (Cumpleaños, Ingresos, **Primer mes en HUMA**, **Aniversario**).
- Grid mensual estilo Google Calendar (7 cols × ~5 filas), click en día → dialog crear/editar evento. Click en evento existente → editar/eliminar.
- Estado en memoria (`useState`) + auto-derivar eventos desde `sample-data.ts` empleados:
  - cumpleaños (fecha nacimiento)
  - aniversarios (fecha ingreso, años cumplidos)
  - primer mes (fecha ingreso + 30d, año actual)
  - ingresos (fecha ingreso = hoy)
- Debajo del grid: lista resumen con tarjetas (formato actual: día | título · equipo · botones Enviar Mail / Programar / Acciones).

## 7. Notificaciones (campana)
- Dropdown moderno (Popover shadcn) desde el header.
- Estado local con notificaciones leídas/no leídas (mock derivado de empleados).
- No leídas: fondo `accent/40`, punto violeta. Leídas: opacidad reducida.
- Acciones: **"Marcar todas como leídas"**, **"Limpiar notificaciones"**.
- Ejemplos sembrados: cumpleaños hoy, primer mes, encuesta pendiente, nuevo ingreso, onboarding pendiente.

---

## Archivos a tocar/crear
- ✏️ `src/components/hero-decor.tsx`
- ✏️ `src/components/auth-layout.tsx`
- ✏️ `src/routes/index.tsx`
- ✏️ `src/styles.css`
- ✏️ `src/components/dashboard-shell.tsx`
- ➕ `src/components/notifications-popover.tsx`
- ➕ `src/components/calendar-event-dialog.tsx`
- ➕ `src/routes/dashboard.calendar.tsx`
- ✏️ `src/lib/sample-data.ts` (si falta data de empleados con fechas)

## Notas
- Todo en frontend, sin backend nuevo (datos mock en memoria).
- URL del Google Form: placeholder `https://forms.gle/REEMPLAZAR-HUMA` — reemplazable en una constante.
- Mantener paleta y tokens existentes; no introducir colores nuevos fuera de los 4 indicados.

¿Procedo con los 7 bloques en este orden, o querés que priorice alguno (ej. primero calendario + notificaciones, después dark mode)?
