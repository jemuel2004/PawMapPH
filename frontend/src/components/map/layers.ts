/*
 * The names of what the main map can show. Pages drawn on the server use them too, so this file has no map code.
 */

/** What the main map can show. Wildlife records come as tiles, the places as one list per layer. */
export type LayerKey = "observations" | "rescues" | "lostfound" | "shelters" | "services";
export type PlaceLayer = Exclude<LayerKey, "observations">;
export const LAYER_KEYS: LayerKey[] = ["observations", "rescues", "lostfound", "shelters", "services"];
export const PLACE_LAYERS: PlaceLayer[] = ["rescues", "lostfound", "shelters", "services"];

export const LAYER_LABELS: Record<LayerKey, string> = {
  observations: "Wildlife records",
  rescues: "Rescue cases",
  lostfound: "Lost and found pets",
  shelters: "Shelters and rescue groups",
  services: "Veterinary services",
};
/** For where there is little room. */
export const LAYER_SHORT: Record<LayerKey, string> = { observations: "Wildlife", rescues: "Rescues", lostfound: "Lost and found", shelters: "Shelters", services: "Vets" };

/** Report statuses grouped the way people think about them. */
export const RESCUE_GROUPS = [
  { id: "waiting", label: "Waiting for help", statuses: ["pending", "approved", "assigned"] },
  { id: "underway", label: "Rescue under way", statuses: ["accepted", "in_progress"] },
  { id: "closed", label: "Resolved", statuses: ["resolved", "unable_to_locate"] },
] as const;

/** Which places of each layer are shown. */
export type Show = { rescues: string[]; lostfound: string[]; verifiedShelters: boolean; verifiedServices: boolean };
export const SHOW_ALL: Show = { rescues: RESCUE_GROUPS.map((g) => g.id), lostfound: ["lost", "found"], verifiedShelters: false, verifiedServices: false };

export function isShown(layer: PlaceLayer, p: Record<string, unknown>, show: Show) {
  if (layer === "rescues") {
    const group = RESCUE_GROUPS.find((g) => (g.statuses as readonly string[]).includes(String(p.status)));
    return !group || show.rescues.includes(group.id);
  }
  if (layer === "lostfound") return show.lostfound.includes(String(p.kind));
  if (layer === "shelters") return !show.verifiedShelters || Boolean(p.verified);
  return !show.verifiedServices || Boolean(p.verified);
}

/** What identifies a place across reloads, so an open card can follow its changes. */
export const placeId = (layer: PlaceLayer, p: Record<string, unknown>) => String(layer === "rescues" ? p.ref : layer === "lostfound" ? p.id : p.slug);
