/**
 * The visitor's cookie choice. Cookies the site needs to work (signing in, this choice itself) are
 * always set. Preferences (light or dark mode, map style, dismissed notices) are remembered across
 * visits only with "all"; with "necessary", or before any choice, they last until the browser closes.
 * There are no advertising or analytics cookies. The policy is the /cookies page.
 */
export type CookieChoice = "all" | "necessary";

export const COOKIE_CHOICE = "pawmap_cookies";
const YEAR = 31_536_000;

/** Preferences kept in browser storage; anything else there (such as the one-off flash message) stays put. */
const PREFERENCE_KEY = /^(pawmap\.map-view|pawmap-dismissed-\d+)$/;

const secure = () => (location.protocol === "https:" ? "; secure" : "");

export function readCookieChoice(): CookieChoice | null {
  const m = document.cookie.match(/(?:^|; )pawmap_cookies=(all|necessary)/);
  return (m?.[1] as CookieChoice | undefined) ?? null;
}

const remembered = () => readCookieChoice() === "all";

/** Where a preference is kept: across visits with consent, otherwise until the browser closes. */
export function preferenceStorage(): Storage {
  return remembered() ? localStorage : sessionStorage;
}

/** Sets a preference cookie: for a year with consent, otherwise until the browser closes. */
export function setPreferenceCookie(name: string, value: string) {
  document.cookie = `${name}=${value}; path=/; samesite=lax${remembered() ? `; max-age=${YEAR}` : ""}${secure()}`;
}

/** Records the choice and moves the preferences already set to where it keeps them. */
export function saveCookieChoice(choice: CookieChoice) {
  document.cookie = `${COOKIE_CHOICE}=${choice}; path=/; max-age=${YEAR}; samesite=lax${secure()}`;
  try {
    const [from, to] = choice === "all" ? [sessionStorage, localStorage] : [localStorage, sessionStorage];
    for (const key of Object.keys(from)) {
      if (!PREFERENCE_KEY.test(key)) continue;
      to.setItem(key, from.getItem(key) ?? "");
      from.removeItem(key);
    }
  } catch {
    // Storage blocked: nothing is kept there anyway.
  }
  const theme = document.cookie.match(/(?:^|; )pawmap_theme=(light|dark|system)/)?.[1];
  if (theme) setPreferenceCookie("pawmap_theme", theme);
  window.dispatchEvent(new Event("pawmap-cookies"));
}

/** For useSyncExternalStore: notifies when the choice changes in this tab. */
export function subscribeCookieChoice(onChange: () => void) {
  window.addEventListener("pawmap-cookies", onChange);
  return () => window.removeEventListener("pawmap-cookies", onChange);
}
