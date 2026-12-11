/** Turns a browser's User-Agent header into words people recognise ("Chrome on Windows"). */

// Order matters: most browsers also claim to be Chrome and Safari.
const BROWSERS: [RegExp, string][] = [
  [/Edg(?:A|iOS)?\//, "Edge"],
  [/OPR\/|Opera/, "Opera"],
  [/SamsungBrowser\//, "Samsung Internet"],
  [/Firefox\/|FxiOS\//, "Firefox"],
  [/FBAN|FBAV/, "Facebook app"],
  [/Chrome\/|CriOS\//, "Chrome"],
  [/Safari\//, "Safari"],
];
const SYSTEMS: [RegExp, string][] = [
  [/Android/, "Android"],
  [/iPad/, "iPad"],
  [/iPhone|iPod/, "iPhone"],
  [/Windows/, "Windows"],
  [/Mac OS/, "macOS"],
  [/CrOS/, "ChromeOS"],
  [/Linux/, "Linux"],
];

const match = (list: [RegExp, string][], ua: string) => list.find(([test]) => test.test(ua))?.[1];

export function describeDevice(ua: string | null | undefined) {
  if (!ua) return "Unknown device";
  return [match(BROWSERS, ua) ?? "Unknown browser", match(SYSTEMS, ua)].filter(Boolean).join(" on ");
}

export const isPhoneOrTablet = (ua: string | null | undefined) => /Android|iPhone|iPad|iPod|Mobile/.test(ua ?? "");
