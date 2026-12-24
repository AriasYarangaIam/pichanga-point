# Pichanga Point — Diseño Visual, UX y Distribución de Pantallas

## 1. Principio Rector de Experiencia (Cero Ruido Técnico)
La interfaz de **Pichanga Point** está diseñada exclusivamente para deportistas y administradores de canchas.
* **Prohibido mostrar jerga técnica en la UI:** Nunca mostrar textos como *"Conectado a la API"*, *"Sincronización en tiempo real SSE"*, *"Modo MVP"*, *"Base de datos"*, códigos HTTP (`409`, `500`) ni indicadores de tecnología.
* **Lenguaje directo y cotidiano:** Usar términos naturales del usuario: *Buscar cancha*, *Distrito*, *Hoy*, *Disponible*, *Reservado*, *Confirmar pichanga*.
* **Objetivo de interacción:** Que un jugador encuentre una cancha en su distrito y la separe en **3 toques** desde el celular, sin llamadas ni mensajes de WhatsApp.

---

## 2. Dirección de Arte y Tokens Visuales

* **Atmósfera:** Claro y luminoso (*Light Mode*). Máxima legibilidad al aire libre y bajo el sol.
* **Personalidad:** **Deportivo Utilitario** (estilo Strava / Playtomic). Tarjetas nítidas con bordes de `1px`, fotos reales de canchas como protagonistas y cero adornos innecesarios.
* **Tipografía:** `Inter` (o `Geist Sans`) con **números tabulares (`tabular-nums`)** obligatorios en horarios (`20:00`), precios (`S/ 120`) y el contador regresivo (`09:45`).

```css
:root {
  /* Marca: Verde Césped Profundo + Azul Marino */
  --color-primary: #15803D;        /* Botones principales (Reservar, Confirmar) */
  --color-primary-hover: #166534;
  --color-primary-soft: #DCFCE7;   /* Etiquetas de confirmación / disponible */

  --color-secondary: #0F172A;      /* Títulos, barra superior, panel B2B */
  --color-secondary-muted: #334155;

  /* Superficies y Neutros */
  --color-bg: #F8FAFC;
  --color-surface: #FFFFFF;
  --color-border: #E2E8F0;
  --color-text: #0F172A;
  --color-text-muted: #64748B;

  /* Estados de Horario */
  --slot-available-bg: #FFFFFF;
  --slot-available-border: #CBD5E1;
  --slot-locked-bg: #FEF3C7;       /* Ámbar suave: alguien lo está reservando */
  --slot-locked-text: #92400E;
  --slot-confirmed-bg: #F1F5F9;    /* Gris neutro: ocupado */
  --slot-confirmed-text: #94A3B8;
  --slot-admin-block-bg: #E0E7FF;  /* Índigo suave: bloqueo manual en panel B2B */
  --slot-admin-block-text: #3730A3;
  --slot-error: #DC2626;
}
```

---

## 3. Distribución de Páginas y Secciones

### Página 1: Catálogo Principal (`/`)
Enfocada 100% en descubrir complejos deportivos rápido. Consta de **4 secciones**:
1. **Barra superior minimalista:** Logo de *Pichanga Point* a la izquierda; botón de acceso (*Ingresar* o iniciales del usuario) a la derecha.
2. **Bloque de búsqueda y filtros (Compacto):**
   * Selector de **Distrito / Comuna** (ej. Todos, Miraflores, Surco, San Borja, Los Olivos).
   * Chips horizontales deslizables de **Deporte** (*Fútbol 7*, *Fútbol 5*, *Vóley*, *Pádel*).
   * Buscador simple por nombre del complejo.
3. **Grilla de Complejos Deportivos:**
   * **Móvil:** 1 columna | **Tablet:** 2 columnas | **Desktop:** 3 columnas.
   * **Cada tarjeta (`VenueCard`) muestra solo 5 datos:** Foto de la cancha, Nombre del complejo, Distrito, Deportes disponibles y Tarifa desde (`S/ 120 / hora`, con etiqueta discreta *"Referencial"* si aún no está verificada por el dueño).
4. **Paginado limpio:**
   * **12 complejos por página.**
   * Controles simples al pie: `Anterior` · `Página 1 de 4` · `Siguiente` (en móvil, botones anchos fáciles de tocar).

---

### Página 2: Ficha de Complejo y Reserva (`/canchas/[slug]`)
Diseñada para convertir la visita en reserva sin distracciones. Consta de **4 secciones**:
1. **Cabecera del Complejo:** Foto principal, nombre, dirección exacta con enlace directo a abrir en Google Maps, y teléfono de referencia.
2. **Selector de Cancha y Fecha:**
   * Pestañas simples si el complejo tiene varias canchas (*Cancha 1*, *Cancha 2*).
   * Tira horizontal de **7 días** (*Hoy*, *Mañana*, *Jue 25*...) para cambiar de fecha con un toque.
3. **Grilla de Horarios (07:00 a 23:00):**
   * Bloques táctiles de `44px+` de alto con la hora y el precio.
   * **Libre:** Fondo blanco, borde nítido, texto oscuro.
   * **En proceso:** Fondo ámbar suave, etiqueta *"En espera"*.
   * **Ocupado:** Fondo gris claro, texto atenuado, no clickeable.
4. **Barra Inferior Fija (*Sticky Bottom Bar*) y Hoja de Confirmación:**
   * Al tocar una hora libre, sube una barra inferior con: `Hoy · 20:00 - 21:00 · S/ 120` y el botón verde **"Reservar"**.
   * Al tocar **"Reservar"**, se abre una hoja modal limpia (*Bottom Sheet*) con el resumen de la pichanga, el reloj discreto (*"Tienes 09:50 para confirmar"*), un campo opcional de nota y el botón **"Confirmar reserva"**.

---

### Página 3: Mis Reservas (`/mis-reservas`)
Consta de **2 secciones**:
1. **Próximas Pichangas:** Tarjetas con fecha, hora, nombre del complejo, dirección y botón de *Cancelar reserva*.
2. **Historial:** Lista compacta y paginada (10 por página) de reservas pasadas o canceladas.

---

### Página 4: Panel del Administrador (`/panel`)
Interfaz limpia con barra superior en **Azul Marino** (`--color-secondary`) para diferenciarla visualmente del sitio de jugadores. Consta de **3 secciones**:
1. **Cabecera Operativa:** Selector de fecha (Hoy / Calendario) y resumen rápido del día (ej. *8 horas reservadas · 6 libres*).
2. **Agenda del Complejo (Vista por Cancha):**
   * Lista cronológica o grilla por cancha.
   * Cada bloque ocupado muestra directamente el **Nombre del jugador**, su **teléfono** (con botón rápido de llamar o abrir WhatsApp) y la nota de la reserva.
   * En cualquier bloque libre aparece el botón **"+ Bloquear horario"** para registrar en 2 clics a alguien que reservó por teléfono o mantenimiento.
3. **Gestión de Tarifas (`/panel/canchas`):** Tabla simple donde el dueño edita el precio por hora de cada cancha y presiona *Guardar*.

---

## 4. Navegación Móvil
* En pantallas móviles (`< 768px`), el sitio público incluye una **Barra de Navegación Inferior fija** con 3 accesos directos:
  1. **Explorar** (`/`)
  2. **Mis Reservas** (`/mis-reservas`)
  3. **Cuenta** (`/login` o perfil)
* Todos los elementos interactivos respetan un área táctil mínima de `44px × 44px`.