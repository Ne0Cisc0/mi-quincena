import test from "node:test";
import assert from "node:assert/strict";
import { fetchBcvRates, parseOfficialBcvHtml, parseRate, validateRates } from "../src/lib/bcv.js";

const okOfficial = `
<html><body>
  <div id="dolar"><strong>36,50</strong></div>
  <div id="euro"><strong>38,25</strong></div>
  <span>Fecha Valor: <span content="2026-12-29">lunes</span></span>
</body></html>`;

test("parseRate acepta solo formato es-VE estricto y rechaza puntos decimales", () => {
  assert.equal(parseRate("36,50"), 36.5);
  assert.equal(parseRate("1.234,56"), 1234.56);
  assert.equal(parseRate("40,0000"), 40);
  for (const bad of ["36.50", "1,234.56", "36,50 Bs", "", "abc", "0,00", "-1,00", "1e3", "36.50,1", null]) {
    assert.throws(() => parseRate(bad), /BCV|Formato/);
  }
});

test("validateRates exige tasas positivas, razonables y EUR mayor que USD", () => {
  assert.deepEqual(validateRates(parseRate("36,50"), 38.25), { usd: 36.5, eur: 38.25 });
  assert.throws(() => validateRates(0, 38), /rango/);
  assert.throws(() => validateRates(36, 36), /plausible/);
  assert.throws(() => validateRates(36, 30), /plausible/);
  assert.throws(() => validateRates(36, 200), /plausible/);
  assert.throws(() => validateRates("x", 40), /números válidos/);
});

test("parseOfficialBcvHtml extrae USD, EUR y fecha; ignora scripts y comentarios", () => {
  const html = `
    <!-- <div id="dolar"><strong>999,99</strong></div> -->
    <script>document.write('<div id="dolar"><strong>888,88</strong></div>')</script>
    ${okOfficial}`;
  const result = parseOfficialBcvHtml(html, "2026-12-29T12:00:00.000Z");
  assert.equal(result.usd, 36.5);
  assert.equal(result.eur, 38.25);
  assert.equal(result.effectiveDate, "2026-12-29");
  assert.equal(result.source, "BCV oficial");
  assert.equal(result.fetchedAt, "2026-12-29T12:00:00.000Z");
});

test("parseOfficialBcvHtml falla si falta una tasa o la relación es absurda", () => {
  assert.throws(() => parseOfficialBcvHtml("<div id=\"dolar\"><strong>36,50</strong></div>"), /euro/);
  assert.throws(() => parseOfficialBcvHtml(okOfficial.replace("38,25", "30,00")), /plausible/);
});

test("fetchBcvRates usa el BCV oficial cuando responde bien", async () => {
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url, options });
    return { ok: true, status: 200, text: async () => okOfficial };
  };
  const rates = await fetchBcvRates(fetcher);
  assert.equal(rates.usd, 36.5);
  assert.equal(rates.eur, 38.25);
  assert.equal(rates.source, "BCV oficial");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.redirect, "error");
  assert.equal(calls[0].options.cache, "no-store");
});

test("fetchBcvRates cae al respaldo bcv.today si el oficial falla", async () => {
  const calls = [];
  const fetcher = async (url) => {
    calls.push(url);
    if (calls.length === 1) return { ok: false, status: 503, text: async () => "" };
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ USD: "36,50", EUR: "38,25", effective_date: "2026-12-29" }),
    };
  };
  const rates = await fetchBcvRates(fetcher);
  assert.equal(calls.length, 2);
  assert.match(calls[1], /bcv\.today/);
  assert.equal(rates.usd, 36.5);
  assert.equal(rates.eur, 38.25);
  assert.equal(rates.effectiveDate, "2026-12-29");
  assert.match(rates.source, /respaldo/);
});

test("fetchBcvRates falla con BCV_UNAVAILABLE si ambos orígenes fallan o traen basura", async () => {
  const failing = async () => ({ ok: false, status: 500, text: async () => "" });
  await assert.rejects(() => fetchBcvRates(failing), (error) => error.code === "BCV_UNAVAILABLE");

  let count = 0;
  const garbage = async () => {
    count += 1;
    if (count === 1) return { ok: true, status: 200, text: async () => "<html>sin tasas</html>" };
    return { ok: true, status: 200, text: async () => JSON.stringify({ USD: "36,50", EUR: "1,00" }) };
  };
  await assert.rejects(() => fetchBcvRates(garbage), (error) => error.code === "BCV_UNAVAILABLE");

  const huge = async () => ({ ok: true, status: 200, text: async () => "x".repeat(1_000_001) });
  await assert.rejects(() => fetchBcvRates(huge), (error) => error.code === "BCV_UNAVAILABLE");
});
