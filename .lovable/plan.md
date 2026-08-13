# Iteración HUMA — Ajustes y mejoras generales

Objetivo: que HUMA se sienta una plataforma conectada (datos coherentes entre módulos), con acciones reales, mejor jerarquía visual y un modo oscuro propio de la marca.

## 1. Estado compartido de personas (base de todo)

Hoy cada módulo tiene sus propios datos mock, por eso aparecen contradicciones (4 candidatos vs 6 en onboarding). Se crea un único origen de datos de personas con estados:

```text
proximo_ingreso  →  en_onboarding  →  activo  →  en_offboarding  →  baja
```

Un store en el cliente (contexto + persistencia local) expone la lista y las acciones `iniciarOnboarding(persona)` y `darDeBaja(persona)`. Todos los módulos leen de ahí: Nómina, Onboarding, Offboarding, Legajos, Documentos, Calendario.

Reglas: una persona pertenece a un solo estado a la vez. Iniciar onboarding desde "Próximos ingresos" la mueve a "Colaboradores en proceso de onboarding" y desaparece de candidatos. Dar de baja desde Nómina la envía al flujo de Offboarding.

## 2. Onboarding — KPIs coherentes

- **Candidatos en proceso**: solo personas con propuesta aceptada + contrato firmado que aún no arrancaron (estado `proximo_ingreso`).
- **Colaboradores en proceso de onboarding**: personas con onboarding iniciado y tareas pendientes.
- **Tasa de finalización**: se mantiene, calculada sobre los que están en proceso.

Se ajustan los datos mock para que los números cierren y no se dupliquen personas.

## 3. Nómina — acciones

Columna "Acciones" en las cuatro pestañas:

| Pestaña | Acciones |
| --- | --- |
| Colaboradores actuales | Iniciar onboarding · Dar de baja |
| Próximos ingresos | Iniciar onboarding |
| Bajas | Iniciar onboarding (recontratación) |
| Historial de empleados | Iniciar onboarding · Dar de baja |

Botones rediseñados: compactos, redondeados, con icono, color semántico (verde/rojo suaves de la paleta HUMA), hover y tooltip cuando el texto se recorta. Cada acción abre su modal de confirmación y actualiza el estado compartido.

## 4. Onboarding y Offboarding — tareas por urgencia

"Pendientes de Onboarding" y "Pendientes de Offboarding" se agrupan en tres bloques cronológicos: **Hoy** (rojo), **Mañana** (naranja) y **Próximos 7 días** (gris). Misma estructura y componente en ambos módulos.

## 5. Documentos

- Se mueve en el menú lateral justo debajo de **Legajos**.
- "+ Nuevo documento": se elimina "Elegir de plantillas". Flujo único de 3 pasos — subir PDF → elegir tipo (las 10 categorías de Legajos) → seleccionar colaboradores con buscador y botón "Seleccionar todos".
- Pantalla principal: buscador por nombre de documento + filtro por tipo, combinables.

## 6. Notificación de firma

Al firmar un documento se genera una notificación en la campana: nombre del colaborador, nombre del documento, estado firmado y confirmación de archivado automático en su Legajo.

## 7. Ajustes — Personalizar menú

Lista completa de las 12 secciones actuales (Resumen, Onboarding, Nómina, Legajos, Documentos, Offboarding, Calendarios, Analytics, Encuestas, Plantillas, Administración, Ajustes), con reordenamiento por arrastre, interruptor para activar/desactivar cada sección y una vista previa del menú resultante. El sidebar respeta orden y visibilidad.

## 8. Modo oscuro rediseñado

Paleta dark propia, no una inversión:

- Fondo general: violeta muy oscuro / gris-violeta (nunca negro puro).
- Superficies y cards: un escalón más claras que el fondo, con bordes sutiles.
- Texto: blanco cálido y grises claros con contraste suficiente.
- Acentos: violeta, turquesa y verde HUMA en versiones más luminosas para que resalten sobre oscuro.

Se revisan sidebar, cards, gráficos, tablas, botones, inputs, modales, calendario, login, documentos y encuestas, ajustando los tokens y los lugares donde hoy hay colores fijos.

## 9. Plantillas

Primero la acción principal **+ Nueva plantilla**, y debajo las plantillas en grilla horizontal de cards (varias por fila, responsive) en lugar de la lista vertical larga.

## 10. Encuestas — Resultados por carpetas

Los resultados se agrupan en carpetas por categoría (Pulso, Clima, Capacitaciones, Eventos). Cada carpeta se despliega y muestra las encuestas realizadas (ej. Clima Q1 2026, Clima Q2 2026, Clima Anual 2025). Se mantienen los filtros de año, área y tipo.

## 11. Landing — precios en moneda local

Precios base en USD (Start 120, Growth 249, Scale 449) + enlace "🌎 Ver precio en moneda local" que abre un selector con banderas: Argentina, México, Colombia, Chile, Uruguay, Perú, Ecuador. Al elegir país se muestra el equivalente aproximado usando **tipo de cambio de venta**, indicando qué cotización se usó y la aclaración de que el valor es aproximado y puede variar.

Las cotizaciones arrancan como datos mock en un único módulo con la forma de una respuesta de API, para poder enchufar después una fuente real sin tocar la UI.

## Notas técnicas

- Store de personas: contexto React + `localStorage`, con selectores derivados por estado; los módulos consumen selectores en vez de arrays locales.
- Tokens dark: se reescribe el bloque `.dark` de `src/styles.css` y las utilidades `huma-*`; los charts leen los colores desde variables CSS.
- Notificaciones: lista en el mismo store, consumida por `notifications-popover`.
- Menú: orden + visibilidad persistidos y leídos por `dashboard-shell`.
- Cotizaciones: `getExchangeRates()` con datos mock y firma asíncrona lista para API.
