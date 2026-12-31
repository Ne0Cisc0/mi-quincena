import test from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  addMonth,
  fieldDateFor,
  isIsoDate,
  localIso,
  parseLocalDate,
  periodBounds,
  periodKeyForDate,
  shiftPeriod,
  targetDateValid,
} from "../src/lib/dates.js";

test("isIsoDate acepta solo fechas reales YYYY-MM-DD", () => {
  assert.equal(isIsoDate("2026-12-29"), true);
  assert.equal(isIsoDate("2024-02-29"), true);
  assert.equal(isIsoDate("2026-02-29"), false);
  assert.equal(isIsoDate("2026-13-01"), false);
  assert.equal(isIsoDate("2026-04-31"), false);
  assert.equal(isIsoDate("29/12/2026"), false);
  assert.equal(isIsoDate("2026-12-29T10:00:00Z"), false);
  assert.equal(isIsoDate(""), false);
  assert.equal(isIsoDate(null), false);
});

test("parseLocalDate nunca lanza y conserva el día local", () => {
  const date = parseLocalDate("2026-12-29");
  assert.equal(date.getFullYear(), 2026);
  assert.equal(date.getMonth(), 11);
  assert.equal(date.getDate(), 29);
  assert.equal(localIso(date), "2026-12-29");
  // Valores corruptos no lanzan.
  assert.ok(parseLocalDate("basura") instanceof Date);
  assert.ok(parseLocalDate(undefined) instanceof Date);
  // Compatibilidad con createdAt ISO con hora.
  assert.equal(localIso(parseLocalDate("2026-07-04T23:30:00.000Z")), "2026-07-04");
});

test("periodKeyForDate asigna primera quincena (1-15) y segunda (16-fin)", () => {
  assert.equal(periodKeyForDate("2026-12-01"), "2026-12-Q1");
  assert.equal(periodKeyForDate("2026-12-15"), "2026-12-Q1");
  assert.equal(periodKeyForDate("2026-12-16"), "2026-12-Q2");
  assert.equal(periodKeyForDate("2026-12-31"), "2026-12-Q2");
});

test("periodBounds calcula días y clave de cada quincena", () => {
  assert.deepEqual(periodBounds({ year: 2026, month: 11, half: 1 }), {
    start: "2026-12-01",
    end: "2026-12-15",
    startDay: 1,
    endDay: 15,
    key: "2026-12-Q1",
  });
  const second = periodBounds({ year: 2026, month: 1, half: 2 });
  assert.equal(second.start, "2026-02-16");
  assert.equal(second.end, "2026-02-28");
  assert.equal(second.endDay, 28);
  assert.equal(second.key, "2026-02-Q2");
});

test("shiftPeriod cruza meses y años sin perder quincenas", () => {
  assert.deepEqual(shiftPeriod({ year: 2026, month: 11, half: 2 }, 1), { year: 2027, month: 0, half: 1 });
  assert.deepEqual(shiftPeriod({ year: 2026, month: 0, half: 1 }, -1), { year: 2025, month: 11, half: 2 });
  assert.deepEqual(shiftPeriod({ year: 2026, month: 5, half: 1 }, 2), { year: 2026, month: 6, half: 1 });
});

test("addDays y addMonth respetan el calendario local", () => {
  assert.equal(addDays("2026-12-29", 3), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(addMonth("2026-01-31"), "2026-02-28");
  assert.equal(addMonth("2024-01-31"), "2024-02-29");
  assert.equal(addMonth("2026-12-15"), "2027-01-15");
});

test("targetDateValid y fieldDateFor son estrictos con fechas inválidas", () => {
  assert.equal(targetDateValid("2026-12-31"), true);
  assert.equal(targetDateValid("2026-02-30"), false);
  assert.equal(targetDateValid(""), false);
  const period = { year: 2020, month: 0, half: 1 };
  // Un período viejo devuelve su primer día como fecha por defecto.
  assert.equal(fieldDateFor(period), "2020-01-01");
});
