// Fechas de Citify: todo se muestra en hora de Argentina, la de los usuarios.
//
// Dos trampas que estas funciones evitan:
//   1. Una fecha SIN hora ("2027-02-26", ej. el vencimiento de una promo) con
//      `new Date(...)` es medianoche UTC, que en Argentina es el dia ANTERIOR a
//      las 21 h: se mostraba "25 de feb". Se formatea sin convertir de zona.
//   2. `new Date().toISOString().slice(0, 10)` es el "hoy" de UTC: de 21 a 24 h
//      de Argentina ya es mañana, y una promo que vence hoy figuraba vencida.
//
// Ademas, formatear con una zona fija hace que el servidor (en UTC) y el
// navegador (en Argentina) dibujen el mismo texto: sin eso React tira un error
// de hidratacion y vuelve a dibujar la pantalla.

export const AR_TZ = 'America/Argentina/Buenos_Aires'

/** "Hoy" en Argentina, como YYYY-MM-DD (para comparar con fechas de la base). */
export function todayAR(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: AR_TZ }).format(now)
}

function parseDateOnly(ymd: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd)
  if (!m) return null
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12))
}

/** Formatea una fecha sin hora (YYYY-MM-DD) tal cual, sin correrla de dia. */
export function formatDateOnly(
  ymd: string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' },
): string {
  const d = parseDateOnly(ymd)
  return d ? d.toLocaleDateString('es-AR', { ...options, timeZone: 'UTC' }) : ymd
}

/** Dias que faltan desde hoy (Argentina) hasta una fecha sin hora. 0 = vence hoy. */
export function daysUntil(ymd: string, now: Date = new Date()): number {
  const target = parseDateOnly(ymd)
  const today = parseDateOnly(todayAR(now))
  if (!target || !today) return 0
  return Math.round((target.getTime() - today.getTime()) / 86_400_000)
}

/** Fecha y hora de un instante (timestamptz / ISO), en hora de Argentina. */
export function formatDateTimeAR(
  iso: string,
  options: Intl.DateTimeFormatOptions = { dateStyle: 'short', timeStyle: 'short' },
): string {
  const d = new Date(iso)
  // 24 h ("10:45"), como se usa en Argentina. Con "a. m." Node y Chrome no
  // coinciden en el espacio de antes (uno usa un espacio angosto especial) y
  // React lo toma como diferencia de hidratacion.
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('es-AR', { hourCycle: 'h23', ...options, timeZone: AR_TZ })
}

/** Solo la fecha de un instante (timestamptz / ISO), en hora de Argentina. */
export function formatInstantDateAR(
  iso: string,
  options: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short', year: 'numeric' },
): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('es-AR', { ...options, timeZone: AR_TZ })
}
