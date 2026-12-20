import { MercatorCoordinate, type FilterSpecification, type Map as MapLibre } from "maplibre-gl";
import { BufferAttribute, BufferGeometry, Camera, CylinderGeometry, DirectionalLight, Group, HemisphereLight, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, Scene, Vector3, WebGLRenderer } from "three";
import { merge, piece } from "@/components/scene/models";
import { isDarkNow } from "@/components/layout/theme";
import { figureOf, numberOf } from "./animal-models";
import type { AnimalLayer, Place } from "./animals";
import { LAYER_COLORS } from "./icons";
import { placeId, type PlaceLayer } from "./layers";
import { calm } from "./view-3d";

/*
 * Draws the animals of ./animals with three.js into MapLibre's own picture, so mountains hide what is
 * behind them. Positions are worked out anew for every frame, in pixels from the middle of the map:
 * x to the east, y up and z to the south. The map moves the animals; by themselves they only stir
 * while it moves and a little after, as every stir means drawing the whole map again.
 */

/** Closer than this the globe has become a plane, which is what the math here expects. */
const FROM_ZOOM = 12;
const STANDING: PlaceLayer[] = ["rescues", "lostfound", "shelters"];
/** Places with a pin of their own, rather than one for their group. */
const SINGLE: FilterSpecification = ["all", ["!", ["has", "point_count"]], ["in", ["get", "layer"], ["literal", STANDING]]];
/** How wide a base is and how tall an animal, as a share of an animal's size. */
const [BASE, TALL] = [0.64, 1.25];
/** Places on the very same spot have their animals side by side, up to this many. */
const ABREAST = 3;

type Standing = Place & { look: string; root: Group; tail?: Object3D; head?: Object3D; turn: number; phase: number; row: number; here: boolean; grown: number };

const idOf = ({ layer, props }: Place) => `${layer}:${placeId(layer, props)}`;
const clamp = (value: number, min = 0, max = 1) => Math.min(Math.max(value, min), max);
/** Comes to rest a little beyond its size, then settles. */
const bounce = (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;

/** A soft round shadow of radius 1. */
function shadowGeometry() {
  const n = 24;
  const [points, colors]: [number[], number[]] = [[], []];
  for (let i = 0; i < n; i++) {
    const [a, b] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
    points.push(0, 0, 0, Math.cos(b), 0, Math.sin(b), Math.cos(a), 0, Math.sin(a));
    colors.push(0, 0, 0, 0.55, 0, 0, 0, 0, 0, 0, 0, 0);
  }
  return new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(points), 3)).setAttribute("color", new BufferAttribute(new Float32Array(colors), 4));
}

/** What an animal stands on: a disc in the color of its pin, with a white edge. */
const baseGeometry = (color: string) =>
  merge([piece(new CylinderGeometry(BASE, BASE + 0.05, 0.08, 28), "#ffffff", [0, 0.04, 0]), piece(new CylinderGeometry(BASE - 0.09, BASE - 0.09, 0.03, 28), color, [0, 0.085, 0])]);

