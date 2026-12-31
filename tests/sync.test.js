import test from "node:test";
import assert from "node:assert/strict";
import {
  clearPending,
  decideHydration,
  pendingKey,
  readPending,
  shouldIgnoreRealtime,
  snapshotString,
  writePending,
} from "../src/lib/sync.js";

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: (key) => { map.delete(key); },
  };
}

test("el pendiente se guarda por usuario y se lee íntegro", () => {
  const storage = memoryStorage();
  assert.equal(pendingKey("u1"), "mi-quincena:v1:pending:u1");
  const pending = { rev: 3, snapshot: { plans: [{ id: "p1" }] }, savedAt: "2026-12-29T10:00:00.000Z" };
  assert.equal(writePending("u1", pending, storage), true);
  assert.deepEqual(readPending("u1", storage), pending);
  assert.equal(readPending("u2", storage), null);
  clearPending("u1", storage);
  assert.equal(readPending("u1", storage), null);
});

test("un pendiente corrupto se ignora sin lanzar", () => {
  for (const raw of ["{roto", "null", "[]", JSON.stringify({ rev: 1, snapshot: "no" }), JSON.stringify({ snapshot: [] })]) {
    const storage = memoryStorage({ [pendingKey("u1")]: raw });
    assert.equal(readPending("u1", storage), null);
  }
});

test("decideHydration: el pendiente local siempre gana sobre lo remoto", () => {
  const pending = { snapshot: { plans: [{ id: "local" }] }, rev: 2 };
  const remoteData = { plans: [{ id: "remoto" }] };
  const decision = decideHydration({ remoteData, localData: { plans: [] }, pending });
  assert.equal(decision.source, "pending");
  assert.equal(decision.shouldPush, true);
  assert.equal(decision.clearPending, false);
  assert.equal(decision.data.plans[0].id, "local");
});

test("decideHydration: si el pendiente ya coincide con la nube no se vuelve a empujar", () => {
  const data = { plans: [{ id: "x" }] };
  const decision = decideHydration({ remoteData: data, pending: { snapshot: { plans: [{ id: "x" }] } } });
  assert.equal(decision.source, "remote-equals-pending");
  assert.equal(decision.shouldPush, false);
  assert.equal(decision.clearPending, true);
});

test("decideHydration: remoto gana a caché local, y local se sube si la nube está vacía", () => {
  const remote = { plans: [{ id: "remoto" }] };
  const local = { plans: [{ id: "local" }] };
  const fromRemote = decideHydration({ remoteData: remote, localData: local, pending: null });
  assert.equal(fromRemote.source, "remote");
  assert.equal(fromRemote.shouldPush, false);
  assert.equal(fromRemote.data, remote);

  const fromLocal = decideHydration({ remoteData: null, localData: local, pending: null });
  assert.equal(fromLocal.source, "local");
  assert.equal(fromLocal.shouldPush, true);
  assert.equal(fromLocal.data, local);

  const empty = decideHydration({});
  assert.equal(empty.source, "empty");
  assert.equal(empty.shouldPush, true);
  assert.equal(empty.data, null);
});

test("shouldIgnoreRealtime ignora ecos propios, cambios con dirty y datos inválidos", () => {
  const current = { plans: [{ id: "a" }] };
  const incoming = { plans: [{ id: "b" }] };
  assert.equal(shouldIgnoreRealtime({ dirty: true, incoming, current }), true);
  assert.equal(shouldIgnoreRealtime({ inFlight: true, incoming, current }), true);
  assert.equal(shouldIgnoreRealtime({ pending: true, incoming, current }), true);
  assert.equal(shouldIgnoreRealtime({ incoming: null, current }), true);
  assert.equal(shouldIgnoreRealtime({ incoming: [], current }), true);
  // Eco exacto de lo último que empujamos.
  assert.equal(shouldIgnoreRealtime({ incoming: current, lastPushed: snapshotString(current), current: {} }), true);
  assert.equal(shouldIgnoreRealtime({ incoming, lastPushed: snapshotString(incoming), current }), true);
  // Cambio remoto real con estado local limpio: sí se aplica.
  assert.equal(shouldIgnoreRealtime({ incoming, lastPushed: snapshotString(current), current }), false);
});
