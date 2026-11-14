import { sql } from "@/config/database";

type Listener = () => void;
type MapListener = (layer: string) => void;

type Hub = {
  started: Promise<void> | null;
  listeners: Map<string, Set<Listener>>;
  mapStarted?: Promise<void> | null;
  mapListeners?: Set<MapListener>;
};

declare global {
  var __pawmapRealtime: Hub | undefined;
}

// One LISTEN connection per server process, fanned out to open browser tabs.
const hub: Hub = (globalThis.__pawmapRealtime ??= { started: null, listeners: new Map() });
hub.mapListeners ??= new Set();

function ensureListening() {
  hub.started ??= sql
    .listen("pawmap_notifications", (payload) => {
      try {
        const { users } = JSON.parse(payload) as { users: string[] };
        for (const id of users) hub.listeners.get(id)?.forEach((fn) => fn());
      } catch {
        // ignore malformed payloads
      }
    })
    .then(() => undefined)
    .catch((err) => {
      hub.started = null;
      console.error("[realtime] LISTEN failed", err);
    });
  return hub.started;
}

export async function subscribeToNotifications(userId: string, fn: Listener) {
  await ensureListening();
  let set = hub.listeners.get(userId);
  if (!set) hub.listeners.set(userId, (set = new Set()));
  set.add(fn);
  return () => {
    set!.delete(fn);
    if (set!.size === 0) hub.listeners.delete(userId);
  };
}

// Map layers that changed (see migration 0007): "rescues", "lostfound", "shelters", "services".
function ensureMapListening() {
  hub.mapStarted ??= sql
    .listen("pawmap_map", (layer) => hub.mapListeners!.forEach((fn) => fn(layer)))
    .then(() => undefined)
    .catch((err) => {
      hub.mapStarted = null;
      console.error("[realtime] LISTEN pawmap_map failed", err);
    });
  return hub.mapStarted;
}

export async function subscribeToMapChanges(fn: MapListener) {
  await ensureMapListening();
  hub.mapListeners!.add(fn);
  return () => {
    hub.mapListeners!.delete(fn);
  };
}
