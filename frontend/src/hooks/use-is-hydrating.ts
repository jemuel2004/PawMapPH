import { useSyncExternalStore } from "react";

const subscribeNothing = () => () => {};

/**
 * True only while React is hydrating server-rendered HTML. An element whose
 * HTML came from the server (and may already be on screen) sees `true` on its
 * first render; one mounted later on the client sees `false`. Entrance
 * animations use it to leave already-painted content alone.
 */
export function useIsHydrating() {
  return useSyncExternalStore(subscribeNothing, () => false, () => true);
}
