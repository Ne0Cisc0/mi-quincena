// Helpers puros para la sincronización nube: snapshots pendientes y decisiones de hidratación.

import { readRaw, writeRaw, removeItem } from "./storage.js";

export function pendingKey(userId) {
  return `mi-quincena:v1:pending:${userId}`;
}

export function snapshotString(data) {
  return JSON.stringify(data ?? null);
}

export function readPending(userId, storage) {
  const raw = readRaw(pendingKey(userId), storage);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || !value.snapshot || typeof value.snapshot !== "object" || Array.isArray(value.snapshot)) return null;
    return {
      rev: Number.isFinite(Number(value.rev)) ? Number(value.rev) : 1,
      snapshot: value.snapshot,
      savedAt: typeof value.savedAt === "string" ? value.savedAt : "",
    };
  } catch {
    return null;
  }
}

export function writePending(userId, pending, storage) {
  return writeRaw(pendingKey(userId), JSON.stringify(pending), storage);
}

export function clearPending(userId, storage) {
  return removeItem(pendingKey(userId), storage);
}

// Precedencia al hidratar: snapshot pendiente > remoto > caché local del usuario.
// shouldPush indica que hay cambios locales sin confirmar que deben subirse.
export function decideHydration({ remoteData, localData, pending } = {}) {
  const hasRemote = remoteData !== null && remoteData !== undefined;
  const hasLocal = localData !== null && localData !== undefined;
  const pendingSnapshot = pending && pending.snapshot && typeof pending.snapshot === "object" ? pending.snapshot : null;
  if (pendingSnapshot) {
    if (hasRemote && snapshotString(pendingSnapshot) === snapshotString(remoteData)) {
      return { data: pendingSnapshot, source: "remote-equals-pending", shouldPush: false, clearPending: true };
    }
    return { data: pendingSnapshot, source: "pending", shouldPush: true, clearPending: false };
  }
  if (hasRemote) return { data: remoteData, source: "remote", shouldPush: false, clearPending: false };
  if (hasLocal) return { data: localData, source: "local", shouldPush: true, clearPending: false };
  return { data: null, source: "empty", shouldPush: true, clearPending: false };
}

// Ignora ecos de nuestros propios pushes y eventos remotos mientras haya cambios locales sin subir.
export function shouldIgnoreRealtime({ dirty, inFlight, incoming, lastPushed, current, pending = false }) {
  if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) return true;
  if (dirty || inFlight || pending) return true;
  const incomingText = snapshotString(incoming);
  if (lastPushed && incomingText === lastPushed) return true;
  if (current && incomingText === snapshotString(current)) return true;
  return false;
}