export function animalLayer(map: MapLibre): AnimalLayer {
  const still = calm();
  const [scene, camera] = [new Scene(), new Camera()];
  const fur = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const shade = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  const windows = new MeshBasicMaterial();
  const [sky, sun] = [new HemisphereLight("#ffffff", "#a39c88"), new DirectionalLight("#fff6e6")];
  scene.add(sky, sun);
  const shadow = shadowGeometry();
  const bases = Object.fromEntries(STANDING.map((layer) => [layer, baseGeometry(LAYER_COLORS[layer])]));
  /** One of each look; the animals on the map are copies that share its shapes. */
  const patterns = new Map<string, Group>();
  const herd = new Map<string, Standing>();

  let renderer: WebGLRenderer | undefined;
  let chosen: { place: Place; at: number } | null = null;
  let [drawnAt, stirUntil, due] = [0, 0, 0];

  const stir = (ms = 2200) => {
    if (still || !herd.size) return;
    stirUntil = performance.now() + ms;
    map.triggerRepaint();
  };

  function stand(place: Place, row: number): Standing {
    const { look, build } = figureOf(place.layer, place.props);
    let pattern = patterns.get(look);
    if (!pattern) {
      const { root, tail, head } = build(fur, windows);
      if (tail) tail.name = "tail";
      if (head) head.name = "head";
      patterns.set(look, (pattern = root));
    }
    const animal = pattern.clone();
    animal.position.y = 0.1;
    const root = new Group().add(new Mesh(bases[place.layer], fur), animal);
    const under = new Mesh(shadow, shade);
    under.position.set(0.1, 0.01, 0.06);
    under.scale.setScalar(BASE * 1.5);
    root.add(under);
    scene.add(root);
    const n = numberOf(idOf(place));
    // Seen from the front and a little from the side, each its own way.
    return { ...place, look, root, tail: animal.getObjectByName("tail"), head: animal.getObjectByName("head"), turn: -0.5 - (n % 100) / 125, phase: n % 63, row, here: true, grown: still ? 1 : 0 };
  }

  /** Brings the animals in line with the pins on the map now. */
  function gather() {
    const now = new Map<string, Place>();
    if (map.getLayersOrder().length && map.getZoom() >= FROM_ZOOM && map.getSource("pm-places")) {
      for (const { geometry, properties } of map.querySourceFeatures("pm-places", { filter: SINGLE, validate: false })) {
        const place = { layer: properties.layer as PlaceLayer, props: properties, coords: (geometry as GeoJSON.Point).coordinates as [number, number] };
        now.set(idOf(place), place);
      }
      const id = chosen && idOf(chosen.place);
      if (chosen && id && STANDING.includes(chosen.place.layer) && !now.has(id)) now.set(id, herd.get(id) ?? chosen.place);
    }
    for (const [id, animal] of herd) animal.here = now.has(id);
    const rows = new Map<string, number>();
    for (const id of [...now.keys()].sort()) {
      const place = now.get(id)!;
      const spot = place.coords.map((c) => c.toFixed(4)).join();
      const row = rows.get(spot) ?? 0;
      rows.set(spot, row + 1);
      const standing = herd.get(id);
      if (standing?.look === figureOf(place.layer, place.props).look) Object.assign(standing, { props: place.props, row });
      else if (standing || row < ABREAST) {
        // A report that changed may be about another animal now.
        if (standing) scene.remove(standing.root);
        herd.set(id, stand(place, row));
      }
    }
    map.triggerRepaint();
  }
  const soon = () => {
    if (!due) due = window.setTimeout(() => { due = 0; gather(); }, 70);
  };
  const onData = (e: { sourceId?: string; isSourceLoaded?: boolean }) => {
    if (e.sourceId === "pm-places" && e.isSourceLoaded) soon();
  };
  const onMove = () => stir();
  map.on("sourcedata", onData);
  map.on("moveend", soon);
  map.on("move", onMove);

  return {
    id: "pm-animals",
    type: "custom",
    renderingMode: "3d",

    onAdd(_, gl) {
      if (!renderer) {
        renderer = new WebGLRenderer({ canvas: map.getCanvas(), context: gl });
        renderer.autoClear = false;
      }
      gather();
    },

    render(_, { defaultProjectionData: { mainMatrix, fallbackMatrix, projectionTransition }, projectionMatrix, fov }) {
      const time = performance.now();
      const passed = Math.min(time - drawnAt, 50);
      drawnAt = time;
      if (!renderer || !herd.size || projectionTransition > 0.5) return;

      const zoom = map.getZoom();
      const world = 512 * 2 ** zoom;
      const middle = MercatorCoordinate.fromLngLat(map.getCenter());
      const canvas = map.getCanvas();
      // MapLibre counts on the Mercator map from its north-western corner, with z up.
      camera.projectionMatrix.fromArray(projectionTransition ? fallbackMatrix : mainMatrix);
      camera.projectionMatrix.multiply(new Matrix4().set(1 / world, 0, 0, middle.x, 0, 0, 1 / world, middle.y, 0, 1 / world, 0, 0, 0, 0, 0, 1));
      // Animals count as a bit nearer than they are, or the houses around them would stand in them.
      const meter = world / 40_075_017 / Math.cos((map.getCenter().lat * Math.PI) / 180);
      const away = canvas.clientHeight / 2 / Math.tan(fov / 2);
      camera.projectionMatrix.elements[14] += (projectionMatrix[14] * Math.max(40, 50 * meter)) / away;

      const turn = (map.getBearing() * Math.PI) / 180;
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
      // The light comes from the upper left of the screen, however the map is turned.
      sun.position.set(-0.7 * cos - 0.8 * sin, 1.3, -0.7 * sin + 0.8 * cos);
      const night = isDarkNow();
      sky.intensity = night ? 1.25 : 1.9;
      sun.intensity = night ? 1.3 : 2.1;
      windows.color.set(night ? "#ffd27a" : "#a9d3e6");

      const size = 25 + 19 * clamp((zoom - FROM_ZOOM) / 4);
      const life = still ? 0 : clamp((stirUntil - time) / 500);
      let changing = life > 0;
      for (const [key, animal] of herd) {
        const { coords, root, tail, head, phase } = animal;
        const wanted = animal.here && zoom >= FROM_ZOOM ? 1 : 0;
        if (animal.grown !== wanted) {
          animal.grown = still ? wanted : clamp(animal.grown + (wanted ? passed / 420 : -passed / 160));
          changing = true;
        }
        if (!animal.grown && !animal.here) {
          scene.remove(root);
          herd.delete(key);
          continue;
        }
        const picked = chosen !== null && key === idOf(chosen.place);
        const s = size * (picked ? 1.25 : 1) * Math.max(bounce(animal.grown), 0.001);
        // Beside its pin, at the right of it on the screen. A house stands farther back, as its name is written under the pin.
        const aside = (picked ? 16 : 12) + size * BASE * (picked ? 1.25 : 1) + animal.row * size * (BASE * 2 + 0.16);
        const back = animal.layer === "shelters" ? size * 0.7 : 0;
        const pin = MercatorCoordinate.fromLngLat(coords);
        const at = new MercatorCoordinate(pin.x + (cos * aside + sin * back) / world, pin.y + (sin * aside - cos * back) / world);
        const ground = map.queryTerrainElevation(at.toLngLat()) ?? 0;
        const hop = picked && chosen && !still ? clamp(1 - (time - chosen.at) / 1100) : 0;
        if (hop) changing = true;
        root.position.set((at.x - middle.x) * world, ground * pin.meterInMercatorCoordinateUnits() * world + Math.abs(Math.sin(hop * Math.PI * 3)) * hop * 16, (at.y - middle.y) * world);
        root.scale.set(s, s * (1 + Math.sin(time / 260 + phase) * 0.018 * life), s);
        root.rotation.y = animal.turn;
        tail?.rotation.set(Math.sin(time / 110 + phase) * 0.4 * life, 0, tail.rotation.z);
        head?.rotation.set(0, Math.sin(time / 620 + phase) * 0.3 * life, 0);
      }
      if (changing) map.triggerRepaint();

      renderer.resetState();
      renderer.setViewport(0, 0, canvas.width, canvas.height);
      renderer.render(scene, camera);
    },

    at(point, reach) {
      const { clientWidth, clientHeight } = map.getCanvas();
      const onScreen = ({ root }: Standing, height: number) => {
        const { x, y } = new Vector3(0, height, 0).applyMatrix4(root.matrixWorld).applyMatrix4(camera.projectionMatrix);
        return { x: ((x + 1) / 2) * clientWidth, y: ((1 - y) / 2) * clientHeight };
      };
      let found: { place: Place; y: number } | null = null;
      for (const animal of herd.values()) {
        if (animal.grown < 0.6) continue;
        const [foot, top] = [onScreen(animal, 0), onScreen(animal, TALL)];
        const half = (foot.y - top.y) * 0.6;
        const on = Math.abs(point.x - foot.x) <= half + reach && point.y >= top.y - reach && point.y <= foot.y + half / 2 + reach;
        if (on && (!found || foot.y > found.y)) found = { place: { layer: animal.layer, props: animal.props, coords: animal.coords }, y: foot.y };
      }
      return found?.place ?? null;
    },

    choose(place) {
      const same = place && chosen && idOf(place) === idOf(chosen.place);
      chosen = place && { place, at: same ? chosen!.at : performance.now() };
      if (same) return;
      soon();
      stir();
    },

    end() {
      window.clearTimeout(due);
      map.off("sourcedata", onData);
      map.off("moveend", soon);
      map.off("move", onMove);
      if (map.getLayersOrder().length && map.getLayer("pm-animals")) map.removeLayer("pm-animals");
      for (const pattern of patterns.values()) pattern.traverse((part) => part instanceof Mesh && part.geometry.dispose());
      for (const thing of [shadow, ...Object.values(bases), fur, shade, windows]) thing.dispose();
      renderer?.dispose();
    },
  };
}
