# Referencias visuales — Pichanga Point

Autoridad: `docs/DESIGN.md` manda en tokens, tipografía, estados y copy; `docs/FRONTEND.md`, en arquitectura técnica.
Estas capturas solo mandan en **layout, distribución de secciones, espaciado, densidad y anatomía de tarjetas/grilla**.
Ignorar en todas: paleta y modo oscuro, tipografías, textos de marketing, iconografía y elementos fuera del MVP.

## `01-catalogo-mobile.png` → Catálogo B2C (`/`)
- **Extraer:** buscador compacto, chips horizontales de categoría, secciones con encabezado, espaciado y densidad de tarjetas (foto, título, distrito, tarifa) y barra inferior de 3 accesos.
- **Ignorar:** alojamientos, fechas/huéspedes, favoritos, banner promocional, idioma y marca originales.
- **En Pichanga Point:** móvil 1 columna / tablet 2 / desktop 3; 12 por página; solo los 5 datos de `docs/DESIGN.md` §3.

## `02-selector-horarios-mobile.png` → Detalle de cancha y selector de horarios (`/canchas/[slug]`)
- **Extraer:** bloques de información y selección lado a lado, franja de fechas, horarios apilados con altura táctil, estado seleccionado nítido y números tabulares.
- **Ignorar:** tema oscuro, zonas horarias, duración, videollamada, textos de la persona y marca original.
- **En Pichanga Point:** tira de 7 días + grilla 07:00–23:00 con estados de `docs/DESIGN.md` §2; barra sticky y hoja de confirmación; sin calendario mensual.

## `03-panel-b2b-grilla-desktop.png` → Panel B2B (`/panel`)
- **Extraer:** grilla semanal (columnas de día, filas de hora), densidad de bloques con color de estado, navegación de fechas y drawer lateral de detalle con acciones.
- **Ignorar:** sidebar y chat, integraciones, husos horarios, modo oscuro, marca y funciones fuera del MVP.
- **En Pichanga Point:** barra azul marino (`docs/DESIGN.md` §3), bloques con jugador/teléfono/nota, "+ Bloquear horario" en libres y tarifas en `/panel/canchas`.

## Mis Reservas (`/mis-reservas`) — sin referencia visual
- Derivar estrictamente de `docs/DESIGN.md` §3 (Página 3) y `docs/FRONTEND.md`.
- Reutilizar los tokens, bordes `1px`, badges y anatomía de tarjetas creados en Catálogo y Selector de horarios; no improvisar estilos.
