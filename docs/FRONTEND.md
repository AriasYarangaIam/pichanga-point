# Pichanga Point — Arquitectura del Frontend

## 1. Stack Técnico del Frontend
* **Framework base:** **Astro (SSR)** — Sirve HTML limpio y rápido para el catálogo público y las fichas de complejos.
* **Interactividad puntual:** **Preact + `@preact/signals`** montados únicamente como *Islas de Astro* (`client:load` o `client:visible`) donde existe estado reactivo (filtros interactivos, grilla de horarios, checkout rápido y panel B2B).
* **Estilos:** **Tailwind CSS v4** conectado a los *Design Tokens* definidos en `docs/design.md`.
* **Cliente de datos:** **Hono RPC (`hc<AppType>`)** consumiendo `/_api/v1/*` con tipado estricto de extremo a extremo.

---

## 2. Mapa de Rutas Web (Sin colisiones con `/_api/v1/*`)

| Ruta | Renderizado | Acceso | Propósito |
| :--- | :--- | :--- | :--- |
| `/` | Astro SSR + Isla de filtros | Pública | Catálogo principal de complejos deportivos por distrito/comuna y deporte. |
| `/canchas/[slug]` | Astro SSR + Isla de grilla | Pública | Ficha del complejo, selección de cancha y reserva de horario en vivo. |
| `/login` y `/registro` | Astro + Isla de formulario | Pública | Inicio de sesión y creación de cuenta. |
| `/mis-reservas` | Astro SSR + Isla de lista | `PLAYER` | Próximas pichangas, historial y cancelación. |
| `/panel` | Astro SSR + Isla B2B | `VENUE_ADMIN` | Agenda diaria/semanal del complejo y bloqueos manuales. |
| `/panel/canchas` | Astro SSR + Isla B2B | `VENUE_ADMIN` | Gestión de canchas y tarifas. |

---

## 3. Estructura de Carpetas

```text
src/
├── styles/
│   └── global.css              # Tailwind v4 + Design Tokens (:root de docs/design.md)
├── layouts/
│   ├── BaseLayout.astro        # Shell público mobile-first (Header + Bottom Nav en móvil)
│   └── AdminLayout.astro       # Shell B2B operativo (Sidebar/Header azul marino)
├── pages/
│   ├── index.astro             # Catálogo B2C con paginado por query (?page=1&district=...)
│   ├── canchas/[slug].astro    # Ficha de complejo + grilla horaria
│   ├── login.astro
│   ├── registro.astro
│   ├── mis-reservas.astro
│   └── panel/
│       ├── index.astro         # Agenda del administrador
│       └── canchas.astro       # Gestión de tarifas
├── components/                 # Componentes Astro estáticos (0 KB de JS al cliente)
│   ├── VenueCard.astro         # Tarjeta de complejo (foto, distrito, deporte, tarifa)
│   ├── PriceBadge.astro        # Etiqueta sutil de tarifa referencial
│   ├── Pagination.astro        # Paginado SSR limpio por URL
│   └── BottomNav.astro         # Navegación inferior fija para celular
├── islands/                    # Componentes Preact + Signals (solo lo interactivo)
│   ├── CatalogFilters.tsx      # Selector de distrito/comuna, deporte y buscador
│   ├── BookingGrid.tsx         # Grilla horaria + conexión SSE + barra inferior de reserva
│   ├── LockCheckoutSheet.tsx   # Bottom Sheet móvil con temporizador de 10 min y confirmación
│   ├── AuthForm.tsx            # Login / Registro con validación instantánea
│   └── admin/
│       ├── AdminSchedule.tsx   # Agenda con datos del jugador y modal de bloqueo manual
│       └── PricingEditor.tsx   # Edición rápida de tarifa por cancha
└── lib/
    ├── api.ts                  # Cliente Hono RPC (hc<AppType>('/'))
    └── format.ts               # Formateo de Soles (céntimos -> "S/ 120") y hora Lima
```

---

## 4. Patrón de Interactividad y Tiempo Real (Preact Signals + SSE)

1. **Hidratación sin pantallas de carga:** Astro renderiza el HTML inicial con los horarios ya cargados desde el servidor. `BookingGrid.tsx` recibe esos datos iniciales en un `signal<Map<string, SlotStatus>>`.
2. **Actualización en vivo silenciosa:** Al montarse la isla, abre `new EventSource('/_api/v1/events/fields/' + fieldId)`. Cuando llega `event: slot_updated`, actualiza únicamente la celda afectada en el Signal sin recargar la página ni mostrar avisos técnicos.
3. **Paginado y filtros basados en URL:** El catálogo en `/` usa parámetros de URL (`?district=Miraflores&sport=FUTBOL_7&page=1`). Esto permite compartir enlaces filtrados por WhatsApp y mantiene el botón "Atrás" del navegador funcionando de forma natural.
4. **Manejo de conflictos (`409`):** Si dos jugadores tocan el mismo horario en el mismo instante, la isla captura el `409`, marca la celda como ocupada y muestra un mensaje humano simple: *"Ese horario acaba de ser tomado. Elige otra hora disponible."*

---

## 5. Reglas Técnicas para Agentes de IA
1. **Cero JavaScript innecesario:** Todo componente que no requiera estado reactivo ni eventos complejos debe construirse como `.astro`, nunca `.tsx`.
2. **Sin librerías de UI pesadas:** Prohibido instalar Material UI, Chakra o Ant Design. Usar Tailwind CSS v4 puro con los tokens de `docs/design.md`.
3. **Contratos estrictos:** Todas las llamadas al servidor pasan por `src/lib/api.ts` (Hono RPC). No usar `fetch` sin tipar.