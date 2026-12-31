/**
 * Esquemas TypeBox compartidos de todos los endpoints de `docs/API.md` §3.
 *
 * Único módulo de contratos de entrada (D5): los handlers de cada slice los
 * consumen; aquí no se monta HTTP ni se accede a base de datos.
 *
 * Los formatos (`uuid`, `date`, `date-time`, `email`) se registran en el
 * `FormatRegistry` de TypeBox porque `Value.Check` solo los evalúa si están
 * registrados.
 */
import { FormatRegistry, Type } from '@sinclair/typebox';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_TIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** `YYYY-MM-DD` con fecha de calendario real. */
function isCalendarDate(value: string): boolean {
  const match = DATE_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

FormatRegistry.Set('uuid', (value) => UUID_PATTERN.test(value));
FormatRegistry.Set('date', isCalendarDate);
FormatRegistry.Set(
  'date-time',
  (value) => DATE_TIME_PATTERN.test(value) && Number.isFinite(Date.parse(value)),
);
FormatRegistry.Set('email', (value) => EMAIL_PATTERN.test(value));

const uuid = () => Type.String({ format: 'uuid' });
const dateTime = () => Type.String({ format: 'date-time' });
const calendarDate = () => Type.String({ format: 'date' });

/** Valores del enum `sport_type` (`docs/DATABASE.md` §3). */
const sportType = () =>
  Type.Union([
    Type.Literal('FUTBOL_5'),
    Type.Literal('FUTBOL_7'),
    Type.Literal('FUTBOL_11'),
    Type.Literal('VOLEY'),
    Type.Literal('BASQUET'),
    Type.Literal('PADEL'),
  ]);

// Params
/** `GET /catalog/venues/:slug` (`docs/API.md` §3.B). */
export const slugParamsSchema = Type.Object({
  slug: Type.String({ minLength: 1 }),
});

/** `POST /reservations/:id/confirm` y `POST /reservations/:id/cancel` (y `PATCH /admin/reservations/:id/status`). */
export const idParamsSchema = Type.Object({
  id: uuid(),
});

/** `GET /catalog/fields/:fieldId/availability`, `POST /admin/fields/:fieldId/block`, `PATCH /admin/fields/:fieldId/pricing` y `GET /events/fields/:fieldId`. */
export const fieldIdParamsSchema = Type.Object({
  fieldId: uuid(),
});

/** `GET /admin/venues/:venueId/schedule` (`docs/API.md` §3.D). */
export const venueIdParamsSchema = Type.Object({
  venueId: uuid(),
});

// Bodies
/** `POST /auth/register` — D2: password mínimo 8, fullName y phone no vacíos, email con formato. */
export const authRegisterBodySchema = Type.Object({
  fullName: Type.String({ minLength: 1 }),
  email: Type.String({ format: 'email' }),
  phone: Type.String({ minLength: 1 }),
  password: Type.String({ minLength: 8 }),
});

/** `POST /auth/login` — D2: email con formato y password no vacío. */
export const authLoginBodySchema = Type.Object({
  email: Type.String({ format: 'email' }),
  password: Type.String({ minLength: 1 }),
});

/** `POST /reservations/lock` — `docs/API.md` §3.C, `docs/BACKEND.md` §5.B. */
export const reservationLockBodySchema = Type.Object({
  fieldId: uuid(),
  startAt: dateTime(),
  endAt: dateTime(),
});

/** `POST /reservations/:id/confirm` — body opcional en MVP. */
export const reservationConfirmBodySchema = Type.Object({
  notes: Type.Optional(Type.String()),
});

/** `POST /admin/fields/:fieldId/block` — D3: guestName obligatorio; guestPhone y notes opcionales. */
export const adminBlockBodySchema = Type.Object({
  startAt: dateTime(),
  endAt: dateTime(),
  guestName: Type.String({ minLength: 1 }),
  guestPhone: Type.Optional(Type.String()),
  notes: Type.Optional(Type.String()),
});

/** `PATCH /admin/fields/:fieldId/pricing` — `docs/API.md` §3.D, céntimos enteros ≥ 0. */
export const adminPricingBodySchema = Type.Object({
  hourlyPriceCents: Type.Integer({ minimum: 0 }),
});

/** `PATCH /admin/reservations/:id/status` — D4: solo admite `CANCELLED`. */
export const adminStatusBodySchema = Type.Object({
  status: Type.Literal('CANCELLED'),
  notes: Type.Optional(Type.String()),
});

// Queries
/** `GET /catalog/venues` — filtros opcionales (`docs/API.md` §3.B). */
export const catalogVenuesQuerySchema = Type.Object({
  district: Type.Optional(Type.String({ minLength: 1 })),
  sport: Type.Optional(sportType()),
  q: Type.Optional(Type.String()),
});

/** `GET /catalog/fields/:fieldId/availability` — fecha `YYYY-MM-DD` en `America/Lima`. */
export const availabilityQuerySchema = Type.Object({
  date: calendarDate(),
});

/** `GET /admin/venues/:venueId/schedule` — fecha `YYYY-MM-DD` en `America/Lima`. */
export const adminScheduleQuerySchema = Type.Object({
  date: calendarDate(),
});
