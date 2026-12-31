// Utilidades de fechas locales (sin zona horaria UTC) para Mi Quincena.

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function localIso(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isIsoDate(value) {
  if (typeof value !== "string") return false;
  const match = ISO_DATE_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(year, month - 1, day, 12);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export function parseLocalDate(value) {
  if (isIsoDate(value)) {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day, 12);
  }
  if (typeof value === "string" && value) {
    // Compatibilidad con fechas ISO con hora (p. ej. createdAt) o cadenas antiguas.
    const parts = value.slice(0, 10).split("-").map(Number);
    if (parts.length === 3 && parts.every(Number.isFinite)) {
      const date = new Date(parts[0] || 2000, (parts[1] || 1) - 1, parts[2] || 1, 12);
      if (!Number.isNaN(date.getTime())) return date;
    }
  }
  // Nunca lanzar por un valor corrupto: se comporta como fecha vacía (hoy).
  return new Date();
}

export function targetDateValid(value) {
  return isIsoDate(value);
}

export function periodKeyForDate(dateValue) {
  const date = parseLocalDate(dateValue);
  const half = date.getDate() <= 15 ? 1 : 2;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-Q${half}`;
}

export function periodBounds(period) {
  const start = period.half === 1 ? 1 : 16;
  const end = period.half === 1 ? 15 : new Date(period.year, period.month + 1, 0).getDate();
  return {
    start: localIso(new Date(period.year, period.month, start, 12)),
    end: localIso(new Date(period.year, period.month, end, 12)),
    startDay: start,
    endDay: end,
    key: `${period.year}-${String(period.month + 1).padStart(2, "0")}-Q${period.half}`,
  };
}

export function shiftPeriod(period, amount) {
  const serial = period.year * 24 + period.month * 2 + (period.half - 1) + amount;
  const year = Math.floor(serial / 24);
  const withinYear = serial - year * 24;
  return { year, month: Math.floor(withinYear / 2), half: (withinYear % 2) + 1 };
}

export function addDays(dateValue, days) {
  const date = parseLocalDate(dateValue);
  date.setDate(date.getDate() + days);
  return localIso(date);
}

export function addMonth(dateValue) {
  const date = parseLocalDate(dateValue);
  const year = date.getFullYear();
  const targetMonth = date.getMonth() + 1;
  const day = date.getDate();
  const lastDay = new Date(year, targetMonth + 1, 0).getDate();
  return localIso(new Date(year, targetMonth, Math.min(day, lastDay), 12));
}

export function fieldDateFor(period) {
  const today = localIso();
  const bounds = periodBounds(period);
  return today >= bounds.start && today <= bounds.end ? today : bounds.start;
}
