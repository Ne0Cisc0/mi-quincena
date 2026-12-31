// Acceso seguro a localStorage: nunca lanza y reporta fallos de escritura/cuota.

import { normalizeData } from "./normalize.js";
import { sanitizeBcvCache, sanitizeBinanceCache, sanitizeBinanceP2PCache } from "./cache.js";

export const LOCAL_KEY = "mi-quincena:v1:local";
export const BCV_CACHE_KEY = "mi-quincena:v1:bcv-cache";
export const BINANCE_CACHE_KEY = "mi-quincena:v1:binance-cache";
export const BINANCE_P2P_CACHE_KEY = "mi-quincena:v1:binance-p2p-cache";
export const CORRUPT_BACKUP_KEY = "mi-quincena:v1:corrupt-backup";

export function userKey(userId) {
  return `mi-quincena:v1:${userId}`;
}

export function binanceCacheKey(userId) {
  return userId ? `mi-quincena:v1:binance-cache:${userId}` : BINANCE_CACHE_KEY;
}

export function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function readRaw(key, storage = defaultStorage()) {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

export function writeRaw(key, value, storage = defaultStorage()) {
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function removeItem(key, storage = defaultStorage()) {
  if (!storage) return false;
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function writeStored(key, data, storage = defaultStorage()) {
  return writeRaw(key, JSON.stringify(data), storage);
}

export function readStored(key, storage = defaultStorage()) {
  const raw = readRaw(key, storage);
  if (!raw) return null;
  try {
    return normalizeData(JSON.parse(raw));
  } catch {
    return null;
  }
}

// Devuelve el estado del almacenamiento local sin lanzar:
// corrupt=true si había contenido ilegible (raw conserva el texto para respaldo).
export function loadStoredData(key, storage = defaultStorage()) {
  if (!storage) return { data: null, corrupt: false, unavailable: true, raw: null };
  let raw;
  try {
    raw = storage.getItem(key);
  } catch {
    return { data: null, corrupt: false, unavailable: true, raw: null };
  }
  if (raw === null || raw === undefined) return { data: null, corrupt: false, unavailable: false, raw: null };
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { data: null, corrupt: true, unavailable: false, raw };
    }
    return { data: normalizeData(parsed), corrupt: false, unavailable: false, raw };
  } catch {
    return { data: null, corrupt: true, unavailable: false, raw };
  }
}

export function backupCorrupt(raw, storage = defaultStorage()) {
  if (typeof raw !== "string" || !raw) return false;
  return writeRaw(CORRUPT_BACKUP_KEY, raw, storage);
}

export function writeBcvCache(value, storage = defaultStorage()) {
  return writeStored(BCV_CACHE_KEY, value, storage);
}

export function readBcvCache(storage = defaultStorage()) {
  const raw = readRaw(BCV_CACHE_KEY, storage);
  if (!raw) return null;
  try {
    return sanitizeBcvCache(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeBinanceCache(value, userId, storage = defaultStorage()) {
  return writeStored(binanceCacheKey(userId), value, storage);
}

export function readBinanceCache(userId, storage = defaultStorage()) {
  const raw = readRaw(binanceCacheKey(userId), storage);
  if (!raw) return null;
  try {
    return sanitizeBinanceCache(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeBinanceP2PCache(value, storage = defaultStorage()) {
  return writeStored(BINANCE_P2P_CACHE_KEY, value, storage);
}

export function readBinanceP2PCache(storage = defaultStorage()) {
  const raw = readRaw(BINANCE_P2P_CACHE_KEY, storage);
  if (!raw) return null;
  try {
    return sanitizeBinanceP2PCache(JSON.parse(raw));
  } catch {
    return null;
  }
}
