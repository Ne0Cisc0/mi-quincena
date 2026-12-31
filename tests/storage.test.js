import test from "node:test";
import assert from "node:assert/strict";
import {
  BINANCE_CACHE_KEY,
  BINANCE_P2P_CACHE_KEY,
  CORRUPT_BACKUP_KEY,
  LOCAL_KEY,
  backupCorrupt,
  binanceCacheKey,
  loadStoredData,
  readBinanceCache,
  readBinanceP2PCache,
  readRaw,
  readStored,
  removeItem,
  userKey,
  writeBinanceCache,
  writeBinanceP2PCache,
  writeRaw,
  writeStored,
} from "../src/lib/storage.js";

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
}

test("writeStored devuelve false si el almacenamiento falla o no existe", () => {
  const broken = { setItem() { throw new Error("QuotaExceededError"); }, getItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } };
  assert.equal(writeStored("k", { a: 1 }, broken), false);
  assert.equal(writeStored("k", { a: 1 }, null), false);
  assert.equal(readRaw("k", broken), null);
  assert.equal(readStored("k", broken), null);
  assert.equal(writeRaw("k", "v", broken), false);
  assert.equal(removeItem("k", broken), false);
  assert.equal(writeRaw("k", "v", undefined ?? null), false);
});

test("loadStoredData distingue vacío, corrupto, no disponible y datos válidos", () => {
  const valid = { plans: [{ id: "p1", title: "Luz", dueDate: "2026-01-05", amount: 10, currency: "USD", rate: 0 }] };
  const ok = loadStoredData(LOCAL_KEY, memoryStorage({ [LOCAL_KEY]: JSON.stringify(valid) }));
  assert.equal(ok.corrupt, false);
  assert.equal(ok.unavailable, false);
  assert.equal(ok.data.plans.length, 1);

  const empty = loadStoredData(LOCAL_KEY, memoryStorage());
  assert.equal(empty.data, null);
  assert.equal(empty.corrupt, false);

  for (const bad of ["{ esto no es json", "null", "[]", "\"texto\"", "42"]) {
    const corrupt = loadStoredData(LOCAL_KEY, memoryStorage({ [LOCAL_KEY]: bad }));
    assert.equal(corrupt.data, null);
    assert.equal(corrupt.corrupt, true);
    assert.equal(corrupt.raw, bad);
  }

  const thrown = { getItem() { throw new Error("SecurityError"); } };
  const unavailable = loadStoredData(LOCAL_KEY, thrown);
  assert.equal(unavailable.unavailable, true);
  assert.equal(unavailable.data, null);
});

test("backupCorrupt conserva el texto dañado bajo la clave de respaldo", () => {
  const storage = memoryStorage();
  assert.equal(backupCorrupt("{roto", storage), true);
  assert.equal(storage.map.get(CORRUPT_BACKUP_KEY), "{roto");
  assert.equal(backupCorrupt("", storage), false);
  assert.equal(backupCorrupt(null, storage), false);
});

test("las cachés de Binance están separadas por usuario y no se mezclan", () => {
  assert.notEqual(binanceCacheKey("user-a"), binanceCacheKey("user-b"));
  assert.equal(binanceCacheKey(""), BINANCE_CACHE_KEY);
  const storage = memoryStorage();
  const payload = {
    totalUsd: 12.5,
    assets: [{ asset: "USDT", free: 12.5, locked: 0, total: 12.5, priceUsd: 1, valueUsd: 12.5 }],
    fetchedAt: "2026-12-29T10:00:00.000Z",
  };
  assert.equal(writeBinanceCache(payload, "user-a", storage), true);
  assert.equal(readBinanceCache("user-a", storage).totalUsd, 12.5);
  assert.equal(readBinanceCache("user-b", storage), null);
});

test("las cachés corruptas se leen como null en lugar de romper la app", () => {
  const storage = memoryStorage({
    [BINANCE_CACHE_KEY]: "{corrupto",
  });
  assert.equal(readBinanceCache("", storage), null);
  const wrongShape = memoryStorage({
    [binanceCacheKey("u1")]: JSON.stringify({ totalUsd: 10, assets: "no" }),
  });
  assert.equal(readBinanceCache("u1", wrongShape), null);
  // La clave de datos del usuario usa el prefijo v1.
  assert.equal(userKey("abc"), "mi-quincena:v1:abc");
  assert.equal(readStored(userKey("abc"), memoryStorage()), null);
});

test("la tasa P2P usa una caché local pública y saneada", () => {
  const storage = memoryStorage();
  const value = {
    rateVESPerUSDT: 260.5,
    offerCount: 20,
    fetchedAt: "2026-12-29T10:00:00.000Z",
  };
  assert.equal(writeBinanceP2PCache(value, storage), true);
  assert.equal(readBinanceP2PCache(storage).rateVESPerUSDT, 260.5);
  assert.ok(storage.map.has(BINANCE_P2P_CACHE_KEY));
  assert.equal(readBinanceP2PCache(memoryStorage({ [BINANCE_P2P_CACHE_KEY]: "{broken" })), null);
});
