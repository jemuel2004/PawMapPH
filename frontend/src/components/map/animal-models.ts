import { Color, CylinderGeometry, Group, IcosahedronGeometry, type Material, Mesh, Quaternion, Vector3 } from "three";
import { box, CAT_COATS, cat, type Coat, DOG_COATS, dog, merge, type Parts, piece, shelter, spike, type V3 } from "@/components/scene/models";
import { placeId, type PlaceLayer } from "./layers";

/*
 * What stands on the 3D map: animals, and a house for each shelter. All face +x, with their feet at
 * the origin. Dogs, cats and the house are those of the home page; the others are built the same way,
 * from plain shapes. A lost or found pet wears the colors its report gives, a rescue case (whose
 * report has none) one of the usual coats.
 */

const DARK = "#1d1a18";
const ball = (r: number) => new IcosahedronGeometry(r, 1);
const sides = [-1, 1];
const darker = (color: string) => `#${new Color(color).multiplyScalar(0.62).getHexString()}`;

/** A rod from one point to another, thinner at its end. */
function rod(from: V3, to: V3, r0: number, r1: number, color: string) {
  const [a, b] = [new Vector3(...from), new Vector3(...to)];
  const along = b.clone().sub(a);
  const geo = new CylinderGeometry(r1, r0, along.length() * 1.08, 5);
  geo.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), along.normalize()));
  return piece(geo, color, a.add(b).multiplyScalar(0.5).toArray());
}

const rabbit = ({ main, second }: Coat) =>
  merge([
    piece(ball(0.36), main, [-0.12, 0.36, 0], [0, 0, 0], [1.15, 0.95, 0.92]),
    piece(ball(0.2), second, [0.17, 0.3, 0]),
    piece(ball(0.25), main, [0.26, 0.68, 0], [0, 0, 0], [1.1, 1, 0.95]),
    piece(box(0.1, 0.11, 0.15), second, [0.5, 0.61, 0]),
    piece(box(0.04, 0.05, 0.06), "#e58a9a", [0.56, 0.66, 0]),
    piece(ball(0.11), "#ffffff", [-0.54, 0.32, 0]),
    ...sides.flatMap((z) => [
      piece(box(0.05, 0.08, 0.04), DARK, [0.44, 0.75, z * 0.15]),
      piece(box(0.09, 0.5, 0.14), main, [0.14, 1.1, z * 0.11], [z * 0.14, 0, 0.16]),
      piece(box(0.03, 0.38, 0.07), "#eba6b2", [0.18, 1.1, z * 0.115], [z * 0.14, 0, 0.16]),
      piece(box(0.28, 0.1, 0.13), main, [0.16, 0.05, z * 0.15]),
    ]),
  ]);

/** A small bird on its feet. */
const perched = ({ main, second }: Coat) =>
  merge([
    piece(ball(0.34), main, [0, 0.54, 0], [0, 0, 0.35], [1.2, 0.95, 0.9]),
    piece(ball(0.24), second, [0.16, 0.5, 0]),
    piece(ball(0.25), main, [0.24, 0.95, 0]),
    piece(ball(0.17), second, [0.34, 0.91, 0]),
    piece(spike(0.08, 0.2, 4), "#f2a531", [0.47, 0.92, 0], [0, 0, -Math.PI / 2]),
    piece(box(0.46, 0.06, 0.2), darker(main), [-0.5, 0.36, 0], [0, 0, 0.5]),
    ...sides.flatMap((z) => [
      piece(box(0.05, 0.07, 0.04), DARK, [0.41, 1.01, z * 0.14]),
      piece(box(0.46, 0.26, 0.07), darker(main), [-0.1, 0.56, z * 0.3], [z * 0.12, 0, 0.35]),
      rod([0, 0.28, z * 0.1], [0.02, 0.03, z * 0.1], 0.03, 0.03, "#d98a3d"),
      piece(box(0.2, 0.04, 0.1), "#d98a3d", [0.07, 0.02, z * 0.1]),
    ]),
  ]);

