# Analytics

Tablero de personas de la empresa (`/dashboard/analytics`, `src/routes/dashboard.analytics.tsx`).
Los números de personas se calculan en la base (`public.analytics_people`, armado en
`src/lib/analytics/people.ts`); las metas, el costo de la rotación y las alertas en
`src/lib/analytics-model.ts`; el clima sale de la última encuesta de clima cerrada (B5).

## Quién lo ve

- Sin `analytics:view`: el aviso "No tenés acceso a Analytics" y nada más.
- Con `analytics:view`: todo el tablero. El clima pide además `surveys:view`.
- Con `analytics:edit` (o dueño / admin): además edita las metas y el costo por baja.

## Filtros

- **Período** ("Filtrar por período"). Un botón que muestra el período elegido y abre:
  - accesos rápidos: este mes, últimos 3 / 6 / 12 meses y este año. "Últimos N meses" son los N
    meses corridos que terminan hoy: 15 jun → 16 mar a 15 jun. Si hoy es el último día del mes
    son N meses enteros (31 may → 1 mar a 31 may, 30 jun → 1 abr a 30 jun), sin sumar un día de
    otro mes;
  - un calendario de rango (primer día y último día, nunca después de hoy, desde 2019);
  - **Aplicar** y **Cancelar**: nada cambia hasta aplicar.
- **Mes** y **Año**: eligen un mes entero o un año entero (cortado en hoy). Si el período es
  personalizado muestran "Personalizado" / "—". Los meses que todavía no empezaron no se pueden
  elegir.
  - Son de **una sola opción**. El servidor calcula sobre un único rango continuo
    `[desde, hasta]`: la rotación anualizada usa la nómina del primer y del último día y la
    cantidad de días, y las variaciones comparan contra el período anterior del mismo largo y
    contra las mismas fechas del año anterior. Meses salteados (por ejemplo enero y marzo) no se
    pueden sumar bien con esas definiciones sin cambiar el cálculo del servidor.
- **Área**: una o todas.
- **Mostrar valores**: pone el número sobre cada barra, punto de línea y porción. Vale también
  para las descargas PNG / SVG de cada gráfico y para el PDF. Para que no se pisen: en "Ingresos,
  bajas y nómina total" las barras del año anterior no llevan número, los ceros no se muestran y
  la nómina va en una etiqueta con fondo; en pantallas angostas ese gráfico no numera las barras y
  muestra la nómina cada algunos meses (siempre el último), según el ancho
  (`payrollLabelPlan` en `src/lib/analytics/chart-labels.ts`); en la rotación acumulada, en cada mes la línea más
  alta lleva el número arriba y la más baja abajo (sin ceros); las porciones en 0 no llevan número.
- Mientras llegan los datos de un período nuevo, los gráficos se ven atenuados y "Descargar
  resumen" queda deshabilitado (así el PDF o el CSV nunca muestran fechas nuevas sobre números
  viejos).

La lógica de períodos está en `src/lib/analytics/period.ts` (con tests).

## Indicadores y "?"

Cada indicador, tarjeta y gráfico tiene un botón **?** que explica de dónde sale el número y cómo
se calcula (textos en `src/locales/<idioma>/analytics.ts`, `info`; lista en
`src/lib/analytics/info.ts`). Se abre con teclado (Tab, Enter, Esc). Lo que conviene saber:

- La rotación es anualizada: bajas ÷ nómina promedio (primer y último día) × 365 ÷ días × 100.
- Cada indicador del período muestra dos variaciones: contra el período anterior (o el mes
  anterior en nómina y antigüedad) y contra el año anterior.
- "Finalización de onboarding" y el embudo son **estimaciones** por días desde el ingreso
  (30 días = completado); no leen el checklist de onboarding.
- La evolución mensual, la rotación acumulada, la rotación temprana y los ingresos por año usan
  el año calendario del último día del período.
- Costo de la rotación = bajas × costo de reemplazo por persona (supuesto editable en Metas).

## Descargas

- Por gráfico: PNG, SVG y CSV. Las imágenes llevan los colores reales del tema (las variables CSS
  se reemplazan al exportar, `src/lib/svg-export.ts`) y los valores si están activados.
- **Descargar resumen**:
  - CSV con indicadores, evolución mensual y tablas.
  - PDF: un informe limpio, sin menú, encabezado ni botones. Arriba: título, empresa, período,
    área y contenido (todo el tablero o solo la pestaña elegida); después indicadores y gráficos.
    Se arma fuera de pantalla al ancho de la hoja, sin animaciones y siempre en tema claro, y se
    imprime solo (`body[data-analytics-report]` en `src/styles.css`). Ningún gráfico ni tarjeta
    se corta entre dos páginas; las tablas anchas se ajustan al ancho de la hoja.
  - El PDF no incluye nombres de personas: la tarjeta de próximos aniversarios queda solo en
    pantalla (el informe es agregado).
  - Fechas y números van en el formato del idioma (es-AR: 1,4%; en-US: 1.4%).
