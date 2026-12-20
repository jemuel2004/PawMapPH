import type { CustomLayerInterface, Map as MapLibre } from "maplibre-gl";
import { keepDrawn } from "./basemaps";
import type { PlaceLayer } from "./layers";
import { goodFor3d } from "./view-3d";

/*
 * On the 3D map, close in, an animal stands beside the pin of every rescue case and lost or found
 * pet, and a little house beside that of every shelter. What draws them (./animals-3d, with
 * three.js) loads only when somebody comes that close.
 */

/** Where it starts to load: a little before they are due, so they are there in time. */
const NEARBY = 10;

export type Place = { layer: PlaceLayer; props: Record<string, unknown>; coords: [number, number] };
export type AnimalLayer = CustomLayerInterface & {
  /** The animal at a point of the screen, or within `reach` pixels of it. */
  at: (point: { x: number; y: number }, reach: number) => Place | null;
  /** Has the figure of the chosen place step forward, and stay while a group takes in its pin. */
  choose: (place: Place | null) => void;
  end: () => void;
};

const layers = new WeakMap<MapLibre, AnimalLayer>();
const chosen = new WeakMap<MapLibre, Place | null>();

/** Puts the animals on the map whenever it is in 3D. Returns how to take them off. */
export function keepAnimals(map: MapLibre) {
  let [on, loading] = [true, false];
  const put = () => {
    if (loading || map.getZoom() < NEARBY || map.getLayer("pm-animals") || !map.getTerrain() || !goodFor3d()) return;
    loading = true;
    import("./animals-3d").then(({ animalLayer }) => {
      loading = false;
      // The map may have closed or changed its looks meanwhile.
      if (!on || !map.getTerrain() || !map.getLayer("pm-places")) return;
      const layer = layers.get(map) ?? animalLayer(map);
      layers.set(map, layer);
      layer.choose(chosen.get(map) ?? null);
      map.addLayer(layer, "pm-places");
    }, () => {
      // Without them the map is still whole, so it goes on and doesn't ask again.
    });
  };
  const stop = keepDrawn(map, put);
  map.on("move", put);
  return () => {
    on = false;
    map.off("move", put);
    stop();
    layers.get(map)?.end();
    layers.delete(map);
  };
}

export const animalAt = (map: MapLibre, point: { x: number; y: number }, reach: number) => (map.getTerrain() ? (layers.get(map)?.at(point, reach) ?? null) : null);
export function chooseAnimal(map: MapLibre, place: Place | null) {
  chosen.set(map, place);
  layers.get(map)?.choose(place);
}