/** A sea turtle (pawikan), for wildlife. */
const turtle = () =>
  merge([
    piece(new CylinderGeometry(0.56, 0.46, 0.14, 12), "#e2cf98", [0, 0.2, 0], [0, 0, 0], [1.1, 1, 0.92]),
    piece(ball(0.53), "#55773a", [0, 0.28, 0], [0, 0.3, 0], [1.08, 0.72, 0.9]),
    ...[[0, 0.63, 0, 0, 0], [0.3, 0.53, 0, 0, -0.62], [-0.3, 0.53, 0, 0, 0.62], [0, 0.53, 0.27, 0.66, 0], [0, 0.53, -0.27, -0.66, 0]].map(([x, y, z, rx, rz]) =>
      piece(new CylinderGeometry(0.11, 0.15, 0.06, 6), "#8fae4e", [x, y, z], [rx, 0, rz]),
    ),
    piece(ball(0.2), "#86a65c", [0.7, 0.4, 0], [0, 0, 0], [1.15, 0.9, 0.95]),
    piece(spike(0.07, 0.2, 4), "#86a65c", [-0.58, 0.18, 0], [0, 0, Math.PI / 2]),
    ...sides.flatMap((z) => [
      piece(box(0.05, 0.07, 0.05), DARK, [0.84, 0.47, z * 0.12]),
      piece(box(0.24, 0.08, 0.36), "#86a65c", [0.38, 0.13, z * 0.5], [z * 0.2, z * -0.5, 0]),
      piece(box(0.2, 0.08, 0.24), "#86a65c", [-0.42, 0.11, z * 0.44], [z * 0.2, z * 0.6, 0]),
    ]),
  ]);

/** A carabao, for livestock. */
const carabao = () =>
  merge([
    piece(box(1.0, 0.54, 0.54), "#6a6468", [-0.1, 0.7, 0]),
    piece(box(0.4, 0.5, 0.5), "#756e73", [0.3, 0.78, 0]),
    piece(box(0.42, 0.3, 0.3), "#6a6468", [0.7, 0.86, 0], [0, 0, -0.4]),
    piece(box(0.16, 0.2, 0.25), "#b3a8a6", [0.9, 0.75, 0], [0, 0, -0.4]),
    rod([-0.6, 0.9, 0], [-0.7, 0.45, 0], 0.035, 0.03, "#4b464a"),
    piece(box(0.07, 0.14, 0.07), DARK, [-0.71, 0.4, 0]),
    ...sides.flatMap((z) => [
      ...[-0.45, 0.32].map((x) => piece(box(0.18, 0.46, 0.18), "#4b464a", [x, 0.23, z * 0.17])),
      piece(box(0.05, 0.07, 0.04), DARK, [0.78, 0.97, z * 0.15]),
      piece(box(0.07, 0.1, 0.2), "#6a6468", [0.56, 0.93, z * 0.27], [z * 0.3, 0, 0]),
      rod([0.6, 1.02, z * 0.12], [0.55, 1.14, z * 0.42], 0.06, 0.055, "#e6dabf"),
      rod([0.55, 1.14, z * 0.42], [0.32, 1.28, z * 0.55], 0.055, 0.04, "#e6dabf"),
      rod([0.32, 1.28, z * 0.55], [0.06, 1.35, z * 0.46], 0.04, 0.012, "#cbbd9c"),
    ]),
  ]);

/** A pet carrier with somebody looking out of it, where the report doesn't say which animal. */
const carrier = () =>
  merge([
    piece(box(0.96, 0.6, 0.68), "#f1e8d6", [0, 0.42, 0]),
    piece(box(1.02, 0.16, 0.74), "#d9693d", [0, 0.1, 0]),
    piece(box(1.02, 0.16, 0.74), "#d9693d", [0, 0.78, 0]),
    piece(box(0.04, 0.42, 0.5), "#2a2320", [0.49, 0.44, 0]),
    rod([-0.2, 0.84, 0], [-0.15, 1.02, 0], 0.04, 0.04, "#8f3f20"),
    rod([0.2, 0.84, 0], [0.15, 1.02, 0], 0.04, 0.04, "#8f3f20"),
    piece(box(0.4, 0.07, 0.09), "#8f3f20", [0, 1.03, 0]),
    ...[-0.2, 0, 0.2].map((z) => piece(box(0.03, 0.42, 0.03), "#d8cfbd", [0.52, 0.44, z])),
    ...sides.map((z) => piece(box(0.03, 0.1, 0.08), "#ffd968", [0.505, 0.5, z * 0.1])),
  ]);

