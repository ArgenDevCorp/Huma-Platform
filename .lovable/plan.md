
## Cambios a realizar

### 1. Navbar / Logo (`src/routes/index.tsx`)
- Reequilibrar isotipo + texto "huma": agrandar isotipo a `h-14 w-14` (mobile) / `h-16 w-16` (desktop) y reducir el texto a `text-3xl` / `text-4xl` para proporciones armoniosas.
- Recuperar el corte especial de la "h": renderizar la "h" como `<span>` aparte con `font-family` distinto o un SVG inline que reproduzca el corte/cierre superior visto en la imagen original (curva cortada al estilo del isotipo). Implementación: usar un `<svg>` inline para la "h" + texto "uma" al lado, todo lowercase bold, con kerning ajustado.
- Items del navbar (`Producto / Precios / Contacto`): subir a `text-base font-medium` para escalar con el branding.
- Botones `Iniciar sesión` y `Quiero ser parte`: subir a `size="default"` con `text-sm` consistente, ambos con altura `h-10` para jerarquía visual coherente.

### 2. Hero background (`src/routes/index.tsx` → `Hero`)
- Añadir capa SVG decorativa absolute, `pointer-events-none`, `opacity-[0.35]`, detrás del contenido:
  - 2-3 blobs orgánicos con `filter: blur(60px)` en `#6e1b87`, `#8d64c6`, `#dbf4d6`, `#d4e0cc`.
  - Curvas/ondas SVG (paths suaves) inspiradas en la forma humana del isotipo.
  - Líneas finas orgánicas (stroke 1px, opacity 0.15).
- Mantener integración con el halo actual; los elementos viven entre el halo y el contenido (z-index intermedio).

### 3. Dark mode más suave (`src/styles.css`)
- Reemplazar fondos casi-negros por violetas profundos estilo Linear/Notion:
  - `--background`: `oklch(0.22 0.025 285)` (violeta-gris profundo, no negro).
  - `--card`: `oklch(0.26 0.03 285)`.
  - `--muted`: `oklch(0.28 0.025 285)`.
  - Bordes más visibles: `oklch(1 0 0 / 14%)`.
- Actualizar `.huma-section-a/b` dark para usar gradientes violetas más claros (de `#1f1638` a `#2a1d4a`) en vez de `#150c26`.
- Añadir glows suaves a `.huma-glass` dark (box-shadow violeta).

### 4. Calendario (`src/routes/index.tsx`)
- Reemplazar literal `"Primer mes en HUMA"` → `"Primer mes en la empresa"` (chip superior y tarjetas de evento).

### 5. Iconos de contacto (Gmail / WhatsApp / Instagram) en CTA final
- Aumentar tamaño SVG de ~`h-6 w-6` a `h-8 w-8` y los contenedores a `h-14 w-14` con mejor contraste de fondo (blanco sólido sobre el gradiente) y borde sutil para legibilidad.

### 6. Login completo (`src/components/auth-layout.tsx`)
- Cabecera izquierda: reemplazar el cuadrado "H" + "HUMA" por el mismo componente de logo del landing (isotipo `huma-isotype.png` + texto "huma" con la "h" especial). Extraer a un componente compartido `src/components/huma-logo.tsx` y usarlo tanto en `Nav` como en `AuthLayout`.
- Fondo izquierdo: añadir mismas manchas/curvas orgánicas sutiles que el hero (versión compacta).
- Panel derecho: mantener gradiente pastel/violeta, reemplazar la cita de Marta por una frase institucional original, sin atribución a persona. Propuesta:
  > "Las empresas que escuchan, crecen. HUMA convierte cada voz de tu equipo en claridad, cultura y mejores decisiones."

### 7. Login hero text (`src/routes/login.tsx`)
- Cambiar `title="Bienvenido de nuevo"` → `"BIENVENIDO"` y aplicar estilo bold/uppercase grande (`text-5xl font-black tracking-tight`) en `AuthLayout` (ajustar la clase del `<h1>` o pasar variant).
- Subtítulo: `"Iniciá sesión en tu workspace HUMA."`.

### Archivos a modificar
- `src/routes/index.tsx` — navbar, hero bg, calendario, iconos contacto.
- `src/styles.css` — paleta dark mode más suave.
- `src/components/auth-layout.tsx` — logo, fondo decorativo, frase, título grande.
- `src/routes/login.tsx` — actualizar título/subtítulo.
- `src/components/huma-logo.tsx` (nuevo) — componente reutilizable isotipo + wordmark con "h" especial.

### Notas técnicas
- La "h" especial se implementa con SVG inline (path) para garantizar el corte característico independiente de la fuente del sistema; "uma" se mantiene como texto para legibilidad.
- Todas las decoraciones de fondo usan `aria-hidden` y `pointer-events-none`.
- No se tocan rutas, datos ni lógica de negocio.