// Colors by the words reports use. The second one goes with it on chest, muzzle and paws where the report names no other.
const COLORS: [words: RegExp, main: string, second: string][] = [
  [/white|cream|ivory/, "#f4eee2", "#ffffff"],
  [/black/, "#33302f", "#57514e"],
  [/gr[ae]y|silver/, "#8d9094", "#e7e4de"],
  [/orange|ginger|peach/, "#e39a4c", "#f6e1c4"],
  [/fawn|tan|golden|beige/, "#d6a366", "#f1dcc0"],
  [/brown|chocolate|brindle/, "#8f5b33", "#d9b98f"],
  [/yellow/, "#f0cd4d", "#fbeeb5"],
  [/green/, "#58ad4f", "#cfe6a3"],
  [/blue/, "#4f8fd0", "#dcebf8"],
  [/\bred\b/, "#cf4f3a", "#f3c9a8"],
];

function coatOf(text: string): Coat | null {
  const said = text.toLowerCase();
  if (/calico|tortie|tortoise/.test(said)) return { main: "#f4eee2", second: "#e39a4c" };
  if (/tri-?colou?r/.test(said)) return { main: "#a8683a", second: "#f4eee2" };
  const found = COLORS.map((color) => ({ color, at: said.search(color[0]) })).filter(({ at }) => at >= 0).sort((a, b) => a.at - b.at);
  if (!found.length) return null;
  const [, main, second] = found[0].color;
  return { main, second: found[1]?.color[1] ?? second };
}

/** The same number for the same words every time, to give each place an animal that stays the same. */
export const numberOf = (words: string) => [...words].reduce((n, letter) => (n * 31 + letter.charCodeAt(0)) >>> 0, 7);

/** What stands for a place. The tail and head of an animal move, where it has ones that do. */
export type Figure = { root: Group; tail?: Mesh; head?: Mesh };

/** A shelter's house; `glow` is what its windows are made of. */
function house(material: Material, glow: Material): Figure {
  const parts: Parts = { body: [], glow: [], lights: [] };
  shelter(parts);
  const root = new Group().add(new Mesh(merge(parts.body), material), new Mesh(merge(parts.glow), glow));
  root.rotation.y = Math.PI / 2;
  root.scale.setScalar(0.3);
  return { root };
}

/** Which figure stands for a place. `look` tells it apart from others that look different. */
export function figureOf(layer: PlaceLayer, props: Record<string, unknown>): { look: string; build: (material: Material, glow: Material) => Figure } {
  if (layer === "shelters") return { look: "house", build: house };
  const n = numberOf(placeId(layer, props));
  const coat = coatOf(String(props.color ?? ""));
  const animal = String(props.animal);
  const solid = (look: string, geometry: () => ReturnType<typeof merge>, size = 1) => ({
    look,
    build: (material: Material) => {
      const root = new Group().add(new Mesh(geometry(), material));
      root.scale.setScalar(size);
      return { root };
    },
  });
  if (animal === "dog" || animal === "cat") {
    const sitting = n % 2 === 0;
    const usual: Coat[] = Object.values(animal === "dog" ? DOG_COATS : CAT_COATS);
    const { main, second } = coat ?? usual[(n >>> 1) % usual.length];
    return {
      look: [animal, sitting, main, second].join(),
      build: (material) => {
        if (animal === "dog") return dog({ main, second }, material, sitting);
        const { root, tail } = cat({ main, second, eyes: main === CAT_COATS.tuxedo.main ? CAT_COATS.tuxedo.eyes : CAT_COATS.orange.eyes }, material, sitting);
        root.scale.setScalar(1.3); // Cats would be hard to make out beside dogs in their true size.
        return { root, tail };
      },
    };
  }
  const pet = coat ?? { main: "#b58a5e", second: "#f1dcc0" };
  if (animal === "bird") return solid(["bird", pet.main, pet.second].join(), () => perched(coat ?? { main: "#4f8fd0", second: "#f6e6b4" }), 1.05);
  if (animal === "rabbit") return solid(["rabbit", pet.main, pet.second].join(), () => rabbit(pet));
  if (animal === "wildlife") return solid("turtle", turtle, 1.05);
  if (animal === "livestock") return solid("carabao", carabao, 1.05);
  return solid("carrier", carrier);
}
